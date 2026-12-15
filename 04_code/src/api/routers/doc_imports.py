"""Routes de la chaîne de dépôt (phase I, I3) : un enseignant dépose un document, corrige le
brouillon d'exercices, puis publie dans son organisation. Service : `doc_import_service`."""
from __future__ import annotations

import base64
import binascii
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import doc_import_service as svc
from src.api import school_items_service as items_svc
from src.api.deps import get_context, get_db, get_live_school
from src.models.doc_import import DocImport
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _school_for_author(s: Session, ctx: UserContext, school_id: uuid.UUID):
    sch = get_live_school(s, school_id)
    if not items_svc.can_author(s, ctx, sch.id):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    return sch


def _get(s: Session, ctx: UserContext, import_id: uuid.UUID) -> DocImport:
    imp = s.get(DocImport, import_id)
    if imp is None or not svc.can_use(ctx, imp):
        raise HTTPException(status_code=404, detail="dépôt introuvable")
    return imp


def _fail(e: svc.DocImportServiceError):
    raise HTTPException(status_code=e.status, detail=str(e))


@router.get("/doc-imports/capabilities")
def doc_import_caps_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return svc.capabilities(s, _school_for_author(s, ctx, school_id))


class DocImportIn(BaseModel):
    school_id: uuid.UUID
    subject: str = "MATH"
    filename: str
    data_base64: str


@router.post("/doc-imports", status_code=201)
def doc_import_create_ep(body: DocImportIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    sch = _school_for_author(s, ctx, body.school_id)
    try:
        data = base64.b64decode(body.data_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="contenu illisible (base64 attendu)")
    try:
        imp = svc.create(s, ctx, sch, subject=(body.subject or "MATH").upper(), filename=body.filename, data=data)
    except svc.DocImportServiceError as e:
        _fail(e)
    s.commit()
    return svc.payload(imp)


# --- J5 : mode sans connecteur. Une consigne à copier dans son assistant, sa réponse à coller ici. ---

@router.get("/doc-imports/assistant-brief")
def doc_import_brief_ep(school_id: uuid.UUID, subject: str = "MATH", ctx: UserContext = Depends(get_context),
                        s: Session = Depends(get_db)):
    """La consigne : format attendu et compétences de la matière. Aucune donnée d'élève."""
    from src.api import connector_service as cs
    from src.models.org import Classroom
    sch = _school_for_author(s, ctx, school_id)
    subject = (subject or "MATH").upper()
    grades = sorted({g for g in s.execute(select(Classroom.grade).where(
        Classroom.id.in_(ctx.classroom_ids or [uuid.uuid4()]), Classroom.school_id == sch.id, Classroom.subject == subject)).scalars()
        if g is not None})
    return {"brief": cs.brief(s, subject, grades), "subject": subject}


class PasteIn(BaseModel):
    school_id: uuid.UUID
    subject: str = "MATH"
    title: str = ""
    text: str


@router.post("/doc-imports/paste", status_code=201)
def doc_import_paste_ep(body: PasteIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """La réponse de l'assistant, collée : même brouillon et mêmes contrôles qu'un fichier déposé.
    Aucun appel à un modèle."""
    from src.api import connector_service as cs
    sch = _school_for_author(s, ctx, body.school_id)
    if len(body.text) > 400_000:
        raise HTTPException(status_code=413, detail={"reason": "too_long"})
    try:
        imp = cs.paste_draft(s, ctx, sch, (body.subject or "MATH").upper(), body.title, body.text)
    except cs.ToolError as e:
        s.rollback()
        raise HTTPException(status_code=422, detail={"reason": str(e)})
    return svc.payload(imp)


@router.get("/doc-imports")
def doc_import_list_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    q = select(DocImport).order_by(DocImport.created_at.desc()).limit(50)
    if not is_super(ctx):
        q = q.where(DocImport.uploaded_by == ctx.user_id)
    return {"imports": [svc.payload(i, full=False) for i in s.execute(q).scalars()]}


@router.get("/doc-imports/{import_id}")
def doc_import_get_ep(import_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return svc.payload(_get(s, ctx, import_id))


@router.get("/doc-imports/{import_id}/source")
def doc_import_source_ep(import_id: uuid.UUID, page: int = 1, ctx: UserContext = Depends(get_context),
                         s: Session = Depends(get_db)):
    """La photo déposée, ou une page du PDF rendue en image, le temps du brouillon (recadrer une
    figure). Le document est effacé à la publication."""
    from src.imports import teacher_docs as td
    imp = _get(s, ctx, import_id)
    if imp.source is None or not (imp.mime.startswith("image/") or imp.mime == "application/pdf"):
        raise HTTPException(status_code=404, detail="document source indisponible")
    content, mime = imp.source, imp.mime
    if imp.mime == "application/pdf":
        try:
            content, mime = td.render_pdf_page(imp.source, page), "image/png"
        except td.DocImportError as e:
            raise HTTPException(status_code=422, detail=str(e))
    return Response(content=content, media_type=mime, headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox"})


class ExerciseChange(BaseModel):
    key: int
    include: Optional[bool] = None
    stem_en: Optional[str] = None
    stem_ar: Optional[str] = None
    options: Optional[List[str]] = None
    options_ar: Optional[List[str]] = None
    answer: Optional[str] = None
    answer_format: Optional[str] = None
    competency_code: Optional[str] = None
    figure_box: Optional[List[float]] = None
    figure_alt_en: Optional[str] = None
    figure_alt_ar: Optional[str] = None
    page: Optional[int] = None
    remove_figure: Optional[bool] = None


class DocImportPatch(BaseModel):
    exercises: List[ExerciseChange]


@router.patch("/doc-imports/{import_id}")
def doc_import_patch_ep(import_id: uuid.UUID, body: DocImportPatch, ctx: UserContext = Depends(get_context),
                        s: Session = Depends(get_db)):
    imp = _get(s, ctx, import_id)
    changes = []
    for ch in body.exercises:
        d = ch.model_dump(exclude_unset=True)
        if d.pop("remove_figure", False):
            d["figure_box"] = None
        changes.append(d)
    try:
        svc.update(s, ctx, imp, changes)
    except svc.DocImportServiceError as e:
        _fail(e)
    s.commit()
    return svc.payload(imp)


class PublishIn(BaseModel):
    share_scope: str = "organization"


@router.post("/doc-imports/{import_id}/publish")
def doc_import_publish_ep(import_id: uuid.UUID, body: PublishIn, ctx: UserContext = Depends(get_context),
                          s: Session = Depends(get_db)):
    imp = _get(s, ctx, import_id)
    if not items_svc.can_author(s, ctx, imp.school_id):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    try:
        res = svc.publish(s, ctx, imp, share_scope=body.share_scope)
    except svc.DocImportServiceError as e:
        _fail(e)
    s.commit()
    return dict(res, **{"import": svc.payload(imp, full=False)})


@router.delete("/doc-imports/{import_id}", status_code=204)
def doc_import_discard_ep(import_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    imp = _get(s, ctx, import_id)
    try:
        svc.discard(s, ctx, imp)
    except svc.DocImportServiceError as e:
        _fail(e)
    s.commit()
