"""Inscription libre d'un enseignant individuel et installation de sa classe (phase K, K2).

Un enseignant qui s'inscrit seul reçoit un ESPACE PERSONNEL : une organisation de type
`individual` (offre Atlas One), une école, puis ses classes. Toutes les tables portent déjà
`school_id` : isolation, droits, export et effacement fonctionnent sans changement.

Règles :

- L'inscription est fermée par défaut (`ATLAS_SIGNUP_OPEN=1` pour l'ouvrir ; ouverte en démo).
- Un e-mail dont le domaine est celui d'une organisation cliente ne crée pas de compte individuel :
  l'enseignant passe par la connexion de son école.
- Les conditions, la notice de confidentialité et l'attestation de l'enseignant sont acceptées
  dans leur version en vigueur, et l'acceptation est tracée.
- Sans admin IT, l'enseignant règle lui-même son espace : l'assistant est activé d'office, borné
  par les crédits de l'offre (K6).
- Un groupe d'élèves, plusieurs matières : une classe par matière au-dessus du même groupe.
"""
from __future__ import annotations

import os
import uuid
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.licensing.plans import ATLAS_ONE, INDIVIDUAL, is_individual
from src.models.base import CompetencyStatus, Role, utcnow
from src.models.competency import Competency
from src.models.identity import TermsAcceptance
from src.models.measurement import School
from src.models.org import AppUser, Classroom, Membership, Organization, TeacherClassroom
from src.models.subject import all_subjects

# Version des textes juridiques en vigueur (`docs/juridique/`, `web/content/legal/`). La changer
# oblige toute nouvelle inscription à accepter la nouvelle version.
TERMS_VERSION = "2026-12-14"
DOCUMENTS = ("terms", "privacy", "teacher_attestation")
LANGS = ("en", "ar")


class SignupError(ValueError):
    """`reason` : closed | terms | school | exists | not_individual | already | invalid."""

    def __init__(self, reason: str, detail: str = "", status: int = 400):
        super().__init__(detail or reason)
        self.reason, self.status = reason, status


def signup_open() -> bool:
    if os.environ.get("ATLAS_SIGNUP_OPEN") in ("0", "1"):
        return os.environ["ATLAS_SIGNUP_OPEN"] == "1"
    is_prod = os.environ.get("ATLAS_ENV", "dev").lower() in ("prod", "production")
    return (not is_prod) and os.environ.get("OIDC_DEV_LOGIN") == "1"       # démo : ouverte


def client_org_for(s: Session, email: str) -> Optional[Organization]:
    """Organisation cliente qui détient le domaine de cet e-mail, ou None."""
    domain = email.rsplit("@", 1)[-1].strip().lower()
    if not domain:
        return None
    org = s.execute(select(Organization).where(Organization.domain == domain,
                                               Organization.deleted_at.is_(None))).scalar_one_or_none()
    return org if org is not None and not is_individual(org) else None


def create_teacher(s: Session, *, email: str, accepted_version: Optional[str], first_name: Optional[str] = None,
                   lang: Optional[str] = None, via: str = "oidc") -> AppUser:
    """Crée le compte, son espace personnel et la trace d'acceptation. Ne commit pas.
    L'e-mail doit avoir été PROUVÉ par l'appelant (fournisseur d'identité, ou lien en K3)."""
    email = (email or "").strip().lower()
    if not signup_open():
        raise SignupError("closed", "inscription fermée", 403)
    if "@" not in email:
        raise SignupError("invalid", "e-mail invalide")
    if accepted_version != TERMS_VERSION:
        raise SignupError("terms", "conditions non acceptées dans leur version en vigueur")
    org = client_org_for(s, email)
    if org is not None:
        raise SignupError("school", org.name, 409)
    if s.execute(select(AppUser.id).where(AppUser.email == email)).first() is not None:
        raise SignupError("exists", "un compte existe déjà pour cet e-mail", 409)

    first = (first_name or "").strip()[:80] or None
    user = AppUser(email=email, first_name=first, lang=lang if lang in LANGS else None)
    org = Organization(name=email, org_type=INDIVIDUAL, plan_label=ATLAS_ONE.name)
    s.add_all([user, org])
    s.flush()
    school = School(name=first or email.split("@", 1)[0], organization_id=org.id, ai_import_enabled=True)
    s.add(school)
    s.flush()
    s.add(Membership(user_id=user.id, role=Role.TEACHER, school_id=school.id))
    now = utcnow()
    for doc in DOCUMENTS:
        s.add(TermsAcceptance(user_id=user.id, document=doc, version=TERMS_VERSION, accepted_at=now))
    log_action(s, action="signup.teacher_created", school_id=school.id, user_id=user.id, resource_type="user",
               resource_id=user.id, details={"via": via, "terms_version": TERMS_VERSION, "plan": ATLAS_ONE.code})
    return user


def individual_school(s: Session, user_id: uuid.UUID) -> Optional[School]:
    """L'école de l'espace personnel de cet enseignant, ou None (compte d'école)."""
    rows = s.execute(select(School, Organization).join(Organization, Organization.id == School.organization_id)
                     .join(Membership, Membership.school_id == School.id)
                     .where(Membership.user_id == user_id, Membership.role == Role.TEACHER,
                            School.deleted_at.is_(None), Organization.deleted_at.is_(None))).all()
    for school, org in rows:
        if is_individual(org):
            return school
    return None


def classrooms_of(s: Session, school: School) -> List[Classroom]:
    return list(s.execute(select(Classroom).where(Classroom.school_id == school.id, Classroom.deleted_at.is_(None))
                          .order_by(Classroom.subject)).scalars())


