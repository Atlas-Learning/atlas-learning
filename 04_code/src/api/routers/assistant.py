"""Routes de l'assistant d'exercices (phase I, I6). Conversation écrite ; la demande peut être
tapée, dictée (transcription dans le navigateur) ou écrite à la main (image envoyée à l'IA).
Le brouillon se relit et se publie sur l'écran des dépôts (`/doc-imports/{id}`)."""
from __future__ import annotations

import base64
import binascii
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import assistant_service as svc
from src.api import school_items_service as items_svc
from src.api.deps import get_context, get_db, get_live_school
from src.models.assistant import AssistantThread
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _b64(data: Optional[str], what: str) -> Optional[bytes]:
    if not data:
        return None
    try:
        return base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail=f"{what} illisible (base64 attendu)")


def _thread(s: Session, ctx: UserContext, tid: uuid.UUID) -> AssistantThread:
    th = s.get(AssistantThread, tid)
    if th is None or not svc.can_use(ctx, th):
        raise HTTPException(status_code=404, detail="conversation introuvable")
    return th


class ThreadIn(BaseModel):
    school_id: uuid.UUID
    subject: str = "MATH"
    classroom_id: Optional[uuid.UUID] = None


@router.post("/assistant/threads", status_code=201)
def assistant_start_ep(body: ThreadIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    sch = get_live_school(s, body.school_id)
    if not items_svc.can_author(s, ctx, sch.id):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    try:
        th = svc.start(s, ctx, sch, subject=(body.subject or "MATH").upper(), classroom_id=body.classroom_id)
    except svc.AssistantError as e:
        raise HTTPException(status_code=e.status, detail=str(e))
    s.commit()
    return svc.payload(s, th)


@router.get("/assistant/threads")
def assistant_list_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    q = select(AssistantThread).order_by(AssistantThread.updated_at.desc()).limit(30)
    if not is_super(ctx):
        q = q.where(AssistantThread.user_id == ctx.user_id)
    rows = s.execute(q).scalars()
    return {"threads": [{"id": str(t.id), "subject": t.subject, "n_turns": t.n_turns,
                         "updated_at": t.updated_at.isoformat() if t.updated_at else None,
                         "first": next((m["text"] for m in (t.messages or []) if m.get("role") == "teacher"), "")[:120]}
                        for t in rows]}


@router.get("/assistant/threads/{thread_id}")
def assistant_get_ep(thread_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return svc.payload(s, _thread(s, ctx, thread_id))


class MessageIn(BaseModel):
    text: str = ""
    via: str = "typed"
    attachment_name: Optional[str] = None
    attachment_base64: Optional[str] = None
    handwriting_png_base64: Optional[str] = None


@router.post("/assistant/threads/{thread_id}/messages")
def assistant_post_ep(thread_id: uuid.UUID, body: MessageIn, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db)):
    th = _thread(s, ctx, thread_id)
    if not items_svc.can_author(s, ctx, th.school_id):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    att = _b64(body.attachment_base64, "document")
    hand = _b64(body.handwriting_png_base64, "écriture manuscrite")
    if hand is not None and len(hand) > 3 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="écriture manuscrite trop lourde")
    try:
        out = svc.post(s, ctx, th, text=body.text, via=body.via,
                       attachment=(body.attachment_name or "document", att) if att is not None else None,
                       handwriting_png=hand)
    except svc.AssistantError as e:
        raise HTTPException(status_code=e.status, detail=str(e))
    s.commit()
    return out
