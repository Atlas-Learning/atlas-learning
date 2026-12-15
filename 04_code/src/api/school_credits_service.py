"""Crédits IA d'une école cliente (phase K, K9) : cagnotte, suivi par enseignant, transferts.

- **Cagnotte du mois** : 100 crédits par enseignant, attribués le 1er sans action de l'école.
- **AI Pass d'école** : ses crédits appartiennent à l'école (lot sans compte, `school_id`), jusqu'à
  ce que l'IT ou la direction les donne à un enseignant.
- **Transferts**, par l'IT ou la direction seulement : d'un enseignant à un autre, ou de la
  cagnotte du pass vers un enseignant. Les crédits gardent leur réserve et leur fin de validité.
  Chaque mouvement est au journal d'audit ; les deux enseignants sont prévenus par e-mail.
- **Suivi par enseignant** : attribué, utilisé, restant, dernière utilisation. C'est de l'USAGE,
  jamais un résultat d'élèves (invariant 4) : cette vue ne lit que le registre des crédits.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api import credits_service as cr
from src.audit import log_action
from src.licensing import plans
from src.models.base import Role, ensure_utc, utcnow
from src.models.credits import CreditEntry
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization
from src.models.payments import AIPassOrder


class MoveError(Exception):
    """`reason` : not_school | teacher | amount | short."""

    def __init__(self, reason: str, status: int = 400, data: Optional[dict] = None):
        super().__init__(reason)
        self.reason, self.status, self.data = reason, status, data or {}


def applies(s: Session, school: School) -> bool:
    """Une école cliente, pas l'espace d'un enseignant individuel."""
    org = s.get(Organization, school.organization_id) if school.organization_id else None
    return cr.enabled() and not plans.is_individual(org)


def teachers(s: Session, school: School) -> List[AppUser]:
    rows = s.execute(select(AppUser).join(Membership, Membership.user_id == AppUser.id)
                     .where(Membership.school_id == school.id, Membership.role == Role.TEACHER,
                            AppUser.deleted_at.is_(None), AppUser.is_active.is_(True))).scalars().all()
    return sorted({u.id: u for u in rows}.values(), key=lambda u: u.email)


def _period_start(now: datetime) -> datetime:
    return datetime.strptime(cr.period_of(now), "%Y-%m").replace(tzinfo=cr.UAE).astimezone(timezone.utc)


def _pool(s: Session, school: School, now: datetime) -> List[Tuple[CreditEntry, int]]:
    """Lots du pass d'école encore valables et ce qu'il en reste, le plus proche de sa fin d'abord."""
    lots = s.execute(select(CreditEntry).where(CreditEntry.school_id == school.id, CreditEntry.user_id.is_(None),
                                               CreditEntry.kind == "purchase")).scalars().all()
    lots = [x for x in lots if x.expires_at is None or ensure_utc(x.expires_at) > now]
    if not lots:
        return []
    used: Dict[uuid.UUID, int] = dict(s.execute(
        select(CreditEntry.lot_id, func.coalesce(func.sum(CreditEntry.amount), 0))
        .where(CreditEntry.lot_id.in_([x.id for x in lots])).group_by(CreditEntry.lot_id)).all())
    lots.sort(key=lambda x: (ensure_utc(x.expires_at), x.created_at))
    return [(x, x.amount + int(used.get(x.id, 0))) for x in lots]


def by_teacher(s: Session, school: School, now: Optional[datetime] = None) -> List[dict]:
    """Une ligne par enseignant : usage des crédits seulement. Écrit le forfait du mois au besoin."""
    now = now or utcnow()
    start = _period_start(now)
    out = []
    for u in teachers(s, school):
        summ = cr.summary(s, u.id, now)
        if summ is None:
            continue
        rows = s.execute(select(CreditEntry).where(CreditEntry.user_id == u.id, CreditEntry.created_at >= start)).scalars().all()
        given = sum(r.amount for r in rows if r.kind in ("grant", "transfer_in", "transfer_out"))
        used = -sum(r.amount for r in rows if r.kind in ("debit", "release"))
        last = max((ensure_utc(r.created_at) for r in rows if r.kind == "debit"), default=None)
        out.append({"user_id": str(u.id), "email": u.email, "given": given, "used": used, "left": summ["total"],
                    "last_use": last.isoformat() if last else None, "low": summ["total"] <= int(summ["monthly"]["of"] * cr.LOW_SHARE)})
    return out


