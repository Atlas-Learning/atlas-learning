"""F2 · Espace super admin — choisir matière → école → classe → élève, puis travailler dans les
vues enseignant existantes (qui autorisent déjà le super admin, `is_super`).

- `GET /super/subjects` : matières disponibles (les maths seules jusqu'à F4).
- `GET /super/schools` : toutes les écoles clientes, avec organisation, classes, élèves, niveaux.
- `GET /super/schools/{id}/classrooms` : classes d'une école (effectif, niveau, dernier check-in).
- `GET /super/context?classroom_id=…[&student_id=…]` : libellés du bandeau « vous consultez … »
  et JOURNALISATION de l'ouverture (`super.open_classroom`, `super.open_student`).

Réservé au super admin Atlas : tout autre rôle reçoit 403, même sur sa propre école.
Aucun résultat d'élève ici (seulement des effectifs) ; le prénom n'apparaît que dans le
contexte d'un élève ouvert, comme pour l'enseignant (G0).
"""
from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.api.display import student_display_name
from src.api.views_service import _class_student_ids
from src.audit import log_action
from src.models.base import Subject
from src.models.checkin import CheckIn
from src.models.competency import Competency
from src.models.measurement import School, Student
from src.models.org import Classroom, Organization
from src.rbac.authz import UserContext, is_super

router = APIRouter()

# Libellés des matières : l'enum ne porte que le code (F4 en fera une table, libellés EN/AR).
SUBJECT_NAMES = {Subject.MATH: {"name_en": "Maths", "name_ar": "الرياضيات"}}


def _super(ctx: UserContext) -> None:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")


def _subject(code: str) -> Subject:
    try:
        return Subject(code)
    except ValueError:
        raise HTTPException(status_code=404, detail="matière inconnue")


@router.get("/super/subjects")
def super_subjects_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    out = []
    for subj in Subject:
        n = s.execute(select(func.count()).select_from(Competency).where(Competency.subject == subj)).scalar() or 0
        out.append({"code": subj.value, **SUBJECT_NAMES.get(subj, {"name_en": subj.value, "name_ar": subj.value}), "n_skills": n})
    return {"subjects": out}


def _classes(s: Session, school_id: uuid.UUID):
    return s.execute(select(Classroom).where(Classroom.school_id == school_id, Classroom.deleted_at.is_(None))
                     .order_by(Classroom.grade, Classroom.name)).scalars().all()


@router.get("/super/schools")
def super_schools_ep(subject: str = "MATH", ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    _subject(subject)  # une seule matière jusqu'à F4 : toutes les écoles l'enseignent
    orgs = {o.id: o for o in s.execute(select(Organization)).scalars()}
    rows = []
    for sch in s.execute(select(School).where(School.deleted_at.is_(None)).order_by(School.name)).scalars():
        org = orgs.get(sch.organization_id)
        if org is not None and org.deleted_at is not None:
            continue
        classes = _classes(s, sch.id)
        n_students = s.execute(select(func.count()).select_from(Student)
                               .where(Student.school_id == sch.id, Student.deleted_at.is_(None))).scalar() or 0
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
def super_classrooms_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    sch = _school(s, school_id)
    out = []
    for c in _classes(s, sch.id):
        last = s.execute(select(func.max(CheckIn.opened_at)).where(CheckIn.classroom_id == c.id)).scalar()
        out.append({"id": str(c.id), "name": c.name, "grade": c.grade,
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
        "subject": {"code": Subject.MATH.value, **SUBJECT_NAMES[Subject.MATH]},
        "student": None,
    }
    if student_id is not None:
        st = s.get(Student, student_id)
        if st is None or st.deleted_at is not None or st.id not in _class_student_ids(s, cls.id):
            raise HTTPException(status_code=404, detail="élève introuvable dans cette classe")
        payload["student"] = {"id": str(st.id), "display_name": student_display_name(st)}
        log_action(s, action="super.open_student", school_id=sch.id, user_id=ctx.user_id,
                   resource_type="student", resource_id=st.id, details={"classroom_id": str(cls.id)})
    else:
        log_action(s, action="super.open_classroom", school_id=sch.id, user_id=ctx.user_id,
                   resource_type="classroom", resource_id=cls.id)
    s.commit()
    return payload
