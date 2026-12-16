"""Classes d'une école cliente créées à la main, sans annuaire (constat de production du 2026-12-16).

Une école qui n'a ni OneRoster, ni Google Classroom, ni Wonde reçoit ici ses classes, ses
enseignants et ses élèves : par l'écran IT (admin IT de l'organisation) ou par la console
(super admin). Même modèle que l'annuaire (`src/rostering/sync.py`) :

- une classe, un enseignant ou un élève créés ici n'ont **pas** d'`external_ref` : la
  synchronisation d'un annuaire branché plus tard ne les désactive jamais (elle ne touche qu'à ce
  qu'elle a créé). Les comptes sont repris par e-mail si l'annuaire les apporte ensuite ; une
  classe de l'annuaire, elle, arrive à côté de la classe manuelle, qu'on archive alors ;
- un enseignant ou un élève se connecte par la connexion de son école (SSO, Google, Microsoft) :
  le compte est rattaché par son e-mail, aucune carte (les cartes restent aux espaces individuels) ;
- un compte qui appartient déjà à une **autre** organisation cliente est refusé (isolation
  tenant, invariant 7) ; l'espace personnel d'un enseignant individuel ne compte pas ;
- prénom seulement pour les élèves (Q26), comme ce que transmet l'IdP de l'école ;
- une classe de l'annuaire se lit ici mais ne se modifie pas : l'annuaire fait foi.

Import CSV : une ligne par personne, en-tête obligatoire
`class,grade,subject,role,email,first_name` (role = teacher | student). Tout est vérifié avant
d'écrire ; avec `dry_run`, rien n'est écrit et le rapport dit ce qui serait créé.
"""
from __future__ import annotations

import csv
import io
import re
import uuid
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.models.base import Role, utcnow
from src.models.measurement import School, Student
from src.models.org import AppUser, Classroom, Membership, Organization, StudentClassroom, TeacherClassroom
from src.models.subject import SubjectArea
from src.licensing.plans import is_individual
from src.rostering.sync import _recompute_homeroom

MAX_IMPORT_ROWS = 2000
GRADES = range(0, 13)          # 0 = maternelle (KG), puis 1 à 12
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
CSV_HEADER = ["class", "grade", "subject", "role", "email", "first_name"]


class ClassesError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


# --- Règles communes -------------------------------------------------------------------------

def _norm_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if not _EMAIL.match(email):
        raise ClassesError("email", f"e-mail invalide : {raw!r}")
    return email


def _first_name(raw: str) -> str:
    name = " ".join((raw or "").split())[:80]
    if not name:
        raise ClassesError("first_name", "prénom manquant")
    return name


def _subjects(s: Session) -> Dict[str, SubjectArea]:
    return {r.code: r for r in s.execute(select(SubjectArea)).scalars()}


def _check_subject(s: Session, code: str, known: Optional[Dict[str, SubjectArea]] = None) -> str:
    code = (code or "MATH").strip().upper()
    known = known if known is not None else _subjects(s)
    row = known.get(code)
    if row is None:
        raise ClassesError("subject", f"matière inconnue : {code}")
    if row.hidden:
        raise ClassesError("subject_hidden", f"matière non proposée aux écoles : {code}")
    return code


def _check_grade(raw) -> int:
    try:
        grade = int(str(raw).strip())
    except (TypeError, ValueError):
        raise ClassesError("grade", f"niveau invalide : {raw!r}")
    if grade not in GRADES:
        raise ClassesError("grade", f"niveau hors de 0 à 12 : {grade}")
    return grade


def _orgs_of(s: Session, user: AppUser) -> List[Organization]:
    """Organisations où ce compte a un rôle (directement, ou par une école)."""
    ids = set()
    for m in s.execute(select(Membership).where(Membership.user_id == user.id)).scalars():
        if m.organization_id is not None:
            ids.add(m.organization_id)
        elif m.school_id is not None:
            sc = s.get(School, m.school_id)
            if sc is not None:
                ids.add(sc.organization_id)
    return [o for o in (s.get(Organization, i) for i in ids) if o is not None and o.deleted_at is None]


def _account(s: Session, email: str, org: Organization) -> Tuple[AppUser, bool]:
    """Compte de cet e-mail, créé au besoin. Refusé s'il appartient à une autre école cliente."""
    user = s.execute(select(AppUser).where(AppUser.email == email)).scalar_one_or_none()
    if user is None:
        user = AppUser(email=email)
        s.add(user); s.flush()
        return user, True
    others = [o for o in _orgs_of(s, user) if o.id != org.id and not is_individual(o)]
    if others:
        raise ClassesError("other_org", f"{email} appartient déjà à une autre organisation", 409)
    if user.deleted_at is not None or not user.is_active:
        if user.external_ref:
            raise ClassesError("roster_disabled", f"{email} a été désactivé par l'annuaire de l'école", 409)
        user.deleted_at, user.is_active = None, True
    return user, False


