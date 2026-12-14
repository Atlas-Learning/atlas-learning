"""Crédits IA (phase K, K6) : solde, recharge du mois, débit, historique.

Règles (brief « AI Pass et crédits IA », décisions du 2026-12-14) :

- **Prix** : une demande à l'assistant, 1 crédit (3 avec une pièce jointe) ; un document lu par
  l'IA, 3 crédits quelle que soit sa longueur. Tout le reste est gratuit.
- **Deux réserves, un chiffre.** Le forfait du mois (15 pour un enseignant individuel, 100 pour un
  enseignant d'école), rechargé le 1er à l'heure des Émirats, non reportable, consommé en premier.
  Puis les crédits achetés (AI Pass, K7), valables 12 mois, le lot qui expire le plus tôt d'abord.
- **Qui est compté** : un compte qui enseigne (rôle `teacher`). L'IA du staff Atlas (imports de
  programmes, propositions, évaluateur) est mesurée (K0) mais jamais débitée.
- **Débit sans double compte ni solde négatif.** Les crédits sont pris AU DÉPART de l'appel, sous
  verrou, dans leur propre transaction : deux appels simultanés ne dépensent pas le même crédit.
  Si l'appel n'a rien donné (erreur, refus, réponse vide), les mêmes crédits sont rendus : la
  demande apparaît à 0 dans l'historique. Chaque ligne porte une clé unique.
- **Registre en ajout seul** (`src/models/credits.py`) : le solde se recalcule, il n'est jamais stocké.

`[À CLARIFIER]` Un arrêt du serveur entre le départ de l'appel et son résultat laisse le crédit
débité sans réponse : aucune reprise automatique n'existe (à voir avec l'exploitation).
"""
from __future__ import annotations

import os
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from src.licensing import plans
from src.models.base import Role, ensure_utc, utcnow
from src.models.credits import CreditEntry
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization

UAE = timezone(timedelta(hours=4))                      # Asia/Dubai : UTC+4, sans heure d'été
PRICES = {"assistant_request": 1, "assistant_request_file": 3, "doc_read": 3}
LOT_KINDS = ("grant", "purchase", "transfer_in")        # ce qui forme un lot de crédits à dépenser
LOW_SHARE = 0.20                                        # « bientôt à sec » : solde ≤ 20 % du forfait
PASS_MONTHS = 12


class Insufficient(Exception):
    """Solde insuffisant : rien n'est parti vers l'IA."""

    def __init__(self, need: int, have: int, renews_on: str, monthly: int):
        super().__init__("crédits insuffisants")
        self.need, self.have, self.renews_on, self.monthly = need, have, renews_on, monthly

    def detail(self) -> dict:
        return {"reason": "credits", "need": self.need, "have": self.have, "renews_on": self.renews_on,
                "monthly": self.monthly}


@dataclass(frozen=True)
class Hold:
    id: uuid.UUID
    user_id: uuid.UUID
    cost: int
    lines: Tuple[Tuple[uuid.UUID, int, str], ...]       # (lot, crédits pris, réserve)


def enabled() -> bool:
    return os.environ.get("ATLAS_CREDITS", "1") != "0"


def price(action: str, *, attachment: bool = False) -> int:
    return PRICES["assistant_request_file" if action == "assistant_request" and attachment else action]


# --- calendrier (heure des Émirats) -------------------------------------------------------

def period_of(now: Optional[datetime] = None) -> str:
    return (now or utcnow()).astimezone(UAE).strftime("%Y-%m")


def month_end(now: Optional[datetime] = None) -> datetime:
    """Le 1er du mois suivant à minuit, heure des Émirats : le forfait s'arrête là."""
    local = (now or utcnow()).astimezone(UAE)
    first = local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    nxt = first.replace(year=first.year + 1, month=1) if first.month == 12 else first.replace(month=first.month + 1)
    return nxt.astimezone(timezone.utc)


