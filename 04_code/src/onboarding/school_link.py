"""Rattachement d'un enseignant individuel à son école devenue cliente (phase K, K11) : écran E4.

- **Qui se voit proposer** : un enseignant individuel dont l'adresse a le domaine d'une
  organisation cliente (Q44 : une adresse personnelle n'est pas reconnue).
- **Proposer, jamais imposer** : « Link my class » ou « Later », sans limite de temps. Rien ne
  change tant qu'il n'a pas choisi.
- **Ce qui suit l'enseignant** : ses classes et leur historique (check-ins, plans, preuves,
  réponses, mesures), ses exercices, ses documents, ses conversations ; ses crédits achetés.
- **Ce qui change** : il se connecte par l'école ; son forfait devient celui de l'école ; l'IT de
  l'école gère les comptes. Les cartes de ses élèves cessent de marcher : leurs comptes sans
  e-mail sont fermés. Les élèves restent dans ses classes, avec leur historique, sous leur prénom.
- `[À CLARIFIER]` Rapprocher ces élèves de ceux de l'annuaire de l'école (décision : à la main,
  par l'enseignant) demande de fusionner deux dossiers de mesure : non codé ici.

Techniquement : tout ce qui portait l'école personnelle (colonnes `school_id`, `owner_school_id`,
`organization_id`) passe à l'école choisie ; l'école et l'organisation personnelles, vides, sont
supprimées.
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from src.audit import log_action
from src.models.base import Base, Role, utcnow
from src.models.identity import StudentCard
from src.models.measurement import School, Student
from src.models.org import AppUser, Membership, Organization
from src.onboarding import individual as ind
from src.rbac import sessions as auth_sessions


class LinkError(Exception):
    """`reason` : not_individual | no_offer | school."""

    def __init__(self, reason: str, status: int = 400):
        super().__init__(reason)
        self.reason, self.status = reason, status


def _target_org(s: Session, user: AppUser) -> Optional[Organization]:
    return ind.client_org_for(s, user.email)


def _schools(s: Session, org: Organization) -> List[School]:
    return list(s.execute(select(School).where(School.organization_id == org.id, School.deleted_at.is_(None))
                          .order_by(School.name)).scalars())


def offer(s: Session, user: AppUser) -> dict:
    """La proposition, ou `available: False`. Lecture seule."""
    own = ind.individual_school(s, user.id)
    org = _target_org(s, user) if own is not None else None
    schools = _schools(s, org) if org is not None else []
    if own is None or org is None or not schools:
        return {"available": False}
    classes = ind.classrooms_of(s, own)
    n = len(list(s.execute(select(StudentCard.id).where(StudentCard.school_id == own.id)).scalars()))
    return {"available": True, "organization": org.name, "schools": [{"id": str(x.id), "name": x.name} for x in schools],
            "group": classes[0].name if classes else None, "students": n, "seen": user.school_offer_seen_at is not None}


def later(s: Session, user: AppUser) -> None:
    if not offer(s, user)["available"]:
        raise LinkError("no_offer", 409)
    if user.school_offer_seen_at is None:
        user.school_offer_seen_at = utcnow()


def link(s: Session, user: AppUser, school_id: uuid.UUID) -> dict:
    """Rattache l'espace de l'enseignant à l'école choisie. IRRÉVERSIBLE. Ne commit pas."""
    own = ind.individual_school(s, user.id)
    if own is None:
        raise LinkError("not_individual", 403)
    org = _target_org(s, user)
    if org is None:
        raise LinkError("no_offer", 409)
    target = s.get(School, school_id)
    if target is None or target.deleted_at is not None or target.organization_id != org.id:
        raise LinkError("school", 404)
    own_id, own_org_id = own.id, own.organization_id
    classes = ind.classrooms_of(s, own)

    # 1. Les cartes cessent de marcher : comptes sans e-mail des élèves fermés, sessions comprises.
    students = s.execute(select(Student).where(Student.school_id == own_id)).scalars().all()
    for st in students:
        if st.user_id is not None:
            u = s.get(AppUser, st.user_id)
            st.user_id = None
            if u is not None:
                auth_sessions.revoke_all(s, u.id, reason="school_link")
                s.flush()
                s.delete(u)                             # cascade : son rôle d'élève dans l'école personnelle
    for card in s.execute(select(StudentCard).where(StudentCard.school_id == own_id)).scalars().all():
        s.delete(card)
    s.flush()

    # 2. Tout ce qui portait l'école ou l'organisation personnelle passe à l'école choisie.
    skip = {"membership", "school", "credit_entry", "ai_pass_order", "student_card"}
    for table in Base.metadata.sorted_tables:
        if table.name in skip:
            continue
        for col in table.columns:
            refs = {fk.column.table.name for fk in col.foreign_keys}
            if "school" in refs:
                s.execute(update(table).where(col == own_id).values({col.name: target.id}))
            elif "organization" in refs and own_org_id is not None:
                s.execute(update(table).where(col == own_org_id).values({col.name: org.id}))

    # 3. L'enseignant devient un enseignant de l'école ; son espace personnel, vide, disparaît.
    for m in s.execute(select(Membership).where(Membership.user_id == user.id, Membership.school_id == own_id)).scalars().all():
        s.delete(m)
    s.flush()
    if s.execute(select(Membership.id).where(Membership.user_id == user.id, Membership.school_id == target.id,
                                             Membership.role == Role.TEACHER)).first() is None:
        s.add(Membership(user_id=user.id, role=Role.TEACHER, school_id=target.id))
    s.expire_all()
    own = s.get(School, own_id)
    if own is not None:
        s.delete(own)
    old_org = s.get(Organization, own_org_id) if own_org_id else None
    if old_org is not None:
        s.delete(old_org)
    s.flush()
    user = s.get(AppUser, user.id)
    user.school_offer_seen_at = utcnow()
    log_action(s, action="account.school_linked", school_id=target.id, user_id=user.id,
               details={"classes": len(classes), "students": len(students)})
    return {"linked": True, "school": target.name, "organization": org.name, "classes": len(classes), "students": len(students)}


def notify(s: Session, org: Organization, sender, web_base: str) -> int:
    """Écrit une fois à chaque enseignant individuel du domaine de cette organisation : son école a
    rejoint Atlas. Rejouable : un enseignant déjà prévenu ne l'est pas deux fois. Valide (commit)."""
    from src.models.audit import AuditLog
    from src.notify.templates import school_joined_email
    from src.onboarding.domains import verified_domains
    doms = verified_domains(s, org)
    if not doms or ind.is_individual(org):
        return 0
    from sqlalchemy import or_
    users = s.execute(select(AppUser).where(or_(*[AppUser.email.like(f"%@{d}") for d in doms]),
                                            AppUser.deleted_at.is_(None))).scalars().all()
    n = 0
    for u in users:
        o = offer(s, u)
        if not o["available"]:
            continue
        if s.execute(select(AuditLog.id).where(AuditLog.action == "account.school_offer_mailed", AuditLog.user_id == u.id)).first():
            continue
        subject, html, text = school_joined_email(org.name, o["group"] or "", f"{web_base}/account/link")
        sender.send(to=u.email, subject=subject, html=html, text=text)
        log_action(s, action="account.school_offer_mailed", user_id=u.id)
        n += 1
    s.commit()
    return n
