"""Élèves à carte d'un enseignant individuel (phase K, K4) : écrans B2 à B4 et C1 à C4.

L'enseignant colle sa liste ; Atlas crée un compte par élève et une carte imprimable. L'élève
entre par le QR de sa carte, ou par l'identifiant et le code écrits dessous.

Règles :

- **Prénom seulement.** Le navigateur retire le nom de famille avant tout envoi ; le serveur
  refuse tout de même ce qui ressemble à un nom complet (un mot, plus une initiale au besoin).
  Deux élèves du groupe ne portent jamais le même nom affiché.
- **Réservé aux espaces individuels.** Une école cliente garde la connexion de l'école.
- **Plafond** de l'offre (100 élèves pour Atlas One).
- **Deux secrets par carte** : le jeton du QR et le code à 6 chiffres. Empreintes en base, plus une
  copie chiffrée pour le réaffichage. « Nouvelle carte » remplace tout et ferme les sessions.
- **Essais** : au-delà de `MAX_FAILED` codes faux depuis la dernière entrée réussie, la carte est
  bloquée jusqu'à ce que l'enseignant en fasse une nouvelle.
- **Fin d'année** : la carte cesse de marcher le 15 août (`ATLAS_STUDENT_CARD_END`, « MM-JJ »).
- **Responsable des données** : l'établissement de l'enseignant ; Atlas agit pour son compte
  (décision du 2026-12-14, notice de confidentialité §1).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import uuid
from datetime import datetime, timezone
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.imports import credentials
from src.licensing import plans
from src.models.base import ensure_utc, utcnow
from src.models.identity import StudentCard
from src.models.measurement import School, Student
from src.models.org import (AppUser, Classroom, Membership, Organization, Role,
                            StudentClassroom)
from src.onboarding import individual as ind
from src.rbac import sessions as auth_sessions
from src.rbac.auth import _secret

LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ"        # sans I, L, O
ID_DIGITS = "23456789"                     # sans 0 ni 1
MAX_FAILED = 20
SESSION_S = 12 * 3600                      # une journée de classe
IDLE_S = 3600                              # décision du 2026-12-14 : une heure d'inactivité
#: un mot (lettres de toute écriture, trait d'union, apostrophe), puis au besoin une initiale
NAME_RE = re.compile(r"^[^\W\d_]+(?:[-'’][^\W\d_]+)*(?: [^\W\d_]\.?)?$", re.UNICODE)


class CardError(ValueError):
    """`reason` : not_individual | no_class | cap | family_name | duplicate | invalid | unknown |
    blocked | expired."""

    def __init__(self, reason: str, detail: str = "", status: int = 400, data: Optional[dict] = None):
        super().__init__(detail or reason)
        self.reason, self.status, self.data = reason, status, data or {}


# --- noms ---------------------------------------------------------------------------------

def clean_name(raw: str) -> str:
    name = " ".join((raw or "").split())
    if not name or len(name) > 40 or not NAME_RE.match(name):
        raise CardError("family_name", name[:40] or "nom vide", 422)
    return name


# --- secrets ------------------------------------------------------------------------------

def _hash(kind: str, value: str) -> str:
    return hmac.new(_secret(), f"card:{kind}:{value}".encode(), hashlib.sha256).hexdigest()


def norm_id(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", raw or "").upper()[:8]


def show_id(login_id: str) -> str:
    return f"{login_id[:4]}-{login_id[4:]}"


def _new_login_id(s: Session) -> str:
    for _ in range(50):
        cand = "".join(secrets.choice(LETTERS) for _ in range(4)) + "".join(secrets.choice(ID_DIGITS) for _ in range(2))
        if s.execute(select(StudentCard.id).where(StudentCard.login_id == cand)).first() is None:
            return cand
    raise CardError("invalid", "aucun identifiant libre", 503)


def end_of_year(now: Optional[datetime] = None) -> datetime:
    """Prochaine fin d'année scolaire : le 15 août, fin de journée (UTC)."""
    now = now or utcnow()
    try:
        month, day = (int(x) for x in os.environ.get("ATLAS_STUDENT_CARD_END", "08-15").split("-"))
        end = datetime(now.year, month, day, 23, 59, 59, tzinfo=timezone.utc)
    except ValueError:
        end = datetime(now.year, 8, 15, 23, 59, 59, tzinfo=timezone.utc)
    return end if end > now else end.replace(year=now.year + 1)