def renews_on(now: Optional[datetime] = None) -> str:
    return month_end(now).astimezone(UAE).date().isoformat()


# --- qui est compté -----------------------------------------------------------------------

def allowance(s: Session, user_id: Optional[uuid.UUID]) -> Optional[int]:
    """Forfait mensuel du compte, ou None s'il n'est pas soumis aux crédits (staff Atlas, élève…).
    Un enseignant de plusieurs espaces a le forfait le plus haut."""
    if user_id is None or not enabled():
        return None
    schools = s.execute(select(School).join(Membership, Membership.school_id == School.id)
                        .where(Membership.user_id == user_id, Membership.role == Role.TEACHER,
                               School.deleted_at.is_(None))).scalars().all()
    if not schools:
        return None
    rows = [s.get(Organization, sch.organization_id) if sch.organization_id else None for sch in schools]
    return max(plans.plan_of(org).ai_credits_month for org in rows)


# --- solde --------------------------------------------------------------------------------

def _lots(s: Session, user_id: uuid.UUID, now: datetime) -> List[Tuple[CreditEntry, int]]:
    """Lots encore valables et ce qu'il en reste, dans l'ordre de consommation : le forfait d'abord,
    puis les crédits achetés, celui qui expire le plus tôt en premier."""
    lots = s.execute(select(CreditEntry).where(CreditEntry.user_id == user_id,
                                               CreditEntry.kind.in_(LOT_KINDS))).scalars().all()
    lots = [x for x in lots if x.expires_at is None or ensure_utc(x.expires_at) > now]
    if not lots:
        return []
    used: Dict[uuid.UUID, int] = dict(s.execute(
        select(CreditEntry.lot_id, func.coalesce(func.sum(CreditEntry.amount), 0))
        .where(CreditEntry.lot_id.in_([x.id for x in lots])).group_by(CreditEntry.lot_id)).all())
    far = datetime.max.replace(tzinfo=timezone.utc)
    lots.sort(key=lambda x: (0 if x.reserve == "monthly" else 1, ensure_utc(x.expires_at) or far, x.created_at))
    return [(x, x.amount + int(used.get(x.id, 0))) for x in lots]


def ensure_month(s: Session, user_id: uuid.UUID, monthly: int, now: Optional[datetime] = None) -> bool:
    """Attribue le forfait du mois en cours s'il ne l'est pas encore. Sans report : le forfait du
    mois passé s'arrête de lui-même à la fin de son mois. Rend True si une ligne a été écrite."""
    now = now or utcnow()
    period = period_of(now)
    key = f"grant:{user_id}:{period}"
    if s.execute(select(CreditEntry.id).where(CreditEntry.key == key)).first() is not None:
        return False
    try:
        with s.begin_nested():
            s.add(CreditEntry(user_id=user_id, kind="grant", reserve="monthly", amount=monthly, period=period,
                              expires_at=month_end(now), key=key, created_at=now))
    except IntegrityError:                              # une autre requête vient de l'écrire
        return False
    return True


def summary(s: Session, user_id: uuid.UUID, now: Optional[datetime] = None) -> Optional[dict]:
    """Le solde du compte, ou None s'il n'est pas soumis aux crédits. Écrit le forfait du mois au
    besoin (l'appelant valide)."""
    monthly = allowance(s, user_id)
    if monthly is None:
        return None
    now = now or utcnow()
    ensure_month(s, user_id, monthly, now)
    lots = _lots(s, user_id, now)
    free = sum(left for lot, left in lots if lot.reserve == "monthly")
    bought = [(lot, left) for lot, left in lots if lot.reserve == "pass" and left > 0]
    total = free + sum(left for _, left in bought)
    return {
        "total": total,
        "monthly": {"left": free, "of": monthly, "renews_on": renews_on(now)},
        "pass": {"left": sum(left for _, left in bought),
                 "next_expiry": ensure_utc(bought[0][0].expires_at).date().isoformat() if bought else None},
        "low": 0 < total <= int(monthly * LOW_SHARE),
        "prices": {"assistant": PRICES["assistant_request"], "assistant_file": PRICES["assistant_request_file"],
                   "document": PRICES["doc_read"]},
        # K7 : l'achat d'un AI Pass est ouvert à ce compte (enseignant individuel, prestataire réglé)
        "pass_available": _pass_available(s, user_id),
        # K9 : enseignant d'une école : ses crédits en plus viennent de l'école, il n'achète pas
        "school": not _individual(s, user_id),
    }


