"""Lien magique et code de l'enseignant individuel (phase K, K3) : écrans A2 et A3.

- `POST /auth/email/start`   : envoie l'e-mail (lien + code). Réponse constante qu'un compte existe ou non.
- `GET  /auth/email/peek`    : à qui le lien ouvre-t-il la porte (lecture seule, rien n'est consommé).
- `POST /auth/email/confirm` : prouve l'adresse par le lien ou le code → session, ou billet d'inscription.
- `POST /auth/email/finish`  : finit l'inscription avec le billet (conditions acceptées).

Ni le lien ni le code n'apparaissent dans une réponse ou un journal : ils ne partent que par e-mail.
"""
from __future__ import annotations

import os
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_db, get_email_sender
from src.audit import log_action
from src.notify.templates import teacher_link_email
from src.rbac import email_link as svc
from src.rbac import ratelimit
from src.rbac import sessions as auth_sessions

router = APIRouter()


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def _fail(e: svc.LinkError):
    detail = {"reason": e.reason}
    if e.reason == "school":
        detail["name"] = str(e)
    raise HTTPException(status_code=e.status, detail=detail)


def _session(s: Session, user, *, created: bool, status: int = 200) -> JSONResponse:
    log_action(s, action="auth.email_login", user_id=user.id, details={"signup": created})
    opened = auth_sessions.open_session(s, user.id, "magic_link")
    s.commit()
    resp = JSONResponse({"token": opened.token, "sid": str(opened.sid), "created": created}, status_code=status)
    auth_sessions.set_cookie(resp, opened)
    return resp


class StartIn(BaseModel):
    email: str
    intent: str = "login"
    accepted_version: Optional[str] = None
    lang: Optional[str] = None


@router.post("/auth/email/start")
def email_start_ep(body: StartIn, request: Request, s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    # Avant tout envoi : 5 e-mails par heure et par adresse, 60 par heure et par adresse IP.
    ratelimit.enforce(s, [ratelimit.Rule("link:mail", ratelimit.digest(body.email), 5, 3600),
                          ratelimit.Rule("link:ip", ratelimit.client_ip(request), 60, 3600)])
    try:
        sent = svc.start(s, email=body.email, intent=body.intent, accepted_version=body.accepted_version, lang=body.lang)
    except svc.LinkError as e:
        _fail(e)
    link = f"{_web_base()}/link/open#c={sent.challenge_id}&t={sent.token}"
    subject, html, text = teacher_link_email(link, sent.code)
    sender.send(to=svc.clean_email(body.email), subject=subject, html=html, text=text)
    s.commit()
    return {"challenge_id": str(sent.challenge_id), "ttl_s": svc.TTL_S}


@router.get("/auth/email/peek")
def email_peek_ep(c: uuid.UUID, t: str, s: Session = Depends(get_db)):
    try:
        return {"email": svc.peek(s, c, t)}
    except svc.LinkError as e:
        _fail(e)


class ConfirmIn(BaseModel):
    challenge_id: uuid.UUID
    token: Optional[str] = None
    code: Optional[str] = None


@router.post("/auth/email/confirm")
def email_confirm_ep(body: ConfirmIn, request: Request, s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("confirm:ip", ratelimit.client_ip(request), 60, 600)])
    if (body.token is None) == (body.code is None):
        raise HTTPException(status_code=400, detail={"reason": "invalid"})
    try:
        out = svc.prove(s, body.challenge_id, token=body.token, code=body.code)
    except svc.LinkError as e:
        _fail(e)
    if out.user is not None:
        return _session(s, out.user, created=out.created)
    return {"needs_signup": True, "ticket": out.ticket, "email": out.email}


class FinishIn(BaseModel):
    ticket: str
    accepted_version: Optional[str] = None
    lang: Optional[str] = None


@router.post("/auth/email/finish", status_code=201)
def email_finish_ep(body: FinishIn, request: Request, s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("confirm:ip", ratelimit.client_ip(request), 60, 600)])
    try:
        user = svc.finish(s, ticket=body.ticket, accepted_version=body.accepted_version, lang=body.lang)
    except svc.LinkError as e:
        _fail(e)
    return _session(s, user, created=True, status=201)
