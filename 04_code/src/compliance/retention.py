"""Durées de conservation appliquées par le code (Q59 ; conditions, §7 « Durées de conservation »).

- Compte d'enseignant individuel : effacé après 24 mois d'inactivité, après un e-mail d'avertissement
  envoyé 30 jours avant. Inactivité = ni session utilisée, ni connexion, depuis la dernière de ces
  dates (ou l'acceptation des conditions). Sans aucune date connue : jamais effacé par défaut.
  Une connexion après l'avertissement l'annule. L'effacement passe par le même chemin que
  « supprimer mon compte » (`src/onboarding/account.py`, `erase`) ; les reçus restent.
- Journal d'audit : 12 mois, sauf les lignes d'une école sous conservation légale (`legal_hold`).
- Élève qui quitte une école cliente : `scripts/purge_retention.py` (fenêtre de grâce plafonnée).

Lancé chaque nuit par `scripts/apply_retention.py` (essai à blanc par défaut, `--execute` pour agir).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Callable, List, Optional

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.base import Role, ensure_utc, utcnow
from src.models.identity import AuthSession, TermsAcceptance, UserIdentity
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization

INACTIVE_DAYS = 730          # 24 mois
WARN_BEFORE_DAYS = 30
AUDIT_DAYS = 365             # 12 mois


@dataclass
class Report:
    warned: List[str] = field(default_factory=list)
    erased: List[str] = field(default_factory=list)
    reset: int = 0
    audit_deleted: int = 0


def last_activity(s: Session, user: AppUser) -> Optional[datetime]:
    dates = [
        s.execute(select(func.max(AuthSession.last_used_at)).where(AuthSession.user_id == user.id)).scalar(),
        s.execute(select(func.max(UserIdentity.last_login_at)).where(UserIdentity.user_id == user.id)).scalar(),
        s.execute(select(func.max(TermsAcceptance.accepted_at)).where(TermsAcceptance.user_id == user.id)).scalar(),
    ]
    dates = [ensure_utc(d) for d in dates if d is not None]
    return max(dates) if dates else None


def individual_teachers(s: Session) -> List[tuple]:
    from src.onboarding import individual as ind
    out = []
    seen = set()
    rows = s.execute(select(AppUser, School, Organization)
                     .join(Membership, Membership.user_id == AppUser.id)
                     .join(School, School.id == Membership.school_id)
                     .join(Organization, Organization.id == School.organization_id)
                     .where(Membership.role == Role.TEACHER, AppUser.deleted_at.is_(None),
                            School.deleted_at.is_(None), Organization.deleted_at.is_(None))).all()
    for u, school, org in rows:
        if u.id not in seen and ind.is_individual(org) and school.legal_hold is None:
            seen.add(u.id)
            out.append((u, school))
    return out


def apply(s: Session, *, now: Optional[datetime] = None, execute: bool = False,
          send: Optional[Callable[[AppUser, datetime], None]] = None) -> Report:
    """Une passe. `send(user, delete_on)` envoie l'avertissement (absent : essai à blanc)."""
    from src.audit import log_action
    from src.onboarding import account
    now = ensure_utc(now or utcnow())
    rep = Report()
    for u, school in individual_teachers(s):
        last = last_activity(s, u)
        if last is None:
            continue
        warned = ensure_utc(u.retention_warned_at) if u.retention_warned_at else None
        if warned is not None and last > warned:
            # revenu après l'avertissement : le compte reste, l'avertissement repart de zéro
            rep.reset += 1
            if execute:
                u.retention_warned_at = None
            continue
        idle = now - last
        if warned is None and idle >= timedelta(days=INACTIVE_DAYS - WARN_BEFORE_DAYS):
            # au plus tôt 24 mois après la dernière activité, et jamais moins de 30 jours après l'avertissement
            delete_on = max(last + timedelta(days=INACTIVE_DAYS), now + timedelta(days=WARN_BEFORE_DAYS))
            rep.warned.append(str(u.id))
            if execute:
                if send is not None:
                    send(u, delete_on)
                u.retention_warned_at = now
                log_action(s, action="retention.warned", resource_type="app_user", resource_id=u.id,
                           details={"delete_on": delete_on.date().isoformat()})
        elif warned is not None and idle >= timedelta(days=INACTIVE_DAYS) \
                and now - warned >= timedelta(days=WARN_BEFORE_DAYS):
            rep.erased.append(str(u.id))
            if execute:
                account.erase(s, u, school, reason="inactive_24_months")
    # journal d'audit : 12 mois, sauf écoles sous conservation légale
    cutoff = now - timedelta(days=AUDIT_DAYS)
    held = list(s.execute(select(School.id).where(School.legal_hold.is_not(None))).scalars())
    q = select(func.count()).select_from(AuditLog).where(AuditLog.created_at < cutoff)
    cond = [AuditLog.created_at < cutoff]
    if held:
        cond.append((AuditLog.school_id.is_(None)) | (AuditLog.school_id.not_in(held)))
        q = q.where(cond[1])
    rep.audit_deleted = s.execute(q).scalar_one()
    if execute and rep.audit_deleted:
        s.execute(delete(AuditLog).where(*cond))
    return rep