def _individual(s: Session, user_id: uuid.UUID) -> bool:
    from src.onboarding import individual
    return individual.individual_school(s, user_id) is not None


def _pass_available(s: Session, user_id: uuid.UUID) -> bool:
    from src.api import ai_pass_service
    return ai_pass_service.available(s, user_id)


# --- débit --------------------------------------------------------------------------------

def _take(s: Session, user_id: uuid.UUID, monthly: int, cost: int, action: str, label: Optional[str]) -> Hold:
    now = utcnow()
    s.execute(select(AppUser.id).where(AppUser.id == user_id).with_for_update())       # un débit à la fois par compte
    ensure_month(s, user_id, monthly, now)
    lots = _lots(s, user_id, now)
    have = sum(left for _, left in lots)
    if have < cost:
        raise Insufficient(cost, have, renews_on(now), monthly)
    hold, rest, lines = uuid.uuid4(), cost, []
    for lot, left in lots:
        if rest == 0:
            break
        part = min(left, rest)
        if part <= 0:
            continue
        s.add(CreditEntry(user_id=user_id, kind="debit", reserve=lot.reserve, amount=-part, lot_id=lot.id, hold_id=hold,
                          key=f"debit:{hold}:{lot.id}", action=action, label=(label or "")[:120] or None, created_at=now))
        lines.append((lot.id, part, lot.reserve))
        rest -= part
    s.flush()
    return Hold(hold, user_id, cost, tuple(lines))


def _apart(s: Session) -> bool:
    """Peut-on écrire dans une transaction à part ? Non sur une base de test à connexion unique."""
    return not isinstance(getattr(s.get_bind(), "pool", None), StaticPool)


def charge(s: Session, user_id: Optional[uuid.UUID], action: str, *, attachment: bool = False,
           label: Optional[str] = None) -> Optional[Hold]:
    """Prend les crédits d'un appel AVANT qu'il parte. Lève `Insufficient` si le solde ne suffit
    pas. Rend None pour un compte qui n'est pas soumis aux crédits."""
    monthly = allowance(s, user_id)
    if monthly is None:
        return None
    cost = price(action, attachment=attachment)
    if _apart(s):
        try:
            with Session(bind=s.get_bind()) as own:            # validé tout de suite : tient même si la suite échoue
                hold = _take(own, user_id, monthly, cost, action, label)
                own.commit()
                return hold
        except OperationalError:                               # base verrouillée par la requête en cours (SQLite)
            pass
    return _take(s, user_id, monthly, cost, action, label)


def release(s: Session, hold: Optional[Hold]) -> None:
    """L'appel n'a rien donné : les crédits reviennent aux lots d'où ils viennent. Sans effet la
    seconde fois (clé unique). Ne lève jamais."""
    if hold is None:
        return

    def write(sess: Session) -> None:
        for lot_id, part, reserve in hold.lines:
            key = f"release:{hold.id}:{lot_id}"
            if sess.execute(select(CreditEntry.id).where(CreditEntry.key == key)).first() is None:
                sess.add(CreditEntry(user_id=hold.user_id, kind="release", reserve=reserve, amount=part, lot_id=lot_id,
                                     hold_id=hold.id, key=key, created_at=utcnow()))
        sess.flush()

    try:
        if _apart(s):
            try:
                with Session(bind=s.get_bind()) as own:
                    write(own)
                    own.commit()
                    return
            except OperationalError:
                pass
        write(s)
    except Exception:                                           # pragma: no cover - garde-fou
        import logging
        logging.getLogger(__name__).exception("crédits : remise non écrite pour %s", hold.id)


