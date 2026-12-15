"""Phase I, I4 · séquences de l'enseignant.

- `POST /classrooms/{id}/sequences` : composer et assigner (enseignant de la classe, super admin).
- `GET  /classrooms/{id}/sequences` : évaluations de la classe et avancement (lecture : comme la classe).
- `GET  /sequences/{id}` : résultats par élève et par exercice.
- `POST /sequences/{id}/close`, `DELETE /sequences/{id}` : clore, annuler.
- `GET  /me/sequences`, `GET /sequences/{id}/next`, `POST /sequences/{id}/answers` : côté élève.
- `GET  /students/{id}/sequences` : dossier de l'élève (fiche), hors mesures Atlas.
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import sequence_service as svc
from src.api.deps import authorize_student, get_context, get_db
from src.db import active
from src.models.base import Role
from src.models.measurement import Student
from src.models.org import Classroom
from src.models.sequence import TeacherSequence
from src.rbac.authz import UserContext, can_access_classroom, can_run_checkin

router = APIRouter()


def _classroom(s: Session, cid: uuid.UUID) -> Classroom:
    c = s.get(Classroom, cid)
    if c is None or c.deleted_at is not None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    return c


def _seq(s: Session, sid: uuid.UUID) -> TeacherSequence:
    seq = s.get(TeacherSequence, sid)
    if seq is None:
        raise HTTPException(status_code=404, detail="évaluation introuvable")
    return seq


def _own_student(ctx: UserContext, s: Session) -> Student:
    if Role.STUDENT not in ctx.roles or ctx.own_student_id is None:
        raise HTTPException(status_code=403, detail="compte élève requis")
    st = s.execute(active(Student).where(Student.id == ctx.own_student_id)).scalar_one_or_none()
    if st is None:
        raise HTTPException(status_code=403, detail="compte élève requis")
    return st


def _teacher_of(ctx: UserContext, seq: TeacherSequence) -> None:
    if not can_run_checkin(ctx, seq.classroom_id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")


class SequenceIn(BaseModel):
    title: str
    item_ids: List[uuid.UUID]
    student_ids: Optional[List[uuid.UUID]] = None
    due_on: Optional[date] = None
    note: Optional[str] = None


@router.post("/classrooms/{classroom_id}/sequences")
def sequence_create_ep(classroom_id: uuid.UUID, body: SequenceIn, ctx: UserContext = Depends(get_context),
                       s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_run_checkin(ctx, cls.id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    try:
        seq = svc.create(s, ctx, cls, title=body.title, item_ids=body.item_ids, student_ids=body.student_ids,
                         due_on=body.due_on, note=body.note)
    except svc.SequenceError as e:
        raise HTTPException(status_code=400, detail=str(e))
    s.commit()
    return svc.summary(s, seq)


@router.get("/classrooms/{classroom_id}/sequence-bank")
def sequence_bank_ep(classroom_id: uuid.UUID, competency_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                     s: Session = Depends(get_db)):
    """Questions en mesure de la banque Atlas pour une compétence, à ajouter à une séquence."""
    cls = _classroom(s, classroom_id)
    if not can_run_checkin(ctx, cls.id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    return {"items": svc.bank_items(s, cls, competency_id)}


@router.get("/classrooms/{classroom_id}/sequences")
def sequence_list_ep(classroom_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_access_classroom(ctx, cls.id, cls.school_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette classe")
    rows = s.execute(select(TeacherSequence).where(TeacherSequence.classroom_id == cls.id,
                                                   TeacherSequence.cancelled_at.is_(None))
                     .order_by(TeacherSequence.created_at.desc())).scalars().all()
    return {"sequences": [svc.summary(s, x) for x in rows], "can_assign": can_run_checkin(ctx, cls.id)}


@router.get("/sequences/{sequence_id}")
def sequence_detail_ep(sequence_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    seq = _seq(s, sequence_id)
    cls = _classroom(s, seq.classroom_id)
    if not can_access_classroom(ctx, cls.id, cls.school_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette classe")
    return dict(svc.detail(s, seq), can_manage=can_run_checkin(ctx, cls.id))


@router.get("/sequences/{sequence_id}/assistant-summary")
def sequence_assistant_summary_ep(sequence_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """J5 : « Copier le bilan pour mon assistant ». Le même texte agrégé que l'outil du connecteur :
    totaux, aucun nom, aucun chiffre sous 5 répondants. Réservé à l'enseignant de la classe ; coupé si
    l'école a coupé le bilan pour les assistants."""
    from src.api import connector_results
    from src.models.measurement import School
    seq = _seq(s, sequence_id)
    _teacher_of(ctx, seq)
    school = s.get(School, seq.school_id)
    if school is None or not school.connector_results:
        raise HTTPException(status_code=403, detail={"reason": "school_off"})
    return {"text": connector_results.summary_text(s, seq)}


@router.post("/sequences/{sequence_id}/close")
def sequence_close_ep(sequence_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    seq = _seq(s, sequence_id)
    _teacher_of(ctx, seq)
    svc.close(s, seq, ctx.user_id)
    s.commit()
    return svc.summary(s, seq)


@router.delete("/sequences/{sequence_id}")
def sequence_cancel_ep(sequence_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    seq = _seq(s, sequence_id)
    _teacher_of(ctx, seq)
    svc.cancel(s, seq, ctx.user_id)
    s.commit()
    return {"ok": True}


@router.get("/me/sequences")
def my_sequences_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return {"sequences": svc.for_student(s, _own_student(ctx, s))}


def _student_error(e: svc.SequenceError):
    code = {"not_assigned": 403, "closed": 409, "already_answered": 409}.get(str(e), 400)
    raise HTTPException(status_code=code, detail=str(e))


@router.get("/sequences/{sequence_id}/next")
def sequence_next_ep(sequence_id: uuid.UUID, lang: str = "en", ctx: UserContext = Depends(get_context),
                     s: Session = Depends(get_db)):
    st = _own_student(ctx, s)
    try:
        return svc.next_question(s, _seq(s, sequence_id), st, lang)
    except svc.SequenceError as e:
        _student_error(e)


class AnswerIn(BaseModel):
    item_id: uuid.UUID
    answer: str
    lang: str = "en"


@router.post("/sequences/{sequence_id}/answers")
def sequence_answer_ep(sequence_id: uuid.UUID, body: AnswerIn, ctx: UserContext = Depends(get_context),
                       s: Session = Depends(get_db)):
    st = _own_student(ctx, s)
    seq = _seq(s, sequence_id)
    try:
        svc.answer(s, seq, st, item_id=body.item_id, given=body.answer)
    except svc.SequenceError as e:
        _student_error(e)
    s.commit()
    return svc.next_question(s, seq, st, body.lang)      # jamais la correction : « réponse enregistrée »


@router.get("/students/{student_id}/sequences")
def student_sequences_ep(student_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    st = authorize_student(ctx, s, student_id, staff_only=True)
    return {"sequences": svc.student_record(s, st), "counts_in_mastery": False}