def _membership(s: Session, user: AppUser, role: Role, school: School) -> None:
    exists = s.execute(select(Membership.id).where(
        Membership.user_id == user.id, Membership.role == role, Membership.school_id == school.id)).first()
    if exists is None:
        s.add(Membership(user_id=user.id, role=role, organization_id=school.organization_id, school_id=school.id))


# --- Lecture -----------------------------------------------------------------------------------

def class_payload(s: Session, c: Classroom) -> dict:
    teachers = s.execute(select(AppUser).join(TeacherClassroom, TeacherClassroom.user_id == AppUser.id)
                         .where(TeacherClassroom.classroom_id == c.id).order_by(AppUser.email)).scalars().all()
    students = s.execute(select(Student).join(StudentClassroom, StudentClassroom.student_id == Student.id)
                         .where(StudentClassroom.classroom_id == c.id, Student.deleted_at.is_(None))
                         .order_by(Student.first_name)).scalars().all()
    emails = {}
    if students:
        ids = [st.user_id for st in students if st.user_id]
        emails = dict(s.execute(select(AppUser.id, AppUser.email).where(AppUser.id.in_(ids))).all()) if ids else {}
    return {
        "id": str(c.id), "school_id": str(c.school_id), "name": c.name, "grade": c.grade, "subject": c.subject,
        "source": "roster" if c.external_ref else "manual", "editable": c.external_ref is None,
        "teachers": [{"user_id": str(u.id), "email": u.email, "first_name": u.first_name} for u in teachers],
        "students": [{"student_id": str(st.id), "first_name": st.first_name, "email": emails.get(st.user_id)}
                     for st in students],
    }


def list_classes(s: Session, school: School) -> List[dict]:
    rows = s.execute(select(Classroom).where(Classroom.school_id == school.id, Classroom.deleted_at.is_(None))
                     .order_by(Classroom.grade.nulls_last(), Classroom.name)).scalars().all()
    return [class_payload(s, c) for c in rows]


# --- Écriture ----------------------------------------------------------------------------------

def _editable(c: Classroom) -> None:
    if c.deleted_at is not None:
        raise ClassesError("archived", "classe archivée", 404)
    if c.external_ref is not None:
        raise ClassesError("roster", "classe de l'annuaire : elle se modifie dans l'annuaire de l'école", 409)


def _name_free(s: Session, school: School, name: str, except_id: Optional[uuid.UUID] = None) -> None:
    q = select(Classroom.id).where(Classroom.school_id == school.id, Classroom.deleted_at.is_(None),
                                   func.lower(Classroom.name) == name.lower())
    if except_id is not None:
        q = q.where(Classroom.id != except_id)
    if s.execute(q).first() is not None:
        raise ClassesError("duplicate", f"une classe « {name} » existe déjà dans cette école", 409)


def create_class(s: Session, school: School, *, name: str, grade, subject: str, actor: uuid.UUID) -> Classroom:
    name = " ".join((name or "").split())[:80]
    if not name:
        raise ClassesError("name", "nom de classe manquant")
    g = _check_grade(grade)
    code = _check_subject(s, subject)
    _name_free(s, school, name)
    c = Classroom(school_id=school.id, name=name, grade=g, subject=code)
    s.add(c); s.flush()
    log_action(s, action="classroom.create", school_id=school.id, user_id=actor, resource_type="classroom",
               resource_id=c.id, details={"name": name, "grade": g, "subject": code, "via": "manual"})
    return c


def update_class(s: Session, c: Classroom, *, name: Optional[str], grade, actor: uuid.UUID) -> Classroom:
    _editable(c)
    school = s.get(School, c.school_id)
    if name is not None:
        name = " ".join(name.split())[:80]
        if not name:
            raise ClassesError("name", "nom de classe manquant")
        _name_free(s, school, name, except_id=c.id)
        c.name = name
    if grade is not None:
        c.grade = _check_grade(grade)
    log_action(s, action="classroom.update", school_id=c.school_id, user_id=actor, resource_type="classroom",
               resource_id=c.id, details={"name": c.name, "grade": c.grade})
    return c


