"""Inscription libre d'un enseignant individuel (phase K, K2) : écrans A1 et B1.

- `GET /signup/config` (public) : inscription ouverte ou non, fournisseurs, version des textes, offre.
- `POST /dev/signup` (démo seulement) : crée un compte comme le ferait un fournisseur d'identité.
- `GET /signup/options?grade=` : matières proposées à ce niveau.
- `POST /me/setup` : pays, niveau, matières, langue → les classes du groupe.

L'inscription réelle passe par le retour d'un fournisseur d'identité (`/oauth/{p}/start?intent=signup`,
`src/api/app.py`), qui prouve l'e-mail ; le lien par e-mail arrive en K3.
"""
from __future__ import annotations

import os
from dataclasses import asdict
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.licensing.plans import ATLAS_ONE
from src.models.org import AppUser
from src.onboarding import individual as ind
from src.rbac import oidc
from src.rbac import sessions as auth_sessions
from src.rbac.authz import UserContext

router = APIRouter()
SIGNUP_PROVIDERS = ("google", "microsoft")


def _dev() -> bool:
    is_prod = os.environ.get("ATLAS_ENV", "dev").lower() in ("prod", "production")
    return (not is_prod) and os.environ.get("OIDC_DEV_LOGIN") == "1"


def _fail(e: ind.SignupError):
    raise HTTPException(status_code=e.status, detail={"reason": e.reason, "message": str(e)})


@router.get("/signup/config")
def signup_config_ep():
    return {"open": ind.signup_open(), "terms_version": ind.TERMS_VERSION, "plan": asdict(ATLAS_ONE),
            "providers": [p for p in oidc.enabled_providers() if p in SIGNUP_PROVIDERS],
            "email_link": True,                        # K3 : lien et code par e-mail
            "dev": _dev()}


class DevSignupIn(BaseModel):
    email: str
    first_name: Optional[str] = None
    lang: Optional[str] = None
    accepted_version: Optional[str] = None


@router.post("/dev/signup")
def dev_signup_ep(body: DevSignupIn, s: Session = Depends(get_db)):
    """Démo et parcours navigateur : tient lieu de fournisseur d'identité. Fermé en production."""
    if not _dev():
        raise HTTPException(status_code=404, detail="indisponible")
    try:
        user = ind.create_teacher(s, email=body.email, accepted_version=body.accepted_version,
                                  first_name=body.first_name, lang=body.lang, via="dev")
    except ind.SignupError as e:
        _fail(e)
    opened = auth_sessions.open_session(s, user.id, "dev")
    s.commit()
    resp = JSONResponse({"token": opened.token, "sid": str(opened.sid), "user_id": str(user.id)}, status_code=201)
    auth_sessions.set_cookie(resp, opened)
    return resp


@router.get("/signup/options")
def signup_options_ep(grade: int, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if ind.individual_school(s, ctx.user_id) is None:
        raise HTTPException(status_code=403, detail="réservé aux enseignants individuels")
    if not 0 <= grade <= 12:
        raise HTTPException(status_code=400, detail="niveau entre 0 et 12")
    return {"grade": grade, "subjects": ind.subject_options(s, grade)}


class SetupIn(BaseModel):
    country: Optional[str] = None
    grade: int
    subjects: List[str]
    name: str
    lang: Optional[str] = None


@router.post("/me/setup", status_code=201)
def me_setup_ep(body: SetupIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    user = s.get(AppUser, ctx.user_id)
    try:
        classes = ind.setup(s, user, country=body.country, grade=body.grade, subjects=body.subjects,
                            name=body.name, lang=body.lang)
    except ind.SignupError as e:
        _fail(e)
    s.commit()
    return {"classrooms": [{"id": str(c.id), "name": c.name, "grade": c.grade, "subject": c.subject} for c in classes]}


# --- K5 : première semaine (B5) et matières du groupe (B6) ---

def _cls(c) -> dict:
    return {"id": str(c.id), "name": c.name, "grade": c.grade, "subject": c.subject}


@router.get("/me/start")
def me_start_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        return ind.start_state(s, ctx.user_id)
    except ind.SignupError as e:
        _fail(e)


@router.post("/me/start/cards-handed")
def me_cards_handed_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        ind.mark_cards_handed(s, ctx.user_id)
        s.commit()
        return ind.start_state(s, ctx.user_id)
    except ind.SignupError as e:
        _fail(e)


@router.get("/me/subjects/options")
def me_subject_options_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        return {"subjects": ind.more_subjects(s, ctx.user_id)}
    except ind.SignupError as e:
        _fail(e)


class SubjectsIn(BaseModel):
    subjects: List[str]


@router.post("/me/subjects", status_code=201)
def me_add_subjects_ep(body: SubjectsIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        classes = ind.add_subjects(s, s.get(AppUser, ctx.user_id), body.subjects)
    except ind.SignupError as e:
        _fail(e)
    s.commit()
    return {"classrooms": [_cls(c) for c in classes]}
