"""Compte d'un enseignant individuel (phase K, K8) : écrans E1 (mon compte), E3 (Atlas pour mon
école), vidage du groupe en fin d'année.

- **Export** : tout ce qu'Atlas garde pour ce compte et son groupe (élèves, résultats, exercices,
  crédits, achats). Jamais de secret : ni code de carte, ni jeton.
- **Suppression** : efface, tout de suite et pour de bon, le compte, ses moyens de connexion, son
  espace (classes, élèves et leurs cartes, résultats, plans, exercices, documents, conversations)
  et ses crédits restants, sans remboursement (décision du 2026-12-14). Les reçus d'AI Pass sont
  gardés, détachés du compte : pièces comptables.
- **Nouvelle année** : « vider le groupe » efface les élèves et leurs résultats, garde les classes,
  les matières et les exercices (décision du 2026-12-14).
- **Atlas pour mon école** : la demande rejoint les demandes de support de la console
  (`support_request`, nature `school`). **Inviter un collègue** : un e-mail avec le lien
  d'inscription ; Atlas ne garde pas l'adresse invitée.
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.licensing import plans
from src.models.base import ensure_utc
from src.models.credits import CreditEntry
from src.models.identity import StudentCard, TermsAcceptance
from src.models.item import Item
from src.models.measurement import School, Student
from src.models.org import AppUser, Classroom, Membership, Organization
from src.models.payments import AIPassOrder
from src.models.requests import SupportRequest
from src.onboarding import individual as ind
from src.onboarding import student_cards
from src.rbac import identity as identity_mod
from src.rbac import sessions as auth_sessions

SIGNUP_PROVIDERS = ("google", "microsoft")
SCHOOL_ROLES = ("teacher", "coordinator", "leadership", "it", "other")
CONFIRM_WORD = "DELETE"


class AccountError(Exception):
    """`reason` : not_individual | confirm | invalid."""

    def __init__(self, reason: str, status: int = 400):
        super().__init__(reason)
        self.reason, self.status = reason, status


def _space(s: Session, user_id: uuid.UUID) -> School:
    school = ind.individual_school(s, user_id)
    if school is None:
        raise AccountError("not_individual", 403)
    return school


def _n_students(s: Session, school: School) -> int:
    return s.execute(select(func.count()).select_from(StudentCard).where(StudentCard.school_id == school.id)).scalar_one()


def overview(s: Session, user: AppUser) -> dict:
    school = _space(s, user.id)
    classes = ind.classrooms_of(s, school)
    linked = {i["provider"] for i in identity_mod.identities(s, user.id)}
    plan = plans.plan_of(s.get(Organization, school.organization_id))
    return {
        "email": user.email, "first_name": user.first_name, "lang": user.lang,
        "providers": [{"key": p, "linked": p in linked} for p in SIGNUP_PROVIDERS],
        "group": classes[0].name if classes else None, "subjects": len(classes), "students": _n_students(s, school),
        "plan": {"name": plan.name, "max_groups": plan.max_groups, "max_students": plan.max_students,
                 "ai_credits_month": plan.ai_credits_month},
    }


def set_lang(s: Session, user: AppUser, lang: str) -> None:
    if lang not in ("en", "ar"):
        raise AccountError("invalid")
    user.lang = lang


# --- export -------------------------------------------------------------------------------

def export(s: Session, user: AppUser) -> dict:
    school = _space(s, user.id)
    classes = ind.classrooms_of(s, school)
    students = [st for st, _ in student_cards._students(s, school)]
    items = s.execute(select(Item).where(Item.owner_school_id == school.id)).scalars().all()
    credits = s.execute(select(CreditEntry).where(CreditEntry.user_id == user.id).order_by(CreditEntry.created_at)).scalars().all()
    orders = s.execute(select(AIPassOrder).where(AIPassOrder.user_id == user.id).order_by(AIPassOrder.created_at)).scalars().all()
    terms = s.execute(select(TermsAcceptance).where(TermsAcceptance.user_id == user.id)).scalars().all()
    iso = lambda d: ensure_utc(d).isoformat() if d else None                    # noqa: E731
    log_action(s, action="account.exported", school_id=school.id, user_id=user.id)
    return {
        "account": {"email": user.email, "first_name": user.first_name, "lang": user.lang,
                    "created_at": iso(getattr(user, "created_at", None)), "country": school.country,
                    "sign_in": [{"provider": i["provider"], "linked_at": i["created_at"]} for i in identity_mod.identities(s, user.id)],
                    "terms": [{"document": t.document, "version": t.version, "accepted_at": iso(t.accepted_at)} for t in terms]},
        "group": {"name": classes[0].name if classes else None, "grade": classes[0].grade if classes else None,
                  "classes": [{"id": str(c.id), "subject": c.subject} for c in classes]},
        # mesuré et estimé distingués (invariant 3) : `student_cards.export`
        "students": [student_cards.export(s, user.id, st.id) for st in students],
        "exercises": [{"id": str(i.id), "competency_id": str(i.competency_id), "status": i.status.value,
                       "content_en": i.content_en, "content_ar": i.content_ar} for i in items],
        "credits": [{"at": iso(c.created_at), "kind": c.kind, "reserve": c.reserve, "credits": c.amount,
                     "action": c.action, "label": c.label, "expires_at": iso(c.expires_at)} for c in credits],
        "ai_pass": [{"receipt_no": o.receipt_no, "status": o.status, "credits": o.credits, "amount_minor": o.amount_minor,
                     "currency": o.currency, "paid_at": iso(o.paid_at), "valid_until": iso(o.expires_at)} for o in orders],
    }


# --- nouvelle année -----------------------------------------------------------------------

def clear_students(s: Session, user: AppUser, confirm: str) -> int:
    """Efface tous les élèves du groupe (réponses, mesures, comptes, cartes). Garde les classes,
    les matières et les exercices. Ne commit pas."""
    from src.compliance.service import erase_student
    school = _space(s, user.id)
    if (confirm or "").strip() != CONFIRM_WORD:
        raise AccountError("confirm")
    students = [st for st, _ in student_cards._students(s, school)]
    for st in students:
        erase_student(s, st)
    school.cards_handed_at = None
    log_action(s, action="account.students_cleared", school_id=school.id, user_id=user.id, details={"n": len(students)})
    return len(students)


# --- suppression --------------------------------------------------------------------------

def delete(s: Session, user: AppUser, confirm: str) -> dict:
    """Efface le compte et son espace. IRRÉVERSIBLE. Ne commit pas."""
    school = _space(s, user.id)
    if (confirm or "").strip() != CONFIRM_WORD:
        raise AccountError("confirm")
    return erase(s, user, school)


def erase(s: Session, user: AppUser, school: School, *, reason: str = "self") -> dict:
    """Efface le compte et son espace personnel (même chemin pour « supprimer mon compte » et pour
    la suppression après 24 mois d'inactivité, `scripts/apply_retention.py`). Ne commit pas."""
    org = s.get(Organization, school.organization_id)
    n_students = _n_students(s, school)
    # comptes techniques des élèves : leurs rôles tiennent à l'école, pas à l'organisation
    student_users = list(s.execute(select(Membership.user_id).where(Membership.school_id == school.id,
                                                                    Membership.user_id != user.id)).scalars())
    receipts = s.execute(select(func.count()).select_from(AIPassOrder).where(
        AIPassOrder.user_id == user.id, AIPassOrder.status == "paid")).scalar_one()
    auth_sessions.revoke_all(s, user.id, reason="account_deleted")
    user_id, school_id, org_id = user.id, school.id, org.id
    s.delete(org)                # cascade : école, classes, élèves, réponses, plans, exercices, documents, conversations
    s.flush()
    for uid in set(student_users):
        u = s.get(AppUser, uid)
        if u is not None:
            s.delete(u)
    s.delete(user)               # cascade : identités, sessions, crédits ; les achats payés restent, détachés
    s.flush()
    # ni e-mail ni identifiant de l'enseignant dans la trace : seulement ce qui a été effacé
    log_action(s, action="account.deleted", resource_type="organization", resource_id=org_id,
               details={"students": n_students, "receipts_kept": receipts, "reason": reason})
    return {"deleted": True, "students": n_students, "receipts_kept": receipts, "school_id": str(school_id),
            "user_id": str(user_id)}


# --- Atlas pour mon école -----------------------------------------------------------------

def school_interest(s: Session, user: AppUser, *, school_name: str, role: str, email: str, note: str) -> SupportRequest:
    school = _space(s, user.id)
    name = " ".join((school_name or "").split())[:120]
    email = (email or "").strip()[:200]
    if not name or role not in SCHOOL_ROLES or "@" not in email:
        raise AccountError("invalid")
    note = " ".join((note or "").split())[:600]
    msg = f"School: {name} | Role: {role} | Reply to: {email}" + (f" | Note: {note}" if note else "")
    r = SupportRequest(organization_id=school.organization_id, school_id=school.id, kind="school", message=msg[:1000],
                       created_by=user.id)
    s.add(r)
    s.flush()
    log_action(s, action="account.school_interest", school_id=school.id, user_id=user.id,
               resource_type="support_request", resource_id=r.id)
    return r


def invite(s: Session, user: AppUser, email: str) -> str:
    """Valide l'adresse d'un collègue. Elle n'est PAS gardée : seul le fait d'avoir invité l'est."""
    school = _space(s, user.id)
    email = (email or "").strip().lower()
    if "@" not in email or "." not in email.split("@")[-1] or len(email) > 200 or email == user.email:
        raise AccountError("invalid")
    log_action(s, action="account.colleague_invited", school_id=school.id, user_id=user.id)
    return email
