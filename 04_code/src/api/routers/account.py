"""Compte d'un enseignant individuel (phase K, K8) : écrans E1 et E3.

- `GET /me/account`, `PATCH /me/account` (langue).
- `GET /me/export` : tout ce qu'Atlas garde pour ce compte et son groupe.
- `POST /me/students/clear` : nouvelle année, les élèves sont effacés, les exercices gardés.
- `POST /me/account/delete` : efface le compte et son espace ; les reçus restent.
- `POST /me/school-interest` : « Atlas pour mon école ». `POST /me/invite` : inviter un collègue.

Tout est réservé à l'espace individuel de l'appelant : aucun identifiant n'est accepté.
"""
from __future__ import annotations

import html
import os
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db, get_email_sender
from src.models.org import AppUser
from src.notify.templates import colleague_invite_email
from src.onboarding import account as svc
from src.rbac import ratelimit
from src.rbac import sessions as auth_sessions
from src.rbac.authz import UserContext

router = APIRouter()


def _fail(e: svc.AccountError):
    raise HTTPException(status_code=e.status, detail={"reason": e.reason})


def _user(ctx: UserContext, s: Session) -> AppUser:
    return s.get(AppUser, ctx.user_id)


@router.get("/me/account")
def my_account(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        return svc.overview(s, _user(ctx, s))
    except svc.AccountError as e:
        _fail(e)


class AccountPatch(BaseModel):
    lang: str


@router.patch("/me/account")
def patch_account(body: AccountPatch, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    user = _user(ctx, s)
    try:
        svc._space(s, user.id)
        svc.set_lang(s, user, body.lang)
    except svc.AccountError as e:
        _fail(e)
    s.commit()
    return svc.overview(s, user)


@router.get("/me/export")
def my_export(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("export:user", str(ctx.user_id), 10, 3600)])
    try:
        out = svc.export(s, _user(ctx, s))
    except svc.AccountError as e:
        _fail(e)
    s.commit()
    return out


class ConfirmIn(BaseModel):
    confirm: str = ""


@router.post("/me/students/clear")
def clear_students(body: ConfirmIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        n = svc.clear_students(s, _user(ctx, s), body.confirm)
    except svc.AccountError as e:
        s.rollback()
        _fail(e)
    s.commit()
    return {"removed": n}


@router.post("/me/account/delete")
def delete_account(body: ConfirmIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    user = _user(ctx, s)
    try:
        out = svc.delete(s, user, body.confirm)
    except svc.AccountError as e:
        s.rollback()
        _fail(e)
    s.commit()
    resp = JSONResponse({"deleted": True, "students": out["students"], "receipts_kept": out["receipts_kept"]})
    return resp


class SchoolIn(BaseModel):
    school_name: str
    role: str = "teacher"
    email: str
    note: Optional[str] = None


@router.post("/me/school-interest", status_code=201)
def school_interest(body: SchoolIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("school:user", str(ctx.user_id), 5, 86400)])
    try:
        svc.school_interest(s, _user(ctx, s), school_name=body.school_name, role=body.role, email=body.email,
                            note=body.note or "")
    except svc.AccountError as e:
        _fail(e)
    s.commit()
    return {"sent": True}


class InviteIn(BaseModel):
    email: str


@router.post("/me/invite", status_code=201)
def invite_colleague(body: InviteIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db),
                     sender=Depends(get_email_sender)):
    # peu d'invitations : ce n'est pas un outil d'envoi en masse
    ratelimit.enforce(s, [ratelimit.Rule("invite:user", str(ctx.user_id), 5, 86400)])
    user = _user(ctx, s)
    try:
        to = svc.invite(s, user, body.email)
    except svc.AccountError as e:
        _fail(e)
    s.commit()
    base = os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")
    subject, body_html, text = colleague_invite_email(f"{base}/signup", html.escape(user.first_name or ""))
    sender.send(to=to, subject=subject, html=body_html, text=text)
    return {"sent": True}


# --- K11 : « votre école a rejoint Atlas » ---

@router.get("/me/school-offer")
def school_offer(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    from src.onboarding import school_link
    return school_link.offer(s, _user(ctx, s))


@router.post("/me/school-offer/later")
def school_offer_later(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    from src.onboarding import school_link
    try:
        school_link.later(s, _user(ctx, s))
    except school_link.LinkError as e:
        _fail(e)
    s.commit()
    return {"seen": True}


class LinkIn(BaseModel):
    school_id: str
    confirm: bool = False


@router.post("/me/school-link")
def school_link_ep(body: LinkIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Rattache la classe à l'école. `confirm` doit être vrai : le geste ne se défait pas."""
    import uuid as _uuid
    from src.onboarding import school_link
    if body.confirm is not True:
        raise HTTPException(status_code=400, detail={"reason": "confirm"})
    try:
        out = school_link.link(s, _user(ctx, s), _uuid.UUID(body.school_id))
    except ValueError:
        raise HTTPException(status_code=404, detail={"reason": "school"})
    except school_link.LinkError as e:
        s.rollback()
        _fail(e)
    s.commit()
    return out
