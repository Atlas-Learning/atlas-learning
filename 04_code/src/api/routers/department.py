"""C1 · Revue de département (refonte D1).

- `GET /schools/{id}/department-review?grade=&month=YYYY-MM` : coordinateur de ce niveau
  (`dept_lead`) ou super admin. Contient des effectifs PAR CLASSE (pas d'élève nommé, pas
  d'enseignant) : la direction n'y a pas accès (matrice : ped_admin ne lit ni plans ni preuves).
- `GET /schools/{id}/department-decisions?grade=` : lecture des décisions (enseignant du niveau,
  coordinateur, direction de l'école, super admin).
- `POST /schools/{id}/department-decisions` : le coordinateur consigne la décision du mois.
"""
from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import department_service as dept
from src.api.deps import get_context, get_db, get_live_school
from src.audit import log_action
from src.models.org import Classroom
from src.rbac.authz import (
    UserContext, can_read_department_decisions, can_review_department,
)

router = APIRouter()


def _teacher_grades(s: Session, ctx: UserContext, school_id: uuid.UUID) -> frozenset:
    if not ctx.classroom_ids:
        return frozenset()
    return frozenset(g for g in s.execute(select(Classroom.grade).where(
        Classroom.id.in_(list(ctx.classroom_ids)), Classroom.school_id == school_id,
        Classroom.deleted_at.is_(None))).scalars() if g is not None)


def _month(value: Optional[str]):
    try:
        return dept.parse_month(value)
    except dept.DepartmentError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/schools/{school_id}/department-review")
def department_review_ep(school_id: uuid.UUID, grade: int, month: Optional[str] = None, subject: Optional[str] = None,
                         ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    get_live_school(s, school_id)
    if not can_review_department(ctx, school_id, grade):
        raise HTTPException(status_code=403, detail="réservé au coordinateur de ce niveau")
    m = _month(month)
    log_action(s, action="department.view_review", school_id=school_id, user_id=ctx.user_id,
               resource_type="school", resource_id=school_id, details={"grade": grade, "month": str(m)})
    s.commit()
    return dept.department_review(s, school_id, grade, m, subject)


@router.get("/schools/{school_id}/department-decisions")
def department_decisions_ep(school_id: uuid.UUID, grade: Optional[int] = None, subject: Optional[str] = None,
                            ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    get_live_school(s, school_id)
    if not can_read_department_decisions(ctx, school_id, grade, _teacher_grades(s, ctx, school_id)):
        raise HTTPException(status_code=403, detail="accès refusé aux décisions de ce niveau")
    return {"school_id": str(school_id), "grade": grade,
            "decisions": [dept.decision_payload(s, d) for d in dept.decisions(s, school_id, grade, subject)]}


class DecisionIn(BaseModel):
    grade: int
    month: Optional[str] = None                  # YYYY-MM ; défaut : mois courant
    text: str
    root_cause_competency_id: Optional[uuid.UUID] = None
    subject: Optional[str] = None                # point 13 : matière de la décision (maths par défaut)


@router.post("/schools/{school_id}/department-decisions", status_code=201)
def department_decision_create_ep(school_id: uuid.UUID, body: DecisionIn,
                                  ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    get_live_school(s, school_id)
    if not can_review_department(ctx, school_id, body.grade):
        raise HTTPException(status_code=403, detail="réservé au coordinateur de ce niveau")
    try:
        d = dept.record_decision(s, school_id=school_id, grade=body.grade, month=_month(body.month),
                                 text=body.text, root_cause_competency_id=body.root_cause_competency_id,
                                 by=ctx.user_id, subject=(body.subject or "MATH").upper())
    except dept.DepartmentError as e:
        raise HTTPException(status_code=400, detail=str(e))
    log_action(s, action="department.decision", school_id=school_id, user_id=ctx.user_id,
               resource_type="department_decision", resource_id=d.id,
               details={"grade": d.grade, "month": str(d.month)})
    s.commit()
    return dept.decision_payload(s, d)