def subject_options(s: Session, grade: int) -> List[dict]:
    """Matières proposées à ce niveau : celles qui ont des compétences actives pour lui.
    `measurable` faux = aucune question en mesure (l'enseignant écrit ses exercices)."""
    from src.items.quarantine import subject_is_measurable
    have = set(s.execute(select(Competency.subject).where(Competency.grade == grade,
                                                          Competency.status == CompetencyStatus.ACTIVE)
                         .distinct()).scalars())
    return [{"code": code, "name_en": en, "name_ar": ar, "measurable": subject_is_measurable(s, code)}
            for code, en, ar in all_subjects(s) if code in have]


def setup(s: Session, user: AppUser, *, country: Optional[str], grade: int, subjects: List[str],
          name: str, lang: Optional[str] = None) -> List[Classroom]:
    """B1 : pays, niveau, matières, langue → les classes du groupe. Ne commit pas."""
    school = individual_school(s, user.id)
    if school is None:
        raise SignupError("not_individual", "réservé aux enseignants individuels", 403)
    if classrooms_of(s, school):
        raise SignupError("already", "la classe est déjà installée", 409)
    if not isinstance(grade, int) or not 0 <= grade <= 12:
        raise SignupError("invalid", "niveau entre 0 (maternelle) et 12")
    country = (country or "").strip().upper() or None
    if country is not None and not (len(country) == 2 and country.isalpha()):
        raise SignupError("invalid", "pays : code à deux lettres")
    offered = {o["code"] for o in subject_options(s, grade)}
    chosen = [c for c in dict.fromkeys((x or "").strip().upper() for x in subjects or []) if c]
    if not chosen:
        raise SignupError("invalid", "choisissez au moins une matière")
    if not set(chosen) <= offered:
        raise SignupError("invalid", "matière indisponible à ce niveau")
    name = (name or "").strip()[:80]
    if not name:
        raise SignupError("invalid", "nom du groupe obligatoire")
    school.country = country
    if lang in LANGS:
        user.lang = lang
    out = []
    for code in chosen:
        cls = Classroom(school_id=school.id, name=name, grade=grade, subject=code)
        s.add(cls)
        s.flush()
        s.add(TeacherClassroom(user_id=user.id, classroom_id=cls.id))
        out.append(cls)
    log_action(s, action="signup.class_setup", school_id=school.id, user_id=user.id,
               details={"grade": grade, "subjects": chosen, "country": country})
    return out


# --- K5 : première semaine (B5) et matières du groupe (B6) --------------------------------

def group_of(s: Session, user_id: uuid.UUID):
    """(école, classes du groupe) de l'enseignant individuel, classe installée."""
    school = individual_school(s, user_id)
    if school is None:
        raise SignupError("not_individual", "réservé aux enseignants individuels", 403)
    classes = classrooms_of(s, school)
    if not classes:
        raise SignupError("no_class", "installez d'abord votre classe", 409)
    return school, classes


def more_subjects(s: Session, user_id: uuid.UUID) -> List[dict]:
    """Matières que le groupe peut encore ajouter : celles du niveau, moins celles qu'il suit déjà."""
    _school, classes = group_of(s, user_id)
    have = {c.subject for c in classes}
    return [o for o in subject_options(s, classes[0].grade) if o["code"] not in have]


def add_subjects(s: Session, user: AppUser, subjects: List[str]) -> List[Classroom]:
    """B6 : une classe de plus par matière, au-dessus des mêmes élèves. Ne commit pas."""
    from src.onboarding import student_cards
    school, classes = group_of(s, user.id)
    offered = {o["code"] for o in more_subjects(s, user.id)}
    chosen = [c for c in dict.fromkeys((x or "").strip().upper() for x in subjects or []) if c]
    if not chosen:
        raise SignupError("invalid", "choisissez au moins une matière")
    if not set(chosen) <= offered:
        raise SignupError("invalid", "matière indisponible à ce niveau, ou déjà suivie")
    out = []
    for code in chosen:
        cls = Classroom(school_id=school.id, name=classes[0].name, grade=classes[0].grade, subject=code)
        s.add(cls)
        s.flush()
        s.add(TeacherClassroom(user_id=user.id, classroom_id=cls.id))
        student_cards.enroll_everywhere(s, school, cls)
        out.append(cls)
    log_action(s, action="signup.subjects_added", school_id=school.id, user_id=user.id, details={"subjects": chosen})
    return out


def start_state(s: Session, user_id: uuid.UUID) -> dict:
    """B5 : où en est l'enseignant avant son premier check-in."""
    from sqlalchemy import func
    from src.models.checkin import CheckIn
    from src.models.identity import StudentCard
    school, classes = group_of(s, user_id)
    n = s.execute(select(func.count()).select_from(StudentCard).where(StudentCard.school_id == school.id)).scalar_one()
    used = s.execute(select(func.count()).select_from(StudentCard).where(
        StudentCard.school_id == school.id, StudentCard.first_used_at.is_not(None))).scalar_one()
    first = s.execute(select(CheckIn.id).where(CheckIn.school_id == school.id).limit(1)).first() is not None
    return {"group": classes[0].name, "students": n,
            # un élève déjà entré par sa carte vaut distribution
            "cards_handed": school.cards_handed_at is not None or used > 0, "first_checkin": first}


def mark_cards_handed(s: Session, user_id: uuid.UUID) -> None:
    school, _ = group_of(s, user_id)
    if school.cards_handed_at is None:
        school.cards_handed_at = utcnow()
        log_action(s, action="signup.cards_handed", school_id=school.id, user_id=user_id)
