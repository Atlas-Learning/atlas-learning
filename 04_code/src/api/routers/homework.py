"""F3 · Devoirs maison.

- `POST /classrooms/{id}/homework` : assigner (enseignant de la classe ou super admin).
- `GET  /classrooms/{id}/homework` : devoirs de la classe et leur avancement (lecture : comme la classe).
- `GET  /homework/{id}` : détail par élève (fait / en cours / pas commencé, bonnes réponses).
- `DELETE /homework/{id}` : annuler (enseignant de la classe ou super admin).
- `GET  /me/homework` : « mes devoirs » de l'élève connecté.
- `POST /homework/{id}/start` : l'élève ouvre (ou reprend) sa session, sans code.
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import homework_service as svc
from src.api.deps import get_context, get_db
from src.db import active
from src.models.base import Role
from src.models.homework import Homework
from src.models.measurement import Student
from src.models.org import Classroom
from src.rbac.authz import UserContext, can_access_classroom, can_run_checkin

router = APIRouter()


def _classroom(s: Session, cid: uuid.UUID) -> Classroom:
    c = s.get(Classroom, cid)
    if c is None or c.deleted_at is not None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    return c


def _homework(s: Session, hid: uuid.UUID) -> Homework:
    hw = s.get(Homework, hid)
    if hw is None:
        raise HTTPException(status_code=404, detail="devoir introuvable")
    return hw


def _own_student(ctx: UserContext, s: Session) -> Student:
    if Role.STUDENT not in ctx.roles or ctx.own_student_id is None:
        raise HTTPException(status_code=403, detail="compte élève requis")
    st = s.execute(active(Student).where(Student.id == ctx.own_student_id)).scalar_one_or_none()
    if st is None:
        raise HTTPException(status_code=403, detail="compte élève requis")
    return st


class HomeworkIn(BaseModel):
    competency_ids: List[uuid.UUID]
    n_questions: int = 8
    due_on: date
    student_ids: Optional[List[uuid.UUID]] = None
    note: Optional[str] = None


@router.post("/classrooms/{classroom_id}/homework")
def homework_create_ep(classroom_id: uuid.UUID, body: HomeworkIn, ctx: UserContext = Depends(get_context),
                       s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_run_checkin(ctx, cls.id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    from src.items.quarantine import subject_is_measurable
    if not subject_is_measurable(s, cls.subject or "MATH"):
        raise HTTPException(status_code=409, detail="aucune question Atlas en mesure dans cette matière")
    try:
        hw = svc.create(s, cls, competency_ids=body.competency_ids, n_questions=body.n_questions, due_on=body.due_on,
                        student_ids=body.student_ids, note=body.note, actor=ctx.user_id)
    except svc.HomeworkError as e:
        raise HTTPException(status_code=400, detail=str(e))
    s.commit()
    return svc.summary(s, hw)


@router.get("/classrooms/{classroom_id}/homework")
def homework_list_ep(classroom_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_access_classroom(ctx, cls.id, cls.school_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette classe")
    rows = s.execute(select(Homework).where(Homework.classroom_id == cls.id, Homework.cancelled_at.is_(None))
                     .order_by(Homework.due_on.desc(), Homework.created_at.desc())).scalars().all()
    from src.items.quarantine import subject_is_measurable
    return {"homework": [svc.summary(s, hw) for hw in rows],
            "can_assign": can_run_checkin(ctx, cls.id) and subject_is_measurable(s, cls.subject or "MATH")}


@router.get("/homework/{homework_id}")
def homework_detail_ep(homework_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    hw = _homework(s, homework_id)
    cls = _classroom(s, hw.classroom_id)
    if not can_access_classroom(ctx, cls.id, cls.school_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette classe")
    return svc.detail(s, hw)


@router.delete("/homework/{homework_id}")
def homework_cancel_ep(homework_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    hw = _homework(s, homework_id)
    if not can_run_checkin(ctx, hw.classroom_id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    svc.cancel(s, hw, ctx.user_id)
    s.commit()
    return {"ok": True}


class HomeworkPatch(BaseModel):
    due_on: Optional[date] = None
    note: Optional[str] = None


@router.patch("/homework/{homework_id}")
def homework_update_ep(homework_id: uuid.UUID, body: HomeworkPatch, ctx: UserContext = Depends(get_context),
                       s: Session = Depends(get_db)):
    hw = _homework(s, homework_id)
    if not can_run_checkin(ctx, hw.classroom_id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    try:
        svc.update(s, hw, due_on=body.due_on, note=body.note, actor=ctx.user_id)
    except svc.HomeworkError as e:
        raise HTTPException(status_code=400, detail=str(e))
    s.commit()
    return svc.detail(s, hw)


@router.post("/homework/{homework_id}/remind")
def homework_remind_ep(homework_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    hw = _homework(s, homework_id)
    if not can_run_checkin(ctx, hw.classroom_id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    try:
        n = svc.remind(s, hw, ctx.user_id)
    except svc.HomeworkError as e:
        raise HTTPException(status_code=400, detail=str(e))
    s.commit()
    return {"reminded": n, "reminded_at": hw.reminded_at.isoformat()}


@router.get("/me/homework")
def my_homework_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return {"homework": svc.for_student(s, _own_student(ctx, s))}


class StartIn(BaseModel):
    locale: str = "en"


@router.post("/homework/{homework_id}/start")
def homework_start_ep(homework_id: uuid.UUID, body: StartIn, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db)):
    st = _own_student(ctx, s)
    hw = _homework(s, homework_id)
    try:
        sess = svc.start(s, hw, st, body.locale)
    except svc.HomeworkError as e:
        if str(e) == "not_assigned":
            raise HTTPException(status_code=403, detail="ce devoir ne vous est pas assigné")
        raise HTTPException(status_code=409, detail=str(e))
    return {"session_id": str(sess.id), "status": sess.status}
