"""F5 · Routes de l'import de programmes — réservées au super admin Atlas (Q22).

Les fichiers arrivent en base64 dans un corps JSON (pas de dépendance multipart) :
`{"subject", "filename", "content_b64"}`.
"""
from __future__ import annotations

import base64
import binascii
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import curriculum_import_service as svc
from src.api.deps import get_context, get_db
from src.imports import ai as ai_mod
from src.models.curriculum_import import CurriculumImport
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _super(ctx: UserContext) -> None:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")


def _get(s: Session, import_id: uuid.UUID) -> CurriculumImport:
    imp = s.get(CurriculumImport, import_id)
    if imp is None:
        raise HTTPException(status_code=404, detail="import introuvable")
    return imp


class UploadIn(BaseModel):
    subject: str
    filename: str
    content_b64: str


def _bytes(body: UploadIn) -> bytes:
    try:
        return base64.b64decode(body.content_b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="contenu base64 invalide")


@router.get("/super/imports/capabilities")
def import_caps_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    on = ai_mod.available(s)
    return {"ai_available": on, "ai_model": ai_mod.model_name(s) if on else None,
            "file_types": [".json", ".csv"], "document_types": list(ai_mod.DOCUMENT_TYPES)}


@router.get("/super/imports")
def imports_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return {"imports": svc.list_imports(s)}


@router.post("/super/imports")
def import_file_ep(body: UploadIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    try:
        imp = svc.create_from_file(s, subject=body.subject.strip().upper(), filename=body.filename,
                                   data=_bytes(body), actor=ctx.user_id)
    except svc.ImportError_ as e:
        s.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    s.commit()
    return svc.view(s, imp)


@router.post("/super/imports/ai")
def import_document_ep(body: UploadIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Document → brouillon proposé par l'IA. Synchrone : peut prendre quelques minutes."""
    _super(ctx)
    if not ai_mod.available(s):
        raise HTTPException(status_code=503, detail="IA non configurée sur ce serveur")
    try:
        imp = svc.create_from_document(s, subject=body.subject.strip().upper(), filename=body.filename,
                                       data=_bytes(body), actor=ctx.user_id)
    except svc.ImportError_ as e:
        s.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    except ai_mod.ImportAIError as e:
        s.rollback()
        raise HTTPException(status_code=422, detail=str(e))
    s.commit()
    return svc.view(s, imp)


@router.get("/super/imports/{import_id}")
def import_ep(import_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return svc.view(s, _get(s, import_id))


class PayloadIn(BaseModel):
    payload: dict


@router.put("/super/imports/{import_id}")
def import_edit_ep(import_id: uuid.UUID, body: PayloadIn, ctx: UserContext = Depends(get_context),
                   s: Session = Depends(get_db)):
    _super(ctx)
    imp = _get(s, import_id)
    try:
        svc.update_payload(s, imp, body.payload, actor=ctx.user_id)
    except svc.ImportError_ as e:
        s.rollback()
        raise HTTPException(status_code=409 if imp.status != "draft" else 400, detail=str(e))
    s.commit()
    return svc.view(s, imp)


@router.post("/super/imports/{import_id}/publish")
def import_publish_ep(import_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    imp = _get(s, import_id)
    try:
        svc.publish(s, imp, actor=ctx.user_id)
    except svc.ImportError_ as e:
        s.rollback()
        raise HTTPException(status_code=409, detail=str(e))
    s.commit()
    return svc.view(s, imp)


@router.post("/super/imports/{import_id}/discard")
def import_discard_ep(import_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    imp = _get(s, import_id)
    try:
        svc.discard(s, imp, actor=ctx.user_id)
    except svc.ImportError_ as e:
        s.rollback()
        raise HTTPException(status_code=409, detail=str(e))
    s.commit()
    return svc.view(s, imp)
