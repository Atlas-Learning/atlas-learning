"""F2 · Espace super admin — choisir matière → école → classe → élève, puis travailler dans les
vues enseignant existantes (qui autorisent déjà le super admin, `is_super`).

- `GET /super/subjects` : matières du registre (F4), avec leur nombre de compétences.
- `POST /super/subjects` : ajouter une matière (code, libellés EN/AR) — F5 y importera un programme.
- `GET /super/schools?subject=` : écoles ayant au moins une classe de cette matière.
- `GET /super/schools/{id}/classrooms?subject=` : classes d'une école (effectif, niveau, dernier check-in).
- `GET /super/context?classroom_id=…[&student_id=…]` : libellés du bandeau « vous consultez … »
  et JOURNALISATION de l'ouverture (`super.open_classroom`, `super.open_student`).

Réservé au super admin Atlas : tout autre rôle reçoit 403, même sur sa propre école.
Aucun résultat d'élève ici (seulement des effectifs) ; le prénom n'apparaît que dans le
contexte d'un élève ouvert, comme pour l'enseignant (G0).
"""
from __future__ import annotations

import re
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.api.display import student_display_name
from src.api.views_service import _class_student_ids
from src.audit import log_action
from src.models.checkin import CheckIn
from src.models.competency import Competency
from src.models.measurement import School, Student
from src.models.org import Classroom, Organization
from src.models.subject import DEFAULT_SUBJECT, SubjectArea, all_subjects, subject_names
from src.rbac.authz import UserContext, is_super

router = APIRouter()

CODE_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,31}$")


def _super(ctx: UserContext) -> None:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")


def _subject(s: Session, code: str) -> dict:
    names = subject_names(s, code)
    if names is None:
        raise HTTPException(status_code=404, detail="matière inconnue")
    return {"code": code, **names}


@router.get("/subjects")
def subjects_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Noms EN/AR des matières (F6, formulaire enseignant). Aucune donnée d'école : tout compte connecté."""
    return {"subjects": [{"code": c, "name_en": en, "name_ar": ar} for c, en, ar in all_subjects(s)]}


@router.get("/super/subjects")
def super_subjects_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    counts = dict(s.execute(select(Competency.subject, func.count()).group_by(Competency.subject)).all())
    from src.models.subject import is_hidden
    return {"subjects": [{"code": c, "name_en": en, "name_ar": ar, "n_skills": counts.get(c, 0),
                          "hidden": is_hidden(s, c)}
                         for c, en, ar in all_subjects(s)]}


class VisibilityIn(BaseModel):
    hidden: bool


@router.post("/super/subjects/{code}/visibility")
def super_subject_visibility_ep(code: str, body: VisibilityIn, ctx: UserContext = Depends(get_context),
                                s: Session = Depends(get_db)):
    """Décision du 2026-12-15 : le super admin masque une matière aux écoles, ou la rend visible
    (éducation islamique, après la relecture d'une personne qualifiée). Journalisé."""
    _super(ctx)
    row = s.get(SubjectArea, code.upper())
    if row is None:
        raise HTTPException(status_code=404, detail="matière inconnue")
    if row.code == DEFAULT_SUBJECT and body.hidden:
        raise HTTPException(status_code=400, detail="les maths ne peuvent pas être masquées")
    if body.hidden:
        from src.models.org import Classroom
        n = s.execute(select(func.count()).select_from(Classroom).where(Classroom.subject == row.code,
                                                                       Classroom.deleted_at.is_(None))).scalar_one()
        if n:
            raise HTTPException(status_code=409, detail=f"{n} classe(s) suivent cette matière : changez d'abord leur matière")
    row.hidden = body.hidden
    from src.audit import log_action
    log_action(s, action="subject.visibility", user_id=ctx.user_id, resource_type="subject",
               details={"code": row.code, "hidden": body.hidden})
    s.commit()
    return {"code": row.code, "hidden": row.hidden}


class SubjectIn(BaseModel):
    code: str
    name_en: str
    name_ar: str