def overview(s: Session, school: School, now: Optional[datetime] = None) -> dict:
    now = now or utcnow()
    rows = by_teacher(s, school, now)
    monthly = plans.SCHOOL.ai_credits_month
    left = 0
    for t in teachers(s, school):
        left += sum(n for lot, n in cr._lots(s, t.id, now) if lot.reserve == "monthly")
    pool = _pool(s, school, now)
    orders = {o.id: o for o in s.execute(select(AIPassOrder).where(AIPassOrder.school_id == school.id, AIPassOrder.status == "paid")).scalars()}
    passes = []
    for lot, n in pool:
        oid = (lot.key or "").split(":", 1)[1] if (lot.key or "").startswith("pass:") else None
        o = orders.get(uuid.UUID(oid)) if oid else None
        passes.append({"bought_on": ensure_utc(lot.created_at).date().isoformat(), "by": o.buyer_email if o else None,
                       "credits": lot.amount, "left": n, "valid_until": ensure_utc(lot.expires_at).date().isoformat(),
                       "order_id": oid})
    total = len(rows) * monthly
    return {
        "applies": applies(s, school), "school": school.name, "teachers": len(rows), "per_teacher": monthly,
        "month": {"total": total, "left": left, "used": max(0, total - left), "renews_on": cr.renews_on(now)},
        "pass": {"left": sum(n for _, n in pool), "next_expiry": passes[0]["valid_until"] if passes else None, "lots": passes},
        "low_teachers": sum(1 for r in rows if r["low"]),
    }


def _teacher(s: Session, school: School, user_id: uuid.UUID) -> AppUser:
    for u in teachers(s, school):
        if u.id == user_id:
            return u
    raise MoveError("teacher", 404)                    # même réponse pour un inconnu et un enseignant d'ailleurs


def _amount(n) -> int:
    if not isinstance(n, int) or isinstance(n, bool) or n < 1 or n > 100000:
        raise MoveError("amount")
    return n


def move(s: Session, school: School, actor: AppUser, *, from_user: uuid.UUID, to_user: uuid.UUID, credits: int) -> dict:
    """Déplace des crédits d'un enseignant à un autre. Ne commit pas."""
    if not applies(s, school):
        raise MoveError("not_school", 403)
    n = _amount(credits)
    if from_user == to_user:
        raise MoveError("teacher")
    a, b = _teacher(s, school, from_user), _teacher(s, school, to_user)
    now = utcnow()
    for uid in sorted((a.id, b.id), key=str):          # même ordre de verrou pour deux mouvements croisés
        s.execute(select(AppUser.id).where(AppUser.id == uid).with_for_update())
    for u in (a, b):
        cr.ensure_month(s, u.id, cr.allowance(s, u.id) or plans.SCHOOL.ai_credits_month, now)
    lots = cr._lots(s, a.id, now)
    have = sum(left for _, left in lots)
    if have < n:
        raise MoveError("short", 409, {"have": have})
    hold, rest = uuid.uuid4(), n
    for lot, left in lots:
        if rest == 0:
            break
        part = min(left, rest)
        if part <= 0:
            continue
        s.add(CreditEntry(user_id=a.id, kind="transfer_out", reserve=lot.reserve, amount=-part, lot_id=lot.id, hold_id=hold,
                          key=f"move-out:{hold}:{lot.id}", label=actor.email[:120], created_at=now))
        s.add(CreditEntry(user_id=b.id, kind="transfer_in", reserve=lot.reserve, amount=part, expires_at=lot.expires_at,
                          hold_id=hold, key=f"move-in:{hold}:{lot.id}", label=actor.email[:120], created_at=now))
        rest -= part
    s.flush()
    # journal : qui a déplacé quoi ; ni nom d'élève ni résultat
    log_action(s, action="credits.moved", school_id=school.id, user_id=actor.id,
               details={"from": str(a.id), "to": str(b.id), "credits": n})
    return {"from": {"email": a.email, "left": have - n}, "to": {"email": b.email, "left": cr.summary(s, b.id, now)["total"]},
            "credits": n}


def give(s: Session, school: School, actor: AppUser, *, to_user: uuid.UUID, credits: int) -> dict:
    """Donne à un enseignant des crédits du pass de l'école. Ne commit pas."""
    if not applies(s, school):
        raise MoveError("not_school", 403)
    n = _amount(credits)
    b = _teacher(s, school, to_user)
    now = utcnow()
    s.execute(select(School.id).where(School.id == school.id).with_for_update())
    pool = _pool(s, school, now)
    have = sum(left for _, left in pool)
    if have < n:
        raise MoveError("short", 409, {"have": have})
    hold, rest = uuid.uuid4(), n
    for lot, left in pool:
        if rest == 0:
            break
        part = min(left, rest)
        if part <= 0:
            continue
        s.add(CreditEntry(school_id=school.id, kind="transfer_out", reserve="pass", amount=-part, lot_id=lot.id, hold_id=hold,
                          key=f"give-out:{hold}:{lot.id}", label=b.email[:120], created_at=now))
        s.add(CreditEntry(user_id=b.id, kind="transfer_in", reserve="pass", amount=part, expires_at=lot.expires_at, hold_id=hold,
                          key=f"give-in:{hold}:{lot.id}", label=actor.email[:120], created_at=now))
        rest -= part
    s.flush()
    log_action(s, action="credits.given", school_id=school.id, user_id=actor.id, details={"to": str(b.id), "credits": n})
    return {"to": {"email": b.email, "left": cr.summary(s, b.id, now)["total"]}, "pass_left": have - n, "credits": n}