def _fill(card: StudentCard) -> Tuple[str, str]:
    """Tire un code et un jeton neufs. L'identifiant ne change pas."""
    code = f"{secrets.randbelow(10 ** 6):06d}"
    qr = secrets.token_urlsafe(24)
    card.code_hash = _hash("code", f"{card.login_id}:{code}")
    card.qr_hash = _hash("qr", qr)
    card.secret_enc = credentials.encrypt(json.dumps({"code": code, "qr": qr}))
    card.failed, card.created_at, card.expires_at = 0, utcnow(), end_of_year()
    card.first_used_at = card.last_used_at = None
    return code, qr


def secrets_of(card: StudentCard) -> Optional[dict]:
    plain = credentials.decrypt(card.secret_enc)
    try:
        return json.loads(plain) if plain else None
    except ValueError:
        return None


# --- côté enseignant ----------------------------------------------------------------------

def space(s: Session, user_id: uuid.UUID) -> Tuple[School, List[Classroom]]:
    school = ind.individual_school(s, user_id)
    if school is None:
        raise CardError("not_individual", "réservé aux enseignants individuels", 403)
    classes = ind.classrooms_of(s, school)
    if not classes:
        raise CardError("no_class", "installez d'abord votre classe", 409)
    return school, classes


def _students(s: Session, school: School) -> List[Tuple[Student, StudentCard]]:
    rows = s.execute(select(Student, StudentCard).join(StudentCard, StudentCard.student_id == Student.id)
                     .where(Student.school_id == school.id, Student.deleted_at.is_(None))).all()
    return sorted(((st, c) for st, c in rows), key=lambda r: ((r[0].first_name or "").casefold(), str(r[0].id)))


def cap_of(s: Session, school: School) -> int:
    return plans.plan_of(s.get(Organization, school.organization_id)).max_students


def row(st: Student, card: StudentCard) -> dict:
    now = utcnow()
    state = ("blocked" if card.failed >= MAX_FAILED else "expired" if ensure_utc(card.expires_at) <= now
             else "signed_in" if card.first_used_at else "not_yet")
    return {"id": str(st.id), "name": st.first_name, "login_id": show_id(card.login_id), "state": state}


def listing(s: Session, user_id: uuid.UUID) -> dict:
    school, classes = space(s, user_id)
    rows = _students(s, school)
    return {"group": {"name": classes[0].name, "grade": classes[0].grade, "classroom_id": str(classes[0].id)},
            "cap": cap_of(s, school), "count": len(rows), "students": [row(st, c) for st, c in rows]}


def add(s: Session, user_id: uuid.UUID, names: List[str]) -> List[Student]:
    """Crée un compte et une carte par prénom. Tout ou rien. Ne commit pas."""
    school, classes = space(s, user_id)
    cleaned = [clean_name(n) for n in names or []]
    if not cleaned:
        raise CardError("invalid", "aucun élève", 422)
    have = {(st.first_name or "").casefold() for st, _ in _students(s, school)}
    seen, twice = set(), []
    for n in cleaned:
        key = n.casefold()
        if key in have or key in seen:
            twice.append(n)
        seen.add(key)
    if twice:
        raise CardError("duplicate", ", ".join(twice), 409, {"names": twice})
    cap = cap_of(s, school)
    if len(have) + len(cleaned) > cap:
        raise CardError("cap", f"{cap} élèves au plus", 409, {"cap": cap, "count": len(have)})
    out = []
    for name in cleaned:
        user = AppUser(email=f"card-{uuid.uuid4().hex}@cards.atlas.invalid", first_name=name)
        s.add(user)
        s.flush()
        s.add(Membership(user_id=user.id, role=Role.STUDENT, school_id=school.id))
        st = Student(school_id=school.id, classroom_id=classes[0].id, user_id=user.id, first_name=name)
        s.add(st)
        s.flush()
        for cls in classes:
            s.add(StudentClassroom(student_id=st.id, classroom_id=cls.id))
        card = StudentCard(student_id=st.id, school_id=school.id, login_id=_new_login_id(s),
                           code_hash="", qr_hash="", secret_enc="", expires_at=end_of_year())
        _fill(card)
        s.add(card)
        s.flush()
        out.append(st)
    log_action(s, action="cards.students_added", school_id=school.id, user_id=user_id, details={"n": len(out)})
    return out