def archive_class(s: Session, c: Classroom, *, actor: uuid.UUID) -> None:
    """Archive (jamais de suppression) : les réponses et les preuves restent, la classe disparaît des vues."""
    _editable(c)
    c.deleted_at = utcnow()
    affected = [sc.student_id for sc in s.execute(
        select(StudentClassroom).where(StudentClassroom.classroom_id == c.id)).scalars()]
    s.flush()
    for st_id in affected:
        _recompute_homeroom(s, st_id)
    log_action(s, action="classroom.archive", school_id=c.school_id, user_id=actor, resource_type="classroom",
               resource_id=c.id, details={"name": c.name})


def add_teacher(s: Session, c: Classroom, *, email: str, actor: uuid.UUID) -> AppUser:
    _editable(c)
    school = s.get(School, c.school_id)
    org = s.get(Organization, school.organization_id)
    user, created = _account(s, _norm_email(email), org)
    _membership(s, user, Role.TEACHER, school)
    if s.get(TeacherClassroom, (user.id, c.id)) is None:
        s.add(TeacherClassroom(user_id=user.id, classroom_id=c.id))
    s.flush()
    log_action(s, action="classroom.teacher_add", school_id=school.id, user_id=actor, resource_type="classroom",
               resource_id=c.id, details={"email": user.email, "created_user": created})
    return user


def remove_teacher(s: Session, c: Classroom, *, user_id: uuid.UUID, actor: uuid.UUID) -> None:
    _editable(c)
    link = s.get(TeacherClassroom, (user_id, c.id))
    if link is None:
        raise ClassesError("not_found", "enseignant absent de cette classe", 404)
    s.delete(link); s.flush()
    log_action(s, action="classroom.teacher_remove", school_id=c.school_id, user_id=actor,
               resource_type="classroom", resource_id=c.id, details={"user_id": str(user_id)})


def _student(s: Session, school: School, org: Organization, email: str, first_name: str) -> Tuple[Student, bool]:
    user, created = _account(s, email, org)
    st = s.execute(select(Student).where(Student.user_id == user.id)).scalar_one_or_none()
    if st is not None and st.school_id != school.id and st.deleted_at is None:
        other = s.get(School, st.school_id)
        if other is None or other.organization_id != org.id:
            raise ClassesError("other_org", f"{email} est élève dans une autre organisation", 409)
    _membership(s, user, Role.STUDENT, school)
    if st is None:
        st = Student(school_id=school.id, user_id=user.id, first_name=first_name)
        s.add(st); s.flush()
        return st, True
    if st.deleted_at is not None:
        st.deleted_at = None
    if st.school_id != school.id and not st.external_ref:
        st.school_id = school.id
    if first_name and not st.external_ref:      # l'annuaire fait foi pour ses élèves (Q26)
        st.first_name = first_name
    return st, created


def add_students(s: Session, c: Classroom, rows: List[dict], *, actor: uuid.UUID) -> List[Student]:
    """Ajoute des élèves (e-mail + prénom) à la classe. Tout est vérifié avant d'écrire."""
    _editable(c)
    if not rows:
        raise ClassesError("empty", "aucun élève")
    clean = []
    seen = set()
    for r in rows:
        email = _norm_email(r.get("email", ""))
        if email in seen:
            raise ClassesError("duplicate", f"{email} apparaît deux fois")
        seen.add(email)
        clean.append((email, _first_name(r.get("first_name", ""))))
    school = s.get(School, c.school_id)
    org = s.get(Organization, school.organization_id)
    out, n_new = [], 0
    for email, first in clean:
        st, created = _student(s, school, org, email, first)
        n_new += int(created)
        if s.get(StudentClassroom, (st.id, c.id)) is None:
            s.add(StudentClassroom(student_id=st.id, classroom_id=c.id))
        out.append(st)
    s.flush()
    for st in out:
        _recompute_homeroom(s, st.id)
    log_action(s, action="classroom.students_add", school_id=school.id, user_id=actor, resource_type="classroom",
               resource_id=c.id, details={"count": len(out), "created_accounts": n_new})
    return out


def remove_student(s: Session, c: Classroom, *, student_id: uuid.UUID, actor: uuid.UUID) -> None:
    """Sort l'élève de la classe ; son compte et ses réponses restent (purge selon les durées prévues)."""
    _editable(c)
    link = s.get(StudentClassroom, (student_id, c.id))
    if link is None:
        raise ClassesError("not_found", "élève absent de cette classe", 404)
    s.delete(link); s.flush()
    _recompute_homeroom(s, student_id)
    log_action(s, action="classroom.student_remove", school_id=c.school_id, user_id=actor,
               resource_type="classroom", resource_id=c.id, details={"student_id": str(student_id)})


# --- Import CSV ----------------------------------------------------------------------------------

