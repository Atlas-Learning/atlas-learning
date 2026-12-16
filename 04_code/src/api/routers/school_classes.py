"""Classes d'une école cliente sans annuaire : écran IT (admin IT de l'organisation) et console
(super admin). Service : `src/onboarding/school_classes.py`.

Portée : l'admin IT agit sur les écoles des organisations qu'il administre (`admin_org_ids`) ;
le super admin sur toute école cliente. Jamais sur l'espace personnel d'un enseignant individuel.
Une école d'une autre organisation répond 404 (isolation tenant, invariant 7).
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.licensing.plans import is_individual
from src.models.base import Role
from src.models.measurement import School
from src.models.org import Classroom, Organization
from src.onboarding import school_classes as svc
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _err(e: svc.ClassesError):
    raise HTTPException(status_code=e.status, detail={"code": e.code, "message": e.message})


def _school(ctx: UserContext, s: Session, school_id: uuid.UUID) -> School:
    if not ctx.has(Role.IT_ADMIN, Role.SUPER_ADMIN):
        raise HTTPException(status_code=403, detail="rôle IT admin requis")
    sc = s.get(School, school_id)
    org = s.get(Organization, sc.organization_id) if sc is not None else None
    if sc is None or sc.deleted_at is not None or org is None or org.deleted_at is not None or is_individual(org):
        raise HTTPException(status_code=404, detail="école introuvable")
    if not is_super(ctx) and org.id not in ctx.admin_org_ids:
        raise HTTPException(status_code=404, detail="école introuvable")
    return sc


def _class(ctx: UserContext, s: Session, classroom_id: uuid.UUID) -> Classroom:
    c = s.get(Classroom, classroom_id)
    if c is None or c.deleted_at is not None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    _school(ctx, s, c.school_id)
    return c


@router.get("/admin/class-schools")
def class_schools_ep(organization_id: Optional[uuid.UUID] = None, ctx: UserContext = Depends(get_context),
                     s: Session = Depends(get_db)):
    """Écoles dont l'appelant gère les classes (sélecteur de l'écran)."""
    if not ctx.has(Role.IT_ADMIN, Role.SUPER_ADMIN):
        raise HTTPException(status_code=403, detail="rôle IT admin requis")
    if is_super(ctx):
        if organization_id is None:
            raise HTTPException(status_code=400, detail="organization_id requis")
        org_ids = {organization_id}
    else:
        org_ids = set(ctx.admin_org_ids)
    rows = s.execute(select(School).join(Organization, Organization.id == School.organization_id)
                     .where(School.organization_id.in_(org_ids), School.deleted_at.is_(None),
                            Organization.deleted_at.is_(None)).order_by(School.name)).scalars().all()
    from src.models.subject import all_subjects, is_hidden
    schools = [{"id": str(sc.id), "name": sc.name} for sc in rows
               if not is_individual(s.get(Organization, sc.organization_id))]
    subjects = [{"code": c, "name_en": en, "name_ar": ar} for c, en, ar in all_subjects(s) if not is_hidden(s, c)]
    return {"schools": schools, "subjects": subjects}


@router.get("/admin/schools/{school_id}/classes")
def list_classes_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return svc.list_classes(s, _school(ctx, s, school_id))


class ClassIn(BaseModel):
    name: str
    grade: int
    subject: str = "MATH"


@router.post("/admin/schools/{school_id}/classes")
def create_class_ep(school_id: uuid.UUID, body: ClassIn, ctx: UserContext = Depends(get_context),
                    s: Session = Depends(get_db)):
    sc = _school(ctx, s, school_id)
    try:
        c = svc.create_class(s, sc, name=body.name, grade=body.grade, subject=body.subject, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return svc.class_payload(s, c)


class ImportIn(BaseModel):
    csv: str = Field(..., max_length=1_000_000)
    dry_run: bool = True


@router.post("/admin/schools/{school_id}/classes/import")
def import_ep(school_id: uuid.UUID, body: ImportIn, ctx: UserContext = Depends(get_context),
              s: Session = Depends(get_db)):
    sc = _school(ctx, s, school_id)
    try:
        rep = svc.import_csv(s, sc, body.csv, dry_run=body.dry_run, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    if body.dry_run or rep.errors:
        s.rollback()
    else:
        s.commit()
    return rep.payload()


class ClassPatch(BaseModel):
    name: Optional[str] = None
    grade: Optional[int] = None


@router.patch("/admin/classes/{classroom_id}")
def update_class_ep(classroom_id: uuid.UUID, body: ClassPatch, ctx: UserContext = Depends(get_context),
                    s: Session = Depends(get_db)):
    c = _class(ctx, s, classroom_id)
    try:
        svc.update_class(s, c, name=body.name, grade=body.grade, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return svc.class_payload(s, c)


@router.delete("/admin/classes/{classroom_id}")
def archive_class_ep(classroom_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    c = _class(ctx, s, classroom_id)
    try:
        svc.archive_class(s, c, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return {"ok": True}


class TeacherIn(BaseModel):
    email: str


@router.post("/admin/classes/{classroom_id}/teachers")
def add_teacher_ep(classroom_id: uuid.UUID, body: TeacherIn, ctx: UserContext = Depends(get_context),
                   s: Session = Depends(get_db)):
    c = _class(ctx, s, classroom_id)
    try:
        svc.add_teacher(s, c, email=body.email, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return svc.class_payload(s, c)


@router.delete("/admin/classes/{classroom_id}/teachers/{user_id}")
def remove_teacher_ep(classroom_id: uuid.UUID, user_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db)):
    c = _class(ctx, s, classroom_id)
    try:
        svc.remove_teacher(s, c, user_id=user_id, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return svc.class_payload(s, c)


class StudentRow(BaseModel):
    email: str
    first_name: str


class StudentsIn(BaseModel):
    students: List[StudentRow] = Field(..., max_length=500)


@router.post("/admin/classes/{classroom_id}/students")
def add_students_ep(classroom_id: uuid.UUID, body: StudentsIn, ctx: UserContext = Depends(get_context),
                    s: Session = Depends(get_db)):
    c = _class(ctx, s, classroom_id)
    try:
        svc.add_students(s, c, [r.model_dump() for r in body.students], actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return svc.class_payload(s, c)


@router.delete("/admin/classes/{classroom_id}/students/{student_id}")
def remove_student_ep(classroom_id: uuid.UUID, student_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db)):
    c = _class(ctx, s, classroom_id)
    try:
        svc.remove_student(s, c, student_id=student_id, actor=ctx.user_id)
    except svc.ClassesError as e:
        s.rollback(); _err(e)
    s.commit()
    return svc.class_payload(s, c)
