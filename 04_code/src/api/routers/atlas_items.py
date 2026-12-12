"""F6 · Routes des questions hors maths — staff Atlas (relecteur de contenu, super admin).

Pas de périmètre école : la banque est globale. Une école n'a aucun accès (403).
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import atlas_items_service as svc
from src.api.deps import get_context, get_db
from src.imports import ai as ai_mod
from src.rbac.authz import UserContext, can_review_items

router = APIRouter()


def _staff(ctx: UserContext) -> None:
    if not can_review_items(ctx):
        raise HTTPException(status_code=403, detail="réservé au staff pédagogique Atlas")


@router.get("/atlas/questions/subjects")
def q_subjects_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    return {"subjects": svc.subjects(s), "ai_available": ai_mod.available(s)}


@router.get("/atlas/questions")
def q_coverage_ep(subject: str, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    try:
        return svc.coverage(s, subject.strip().upper())
    except svc.QuestionError as e:
        raise HTTPException(status_code=400, detail=str(e))


class QuestionIn(BaseModel):
    competency_id: uuid.UUID
    answer_format: str
    stem_en: str
    stem_ar: Optional[str] = None
    options: List[str] = []
    options_ar: List[str] = []
    answer: str


@router.post("/atlas/questions")
def q_create_ep(body: QuestionIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    data = body.model_dump(exclude={"competency_id"})
    try:
        item = svc.create(s, competency_id=body.competency_id, data=data, actor=ctx.user_id)
    except svc.QuestionError as e:
        s.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    s.commit()
    return {"item_id": str(item.id), "status": item.status.value}


class ProposeIn(BaseModel):
    competency_id: uuid.UUID
    n: int = 3


@router.post("/atlas/questions/propose")
def q_propose_ep(body: ProposeIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    if not ai_mod.available(s):
        raise HTTPException(status_code=503, detail="IA non configurée sur ce serveur")
    try:
        items = svc.propose(s, competency_id=body.competency_id, n=body.n, actor=ctx.user_id)
    except svc.QuestionError as e:
        s.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    except ai_mod.ImportAIError as e:
        s.rollback()
        raise HTTPException(status_code=422, detail=str(e))
    s.commit()
    return {"item_ids": [str(i.id) for i in items], "n": len(items)}
