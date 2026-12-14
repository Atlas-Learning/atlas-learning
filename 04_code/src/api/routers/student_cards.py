"""Élèves à carte d'un enseignant individuel (phase K, K4) : écrans B2 à B4 et C1 à C4.

Côté enseignant (espace individuel seulement, 403 ailleurs) :
- `GET /me/students` : la liste, le plafond, l'état de chaque carte.
- `POST /me/students` : crée un compte et une carte par prénom.
- `GET /me/students/cards[?student_id=]` : les cartes en clair, pour imprimer ou réafficher.
- `POST /me/students/{id}/card` : nouvelle carte, l'ancienne cesse de marcher.
- `PATCH /me/students/{id}` : corrige le prénom. `DELETE` : retire l'élève (effacement).
- `GET /me/students/{id}/export` : tout ce qu'Atlas garde sur cet élève.

Côté élève :
- `POST /auth/card` (public) : QR (`token`) ou identifiant et code → session.
- `GET /me/checkins/open`, `POST /checkins/{id}/enter` : le check-in ouvert de sa classe, sans code.
"""
from __future__ import annotations

import os
import uuid
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import checkin_service
from src.api.deps import get_context, get_db
from src.audit import log_action
from src.db import active
from src.models.checkin import CheckIn
from src.models.measurement import Student
from src.models.org import Classroom, Role
from src.onboarding import student_cards as svc
from src.rbac import ratelimit
from src.rbac import sessions as auth_sessions
from src.rbac.authz import UserContext

router = APIRouter()


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def _fail(e: svc.CardError):
    raise HTTPException(status_code=e.status, detail={"reason": e.reason, "message": str(e), **e.data})


def _teacher(ctx: UserContext) -> None:
    if Role.TEACHER not in ctx.roles:
        raise HTTPException(status_code=403, detail={"reason": "not_individual"})


# --- enseignant ---------------------------------------------------------------------------

@router.get("/me/students")
def my_students(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        return svc.listing(s, ctx.user_id)
    except svc.CardError as e:
        _fail(e)


class AddIn(BaseModel):
    names: List[str]
    group_name: Optional[str] = None


@router.post("/me/students", status_code=201)
def add_students(body: AddIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        if body.group_name is not None:
            svc.rename_group(s, ctx.user_id, body.group_name)
        created = svc.add(s, ctx.user_id, body.names)
        s.commit()
        return {**svc.listing(s, ctx.user_id), "created": len(created)}
    except svc.CardError as e:
        s.rollback()
        _fail(e)


@router.get("/me/students/cards")
def my_cards(student_id: Optional[uuid.UUID] = None, ctx: UserContext = Depends(get_context),
             s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        out = svc.cards(s, ctx.user_id, _web_base(), student_id)
        s.commit()
        return out
    except svc.CardError as e:
        _fail(e)


@router.post("/me/students/{student_id}/card")
def new_card(student_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        svc.renew(s, ctx.user_id, student_id)
        s.commit()
        return svc.cards(s, ctx.user_id, _web_base(), student_id)["cards"][0]
    except svc.CardError as e:
        _fail(e)


class RenameIn(BaseModel):
    name: str


@router.patch("/me/students/{student_id}")
def rename_student(student_id: uuid.UUID, body: RenameIn, ctx: UserContext = Depends(get_context),
                   s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        st, card, _ = svc.owned(s, ctx.user_id, student_id)
        svc.rename(s, ctx.user_id, student_id, body.name)
        s.commit()
        return svc.row(st, card)
    except svc.CardError as e:
        s.rollback()
        _fail(e)


@router.delete("/me/students/{student_id}")
def remove_student(student_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        res = svc.remove(s, ctx.user_id, student_id)
        s.commit()
        return res
    except svc.CardError as e:
        _fail(e)


@router.get("/me/students/{student_id}/export")
def export_student(student_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _teacher(ctx)
    try:
        out = svc.export(s, ctx.user_id, student_id)
        s.commit()
        return out
    except svc.CardError as e:
        _fail(e)


# --- élève --------------------------------------------------------------------------------

class CardIn(BaseModel):
    token: Optional[str] = None
    login_id: Optional[str] = None
    code: Optional[str] = None


@router.post("/auth/card")
def card_sign_in(body: CardIn, request: Request, s: Session = Depends(get_db)):
    """C1 : la carte ouvre la session de SON élève. Une classe entière entre depuis la même
    adresse : la limite par appareil est large, celle par identifiant est serrée."""
    rules = [ratelimit.Rule("card:ip", ratelimit.client_ip(request), 300, 3600)]
    lid = svc.norm_id(body.login_id or "")
    if not body.token and lid:
        rules.append(ratelimit.Rule("card:id", lid, 8, 900))
    ratelimit.enforce(s, rules)
    try:
        st, card = svc.sign_in(s, token=body.token, login_id=body.login_id, code=body.code)
    except svc.CardError as e:
        _fail(e)
    cls = s.get(Classroom, st.classroom_id) if st.classroom_id else None
    log_action(s, action="auth.card_login", school_id=st.school_id, user_id=st.user_id,
               details={"via": "qr" if body.token else "code"})
    opened = auth_sessions.open_session(s, st.user_id, "card", max_age=svc.SESSION_S, idle=svc.IDLE_S)
    s.commit()
    resp = JSONResponse({"token": opened.token, "sid": str(opened.sid), "name": st.first_name,
                         "group": cls.name if cls is not None else None,
                         "grade": cls.grade if cls is not None else None})
    auth_sessions.set_cookie(resp, opened)
    return resp


def _card_student(ctx: UserContext, s: Session) -> Student:
    if Role.STUDENT not in ctx.roles or not svc.is_card_student(s, ctx.own_student_id):
        raise HTTPException(status_code=403, detail="réservé aux élèves à carte")
    st = s.execute(active(Student).where(Student.id == ctx.own_student_id)).scalar_one_or_none()
    if st is None:
        raise HTTPException(status_code=403, detail="réservé aux élèves à carte")
    return st


@router.get("/me/checkins/open")
def my_open_checkins(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Le check-in ouvert de la classe, sans code de séance. Rien d'autre que ce qu'il faut pour
    entrer : identifiant, matière, type."""
    st = _card_student(ctx, s)
    return {"checkins": [{"id": str(ci.id), "subject": ci.subject or "MATH", "kind": ci.kind.value}
                         for ci in checkin_service.open_for_student(s, st)]}


class EnterIn(BaseModel):
    locale: Literal["en", "ar"] = "en"


@router.post("/checkins/{checkin_id}/enter")
def enter_checkin(checkin_id: uuid.UUID, body: EnterIn, ctx: UserContext = Depends(get_context),
                  s: Session = Depends(get_db)):
    st = _card_student(ctx, s)
    ci = s.get(CheckIn, checkin_id)
    # même réponse pour un check-in inconnu, clos ou d'un autre espace : rien à révéler
    if ci is None or ci.school_id != st.school_id:
        raise HTTPException(status_code=404, detail="check-in introuvable ou clos")
    try:
        sess = checkin_service.join_open(s, ci, st, locale=body.locale)
    except checkin_service.JoinRefused:
        raise HTTPException(status_code=404, detail="check-in introuvable ou clos")
    return {"session_id": str(sess.id), "checkin_id": str(sess.checkin_id), "status": sess.status,
            "locale": sess.locale.value}
