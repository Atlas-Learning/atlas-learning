"""Pièces jointes des questions (phase I, étape 1 : figures).

- `POST /assets` : dépôt d'une image (PNG, JPEG, WebP) ou d'un SVG, en base64 dans du JSON (comme
  l'import de programmes). Enseignant ou coordinateur de l'école, ou staff Atlas (figure globale).
- `GET /assets/{id}` : l'image, pour les comptes de son organisation (élèves compris) ; une figure
  globale (banques Atlas) pour tout compte connecté. Jamais d'accès entre organisations.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import uuid
from typing import Optional, Set

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import school_items_service as svc
from src.api.deps import get_context, get_db, get_live_school
from src.audit import log_action
from src.items.figures import FigureError, sanitize_svg
from src.models.asset import ASSET_MAX_BYTES, ASSET_MIMES, Asset
from src.models.measurement import School
from src.rbac.authz import UserContext, can_review_items, is_super

router = APIRouter()


class AssetIn(BaseModel):
    school_id: Optional[uuid.UUID] = None       # absent : figure globale (staff Atlas)
    filename: Optional[str] = None
    mime: str
    data_base64: str


def user_org_ids(s: Session, ctx: UserContext) -> Set[uuid.UUID]:
    """Organisations de l'utilisateur, quel que soit son rôle (admin, enseignant, élève, parent)."""
    from src.models.measurement import Student
    from src.models.org import Classroom
    orgs: Set[uuid.UUID] = set(ctx.org_ids or ()) | set(ctx.admin_org_ids or ()) | set(ctx.group_org_ids or ())
    sids = set(ctx.school_ids or ()) | set(ctx.group_school_ids or ())
    cls = set(ctx.classroom_ids or ()) | set(ctx.dept_classroom_ids or ())
    if cls:
        sids |= set(s.execute(select(Classroom.school_id).where(Classroom.id.in_(list(cls)))).scalars())
    students = set(ctx.child_student_ids or ()) | ({ctx.own_student_id} if ctx.own_student_id else set())
    if students:
        sids |= set(s.execute(select(Student.school_id).where(Student.id.in_(list(students)))).scalars())
    if sids:
        orgs |= {o for o in s.execute(select(School.organization_id).where(School.id.in_(list(sids)))).scalars() if o}
    return orgs


def can_read_asset(s: Session, ctx: UserContext, a: Asset) -> bool:
    if a.organization_id is None or is_super(ctx) or can_review_items(ctx):
        return True
    return a.organization_id in user_org_ids(s, ctx)


@router.post("/assets", status_code=201)
def asset_upload_ep(body: AssetIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if body.mime not in ASSET_MIMES:
        raise HTTPException(status_code=400, detail=f"format refusé (acceptés : {', '.join(ASSET_MIMES)})")
    org_id = None
    if body.school_id is not None:
        sch = get_live_school(s, body.school_id)
        if not (svc.can_author(s, ctx, sch.id) or is_super(ctx)):
            raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
        org_id = sch.organization_id
    elif not (is_super(ctx) or can_review_items(ctx)):
        raise HTTPException(status_code=403, detail="figure globale réservée au staff Atlas")
    try:
        data = base64.b64decode(body.data_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="contenu illisible (base64 attendu)")
    if not data or len(data) > ASSET_MAX_BYTES:
        raise HTTPException(status_code=413, detail="image vide ou trop lourde (2 Mo au plus)")
    if body.mime == "image/svg+xml":
        try:
            data = sanitize_svg(data.decode("utf-8", errors="replace")).encode("utf-8")
        except FigureError as e:
            raise HTTPException(status_code=400, detail=str(e))
    digest = hashlib.sha256(data).hexdigest()
    same = s.execute(select(Asset).where(Asset.sha256 == digest, Asset.organization_id.is_(None) if org_id is None
                                         else Asset.organization_id == org_id)).scalars().first()
    if same is None:
        same = Asset(organization_id=org_id, school_id=body.school_id, uploaded_by=ctx.user_id, mime=body.mime,
                     sha256=digest, size=len(data), filename=(body.filename or "")[:200] or None, data=data)
        s.add(same)
        s.flush()
        log_action(s, action="asset.upload", school_id=body.school_id, user_id=ctx.user_id,
                   resource_type="asset", resource_id=same.id, details={"mime": body.mime, "size": len(data)})
        s.commit()
    return {"asset_id": str(same.id), "mime": same.mime, "size": same.size}


@router.get("/assets/{asset_id}")
def asset_get_ep(asset_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    a = s.get(Asset, asset_id)
    if a is None:
        raise HTTPException(status_code=404, detail="image introuvable")
    if not can_read_asset(s, ctx, a):
        raise HTTPException(status_code=403, detail="image d'une autre organisation")
    return Response(content=a.data, media_type=a.mime, headers={
        "Cache-Control": "private, max-age=3600",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "X-Content-Type-Options": "nosniff",
    })