def rename_group(s: Session, user_id: uuid.UUID, name: str) -> str:
    """B2 : le nom du groupe (« Grade 4 · 4B ») vaut pour toutes ses matières."""
    school, classes = space(s, user_id)
    name = " ".join((name or "").split())[:80]
    if not name:
        raise CardError("invalid", "nom du groupe obligatoire", 422)
    for cls in classes:
        cls.name = name
    return name


def enroll_everywhere(s: Session, school: School, classroom: Classroom) -> None:
    """Une matière ajoutée au groupe (K5) : ses élèves à carte y sont inscrits."""
    for st, _ in _students(s, school):
        if s.get(StudentClassroom, (st.id, classroom.id)) is None:
            s.add(StudentClassroom(student_id=st.id, classroom_id=classroom.id))


def owned(s: Session, user_id: uuid.UUID, student_id: uuid.UUID) -> Tuple[Student, StudentCard, School]:
    """L'élève à carte de CET enseignant, sinon 404 (jamais 403 : rien à révéler)."""
    school, _ = space(s, user_id)
    st = s.get(Student, student_id)
    card = s.execute(select(StudentCard).where(StudentCard.student_id == student_id)).scalar_one_or_none()
    if st is None or card is None or st.school_id != school.id or st.deleted_at is not None:
        raise CardError("unknown", "élève introuvable", 404)
    return st, card, school


def rename(s: Session, user_id: uuid.UUID, student_id: uuid.UUID, name: str) -> Student:
    st, _, school = owned(s, user_id, student_id)
    name = clean_name(name)
    if any(o.id != st.id and (o.first_name or "").casefold() == name.casefold() for o, _ in _students(s, school)):
        raise CardError("duplicate", name, 409, {"names": [name]})
    st.first_name = name
    if st.user_id:
        u = s.get(AppUser, st.user_id)
        if u is not None:
            u.first_name = name
    log_action(s, action="cards.student_renamed", school_id=school.id, user_id=user_id, resource_type="student",
               resource_id=st.id)
    return st


def renew(s: Session, user_id: uuid.UUID, student_id: uuid.UUID) -> Tuple[Student, StudentCard]:
    """« Nouvelle carte » : l'ancienne cesse de marcher aussitôt, sessions ouvertes comprises."""
    st, card, school = owned(s, user_id, student_id)
    _fill(card)
    if st.user_id:
        auth_sessions.revoke_all(s, st.user_id, reason="new_card")
    log_action(s, action="cards.renewed", school_id=school.id, user_id=user_id, resource_type="student",
               resource_id=st.id)
    return st, card


def cards(s: Session, user_id: uuid.UUID, web_base: str, student_id: Optional[uuid.UUID] = None) -> dict:
    """Les cartes en clair, pour l'impression ou le réaffichage. Journalisé."""
    school, classes = space(s, user_id)
    rows = _students(s, school)
    if student_id is not None:
        rows = [r for r in rows if r[0].id == student_id]
        if not rows:
            raise CardError("unknown", "élève introuvable", 404)
    out = []
    for st, card in rows:
        sec = secrets_of(card)
        if sec is None:                     # clé de chiffrement changée : la carte est à refaire
            out.append({**row(st, card), "code": None, "qr_url": None})
            continue
        out.append({**row(st, card), "code": sec["code"], "qr_url": f"{web_base}/enter#k={sec['qr']}"})
    log_action(s, action="cards.shown", school_id=school.id, user_id=user_id,
               details={"n": len(out), "one": student_id is not None})
    return {"group": {"name": classes[0].name, "grade": classes[0].grade},
            "expires_on": end_of_year().date().isoformat(), "cards": out}