@router.post("/super/subjects")
def super_add_subject_ep(body: SubjectIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Ajoute une matière au registre. Vide au départ : son programme arrive avec l'import (F5)."""
    _super(ctx)
    code = body.code.strip().upper()
    if not CODE_RE.match(code):
        raise HTTPException(status_code=400, detail="code invalide : lettres majuscules, chiffres, _ (2 à 32)")
    if not body.name_en.strip() or not body.name_ar.strip():
        raise HTTPException(status_code=400, detail="libellés anglais et arabe requis")
    if subject_names(s, code) is not None:
        raise HTTPException(status_code=409, detail="cette matière existe déjà")
    s.add(SubjectArea(code=code, name_en=body.name_en.strip(), name_ar=body.name_ar.strip()))
    log_action(s, action="super.subject_create", user_id=ctx.user_id, resource_type="subject",
               details={"code": code})
    s.commit()
    return {"code": code, "name_en": body.name_en.strip(), "name_ar": body.name_ar.strip(), "n_skills": 0}


def _classes(s: Session, school_id: uuid.UUID, subject: Optional[str] = None):
    q = select(Classroom).where(Classroom.school_id == school_id, Classroom.deleted_at.is_(None))
    if subject is not None:
        q = q.where(Classroom.subject == subject)
    return s.execute(q.order_by(Classroom.grade, Classroom.name)).scalars().all()


@router.get("/super/schools")
def super_schools_ep(subject: str = "MATH", ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    _subject(s, subject)
    orgs = {o.id: o for o in s.execute(select(Organization)).scalars()}
    rows = []
    for sch in s.execute(select(School).where(School.deleted_at.is_(None)).order_by(School.name)).scalars():
        org = orgs.get(sch.organization_id)
        if org is not None and org.deleted_at is not None:
            continue
        classes = _classes(s, sch.id, subject)
        if not classes and subject != DEFAULT_SUBJECT:
            continue  # une école sans classe de cette matière n'est pas proposée
        # élèves des classes de CETTE matière (retours test 2 : le total de l'école s'affichait
        # sous « 1 class » en arabe)
        ids: set = set()
        for c in classes:
            ids.update(_class_student_ids(s, c.id))
        n_students = len(ids)
        rows.append({
            "id": str(sch.id), "name": sch.name, "country": sch.country,
            "organization": {"id": str(org.id), "name": org.name} if org else None,
            "n_classes": len(classes), "n_students": n_students,
            "grades": sorted({c.grade for c in classes if c.grade is not None}),
        })
    return {"subject": subject, "schools": rows}


def _school(s: Session, school_id: uuid.UUID) -> School:
    sch = s.get(School, school_id)
    if sch is None or sch.deleted_at is not None:
        raise HTTPException(status_code=404, detail="école introuvable")
    return sch


@router.get("/super/schools/{school_id}/classrooms")
def super_classrooms_ep(school_id: uuid.UUID, subject: Optional[str] = None,
                        ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    sch = _school(s, school_id)
    if subject is not None:
        _subject(s, subject)
    out = []
    for c in _classes(s, sch.id, subject):
        last = s.execute(select(func.max(CheckIn.opened_at)).where(CheckIn.classroom_id == c.id)).scalar()
        out.append({"id": str(c.id), "name": c.name, "grade": c.grade,
                    "subject": c.subject or DEFAULT_SUBJECT,
                    "n_students": len(_class_student_ids(s, c.id)),
                    "last_checkin_at": last.isoformat() if last else None})
    return {"school": {"id": str(sch.id), "name": sch.name}, "classrooms": out}


@router.get("/super/context")
def super_context_ep(classroom_id: uuid.UUID, student_id: Optional[uuid.UUID] = None,
                     ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Bandeau « vous consultez 4B · Al Noor en super admin » — et la trace de chaque ouverture."""
    _super(ctx)
    cls = s.get(Classroom, classroom_id)
    if cls is None or cls.deleted_at is not None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    sch = _school(s, cls.school_id)
    org = s.get(Organization, sch.organization_id) if sch.organization_id else None
    payload = {
        "classroom": {"id": str(cls.id), "name": cls.name, "grade": cls.grade},
        "school": {"id": str(sch.id), "name": sch.name},
        "organization": {"id": str(org.id), "name": org.name} if org else None,
        "subject": _subject(s, cls.subject or DEFAULT_SUBJECT),
        "student": None,
    }
    if student_id is not None:
        st = s.get(Student, student_id)
        if st is None or st.deleted_at is not None or st.id not in _class_student_ids(s, cls.id):
            raise HTTPException(status_code=404, detail="élève introuvable dans cette classe")
        payload["student"] = {"id": str(st.id), "display_name": student_display_name(st)}
        log_action(s, action="super.open_student", school_id=sch.id, user_id=ctx.user_id,
                   resource_type="student", resource_id=st.id, details={"classroom_id": str(cls.id)})
    elif not _opened_recently(s, ctx.user_id, cls.id):
        # une ouverture = une ligne (retours test 2 : l'écran appelle ce contexte plusieurs fois)
        log_action(s, action="super.open_classroom", school_id=sch.id, user_id=ctx.user_id,
                   resource_type="classroom", resource_id=cls.id)
    s.commit()
    return payload


def _opened_recently(s: Session, user_id, classroom_id, seconds: int = 120) -> bool:
    from datetime import timedelta
    from src.models.audit import AuditLog
    from src.models.base import utcnow
    return s.execute(select(AuditLog.id).where(
        AuditLog.action == "super.open_classroom", AuditLog.user_id == user_id,
        AuditLog.resource_id == classroom_id,
        AuditLog.created_at >= utcnow() - timedelta(seconds=seconds)).limit(1)).first() is not None