@dataclass
class ImportReport:
    rows: int = 0
    classes_created: List[str] = field(default_factory=list)
    teachers: int = 0
    students: int = 0
    errors: List[dict] = field(default_factory=list)
    dry_run: bool = True

    def payload(self) -> dict:
        return {"rows": self.rows, "classes_created": self.classes_created, "teachers": self.teachers,
                "students": self.students, "errors": self.errors, "dry_run": self.dry_run,
                "applied": not self.dry_run and not self.errors}


def import_csv(s: Session, school: School, text: str, *, dry_run: bool, actor: uuid.UUID) -> ImportReport:
    """Importe classes, enseignants et élèves. Rien n'est écrit s'il reste une erreur."""
    rep = ImportReport(dry_run=dry_run)
    text = (text or "").lstrip("﻿")
    try:
        sample = text[:2048]
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t") if sample.strip() else csv.excel
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    header = [(h or "").strip().lower() for h in (reader.fieldnames or [])]
    missing = [h for h in CSV_HEADER if h not in header]
    if missing:
        rep.errors.append({"line": 1, "error": "header", "detail": "colonnes manquantes : " + ", ".join(missing)})
        return rep
    reader.fieldnames = header
    known = _subjects(s)
    org = s.get(Organization, school.organization_id)
    existing = {c.name.lower(): c for c in s.execute(select(Classroom).where(
        Classroom.school_id == school.id, Classroom.deleted_at.is_(None))).scalars()}
    plan_classes: Dict[str, dict] = {}
    plan_rows: List[Tuple[str, str, str, str]] = []     # (classe, rôle, e-mail, prénom)
    seen_people = set()
    for i, raw in enumerate(reader, start=2):
        if not any((v or "").strip() for v in raw.values() if isinstance(v, str)):
            continue
        rep.rows += 1
        if rep.rows > MAX_IMPORT_ROWS:
            rep.errors.append({"line": i, "error": "too_many", "detail": f"plus de {MAX_IMPORT_ROWS} lignes"})
            break
        try:
            cname = " ".join((raw.get("class") or "").split())[:80]
            if not cname:
                raise ClassesError("name", "nom de classe manquant")
            role = (raw.get("role") or "").strip().lower()
            if role not in ("teacher", "student"):
                raise ClassesError("role", f"rôle invalide : {raw.get('role')!r} (teacher ou student)")
            email = _norm_email(raw.get("email", ""))
            first = (raw.get("first_name") or "").strip()
            if role == "student":
                first = _first_name(first)
            key = cname.lower()
            cur = existing.get(key)
            if cur is not None:
                if cur.external_ref is not None:
                    raise ClassesError("roster", f"« {cname} » vient de l'annuaire : non modifiable ici")
            elif key not in plan_classes:
                plan_classes[key] = {"name": cname, "grade": _check_grade(raw.get("grade")),
                                     "subject": _check_subject(s, raw.get("subject") or "MATH", known)}
            if (key, email) in seen_people:
                raise ClassesError("duplicate", f"{email} apparaît deux fois dans « {cname} »")
            seen_people.add((key, email))
            existing_user = s.execute(select(AppUser).where(AppUser.email == email)).scalar_one_or_none()
            if existing_user is not None:
                others = [o for o in _orgs_of(s, existing_user) if o.id != org.id and not is_individual(o)]
                if others:
                    raise ClassesError("other_org", f"{email} appartient déjà à une autre organisation")
            plan_rows.append((key, role, email, first))
        except ClassesError as e:
            rep.errors.append({"line": i, "error": e.code, "detail": e.message})
    rep.classes_created = [v["name"] for v in plan_classes.values()]
    rep.teachers = len({r[2] for r in plan_rows if r[1] == "teacher"})
    rep.students = len({r[2] for r in plan_rows if r[1] == "student"})
    if dry_run or rep.errors:
        return rep
    # Écriture : tout ou rien (l'appelant ne commit que si aucune exception).
    classes = dict(existing)
    for key, spec in plan_classes.items():
        classes[key] = create_class(s, school, name=spec["name"], grade=spec["grade"], subject=spec["subject"],
                                    actor=actor)
    by_class: Dict[str, List[dict]] = {}
    for key, role, email, first in plan_rows:
        if role == "teacher":
            add_teacher(s, classes[key], email=email, actor=actor)
        else:
            by_class.setdefault(key, []).append({"email": email, "first_name": first})
    for key, rows in by_class.items():
        add_students(s, classes[key], rows, actor=actor)
    log_action(s, action="classroom.import_csv", school_id=school.id, user_id=actor, resource_type="school",
               resource_id=school.id, details={"rows": rep.rows, "classes_created": len(rep.classes_created),
                                               "teachers": rep.teachers, "students": rep.students})
    return rep