def export(s: Session, user_id: uuid.UUID, student_id: uuid.UUID) -> dict:
    """Tout ce qu'Atlas garde sur cet élève (droit d'accès, demandé par l'enseignant)."""
    from src.models.measurement import Response, StudentCompetencyAbility
    st, card, school = owned(s, user_id, student_id)
    abilities = s.execute(select(StudentCompetencyAbility).where(StudentCompetencyAbility.student_id == st.id)).scalars().all()
    responses = s.execute(select(Response).where(Response.student_id == st.id).order_by(Response.created_at)).scalars().all()
    log_action(s, action="cards.student_exported", school_id=school.id, user_id=user_id, resource_type="student",
               resource_id=st.id)
    return {
        "student": {"id": str(st.id), "name": st.first_name, "login_id": show_id(card.login_id),
                    "card_created_at": card.created_at.isoformat(), "card_expires_at": card.expires_at.isoformat(),
                    "first_signed_in_at": card.first_used_at.isoformat() if card.first_used_at else None,
                    "last_signed_in_at": card.last_used_at.isoformat() if card.last_used_at else None},
        "classrooms": [str(c) for c in s.execute(select(StudentClassroom.classroom_id)
                                                 .where(StudentClassroom.student_id == st.id)).scalars()],
        # invariant 3 : mesuré et estimé distingués, avec la confiance
        "abilities": [{"competency_id": str(a.competency_id), "ability_elo": a.ability_elo, "n_direct": a.n_direct,
                       "measured": a.n_direct > 0, "confidence": a.confidence,
                       "last_measured_at": a.last_measured_at.isoformat() if a.last_measured_at else None}
                      for a in abilities],
        "responses": [{"item_id": str(r.item_id), "competency_id": str(r.competency_id), "is_correct": r.is_correct,
                       "selected": r.selected, "response_time_ms": r.response_time_ms, "language": r.language.value,
                       "source": r.source, "at": r.created_at.isoformat()} for r in responses],
    }


def remove(s: Session, user_id: uuid.UUID, student_id: uuid.UUID) -> dict:
    """Retire l'élève : effacement dur (réponses, mesures, compte, carte)."""
    from src.compliance.service import erase_student
    st, _, school = owned(s, user_id, student_id)
    res = erase_student(s, st)
    log_action(s, action="cards.student_removed", school_id=school.id, user_id=user_id, resource_type="student",
               resource_id=student_id)
    return res


# --- côté élève ---------------------------------------------------------------------------

def _usable(s: Session, card: Optional[StudentCard]) -> Tuple[Student, StudentCard]:
    if card is None:
        raise CardError("unknown", "carte inconnue", 401)
    st = s.get(Student, card.student_id)
    school = s.get(School, card.school_id)
    if st is None or st.deleted_at is not None or st.user_id is None or school is None or school.deleted_at is not None:
        raise CardError("unknown", "carte inconnue", 401)
    if card.failed >= MAX_FAILED:
        raise CardError("blocked", "carte bloquée", 423)
    if ensure_utc(card.expires_at) <= utcnow():
        raise CardError("expired", "carte expirée", 410)
    return st, card


def sign_in(s: Session, *, token: Optional[str] = None, login_id: Optional[str] = None,
            code: Optional[str] = None) -> Tuple[Student, StudentCard]:
    """Vérifie la carte. Un code faux est compté et VALIDÉ (le compteur tient). Ne commit pas le succès."""
    if token:
        card = s.execute(select(StudentCard).where(StudentCard.qr_hash == _hash("qr", token))).scalar_one_or_none()
        st, card = _usable(s, card)
    else:
        lid = norm_id(login_id or "")
        card = s.execute(select(StudentCard).where(StudentCard.login_id == lid)).scalar_one_or_none() if lid else None
        st, card = _usable(s, card)
        digits = re.sub(r"\D", "", code or "")
        if not hmac.compare_digest(card.code_hash, _hash("code", f"{card.login_id}:{digits}")):
            card.failed += 1
            s.commit()
            raise CardError("blocked" if card.failed >= MAX_FAILED else "unknown", "identifiant ou code incorrect",
                            423 if card.failed >= MAX_FAILED else 401)
    now = utcnow()
    card.failed = 0
    card.first_used_at = card.first_used_at or now
    card.last_used_at = now
    return st, card


def is_card_student(s: Session, student_id: Optional[uuid.UUID]) -> bool:
    if student_id is None:
        return False
    return s.execute(select(func.count()).select_from(StudentCard).where(StudentCard.student_id == student_id)).scalar_one() > 0