# --- historique ---------------------------------------------------------------------------

def history(s: Session, user_id: uuid.UUID, month: Optional[str] = None, now: Optional[datetime] = None) -> dict:
    """Les mouvements d'un mois (heure des Émirats). Un appel = une ligne : son débit moins ce qui
    a été rendu ; un appel qui n'a rien donné apparaît à 0."""
    now = now or utcnow()
    month = month or period_of(now)
    try:
        start = datetime.strptime(month, "%Y-%m").replace(tzinfo=UAE)
    except ValueError:
        start = datetime.strptime(period_of(now), "%Y-%m").replace(tzinfo=UAE)
        month = period_of(now)
    end = month_end(start)
    rows = s.execute(select(CreditEntry).where(CreditEntry.user_id == user_id, CreditEntry.created_at >= start.astimezone(timezone.utc),
                                               CreditEntry.created_at < end).order_by(CreditEntry.created_at.desc())).scalars().all()
    out, holds = [], {}
    for r in rows:
        if r.kind in ("transfer_in", "transfer_out"):       # K9 : crédits reçus de l'école, ou déplacés par elle
            key = (r.kind, r.hold_id)
            if key not in holds:
                holds[key] = {"at": ensure_utc(r.created_at).isoformat(), "kind": r.kind, "action": None,
                              "label": r.label, "credits": 0, "order_id": None}
                out.append(holds[key])
            holds[key]["credits"] += r.amount
            continue
        if r.kind in ("grant", "purchase"):
            out.append({"at": ensure_utc(r.created_at).isoformat(), "kind": r.kind, "action": None,
                        "label": r.label if r.kind == "purchase" else None, "credits": r.amount,
                        # K7 : le reçu de l'achat (clé « pass:<commande> »)
                        "order_id": r.key.split(":", 1)[1] if r.kind == "purchase" and (r.key or "").startswith("pass:") else None})
            continue
        if r.hold_id not in holds:
            holds[r.hold_id] = {"at": ensure_utc(r.created_at).isoformat(), "kind": "use", "action": None, "label": None,
                                "credits": 0}
            out.append(holds[r.hold_id])
        h = holds[r.hold_id]
        h["credits"] += r.amount
        if r.kind == "debit":
            h["action"], h["label"], h["at"] = r.action, r.label, ensure_utc(r.created_at).isoformat()
    uses = [x for x in out if x["kind"] == "use"]
    for x in uses:
        x["failed"] = x["credits"] == 0
    out.sort(key=lambda x: x["at"], reverse=True)
    months = sorted({r for (r,) in s.execute(select(func.distinct(CreditEntry.period))
                                             .where(CreditEntry.user_id == user_id, CreditEntry.period.is_not(None)))} | {period_of(now)},
                    reverse=True)
    return {"month": month, "months": months, "entries": out,
            "used": -sum(x["credits"] for x in uses),
            "requests": sum(1 for x in uses if x["action"] == "assistant_request" and not x["failed"]),
            "documents": sum(1 for x in uses if x["action"] == "doc_read" and not x["failed"])}


def refill_all(s: Session, now: Optional[datetime] = None) -> int:
    """Tâche du 1er : écrit le forfait du mois pour chaque compte qui enseigne. Sans effet si déjà fait."""
    now = now or utcnow()
    users = set(s.execute(select(Membership.user_id).where(Membership.role == Role.TEACHER)).scalars())
    n = 0
    for uid in users:
        monthly = allowance(s, uid)
        if monthly is not None and ensure_month(s, uid, monthly, now):
            n += 1
    return n
