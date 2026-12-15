"""Sessions : renouvellement et déconnexion (phase K, K1).

- `POST /auth/refresh {sid}` : échange le jeton de renouvellement (cookie HttpOnly de la session)
  contre un nouveau jeton d'accès ; le jeton de renouvellement tourne.
- `POST /auth/logout {sid}` : révoque la session et efface son cookie.
- `POST /auth/logout-all` : révoque toutes les sessions du compte connecté.

Le jeton de renouvellement n'apparaît jamais dans un corps de réponse ni dans un journal.
"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.audit import log_action
from src.models.identity import AuthSession
from src.rbac import ratelimit
from src.rbac import sessions as auth_sessions
from src.rbac.authz import UserContext

router = APIRouter()


class SessionIn(BaseModel):
    sid: uuid.UUID


@router.post("/auth/refresh")
def auth_refresh_ep(body: SessionIn, request: Request, s: Session = Depends(get_db)):
    # Par session, pas par adresse IP : toute une école sort par la même adresse.
    ratelimit.enforce(s, [ratelimit.Rule("refresh:sid", body.sid.hex, 30, 60)])
    token = request.cookies.get(auth_sessions.cookie_name(body.sid), "")
    try:
        opened = auth_sessions.refresh_session(s, body.sid, token)
    except auth_sessions.SessionError as e:
        if e.reason == "retry":                         # renouvellement simultané d'un autre onglet
            return JSONResponse({"detail": "retry"}, status_code=409)
        resp = JSONResponse({"detail": e.reason}, status_code=401)
        auth_sessions.clear_cookie(resp, body.sid)
        return resp
    s.commit()
    resp = JSONResponse({"token": opened.token, "sid": str(opened.sid)})
    auth_sessions.set_cookie(resp, opened)
    return resp


@router.post("/auth/logout")
def auth_logout_ep(body: SessionIn, request: Request, s: Session = Depends(get_db)):
    """Sans effet si la session est inconnue ou si le cookie n'est pas le sien : rien à apprendre."""
    token = request.cookies.get(auth_sessions.cookie_name(body.sid), "")
    user_id = auth_sessions.owner(s, body.sid, token)
    if user_id is not None and auth_sessions.revoke(s, body.sid):
        # Phase M (M7) : la session du courtier des écoles qui l'avait ouverte se ferme aussi
        from src.api.routers.sso_logout import close_idp_sessions
        idp = close_idp_sessions([s.get(AuthSession, body.sid)])
        log_action(s, action="auth.logout", user_id=user_id, details={"idp_sessions": idp} if idp else None)
        s.commit()
    resp = JSONResponse({"ok": True})
    auth_sessions.clear_cookie(resp, body.sid)
    return resp


@router.post("/auth/logout-all")
def auth_logout_all_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if ctx.user_id is None:
        raise HTTPException(status_code=401, detail="jeton invalide")
    from src.api.routers.sso_logout import close_idp_sessions
    live = list(s.execute(select(AuthSession).where(AuthSession.user_id == ctx.user_id,
                                                    AuthSession.revoked_at.is_(None))).scalars())
    n = auth_sessions.revoke_all(s, ctx.user_id)
    idp = close_idp_sessions(live)       # M7 : sessions du courtier fermées aussi
    log_action(s, action="auth.logout_all", user_id=ctx.user_id, details={"sessions": n, "idp_sessions": idp})
    s.commit()
    return {"ok": True, "sessions": n}
