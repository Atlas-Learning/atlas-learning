"""Déconnexion globale (phase M, M7 — `docs/refonte/25-sso-ecoles.md`).

- `POST /oauth/{provider}/backchannel-logout` : le fournisseur (courtier Keycloak des écoles, ou le
  fournisseur OIDC du déploiement) annonce qu'une session est close — par l'utilisateur chez son
  école, par l'IT, ou par la déconnexion SAML (SLO) que Keycloak relaie. Atlas ferme la session
  correspondante et refuse aussitôt les jetons d'accès déjà émis pour ce compte (les autres
  appareils renouvellent le leur, sans perdre leur session).
- Dans l'autre sens, `close_idp_sessions` ferme la session du courtier quand l'utilisateur se
  déconnecte d'Atlas (appelé par `/auth/logout` et `/auth/logout-all`).
"""
from __future__ import annotations

import logging
from datetime import timedelta
from typing import Iterable
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.api.deps import get_db
from src.audit import log_action
from src.models.base import utcnow
from src.models.identity import AuthSession, UserIdentity
from src.models.org import AppUser
from src.models.token import ConsumedToken
from src.rbac import oidc

router = APIRouter()
log = logging.getLogger(__name__)

# fournisseurs qui peuvent annoncer une déconnexion (Google et Microsoft ne le font pas en back-channel)
BACKCHANNEL_PROVIDERS = ("schools", "generic")
_NO_STORE = {"Cache-Control": "no-store"}


def _answer(status: int, error: str = "") -> JSONResponse:
    return JSONResponse({"error": error} if error else {}, status_code=status, headers=_NO_STORE)


@router.post("/oauth/{provider_key}/backchannel-logout")
async def backchannel_logout_ep(provider_key: str, request: Request, s: Session = Depends(get_db)):
    p = oidc.get_provider(provider_key) if provider_key in BACKCHANNEL_PROVIDERS else None
    if p is None:
        return _answer(404, "unknown_provider")
    form = parse_qs((await request.body()).decode("utf-8", "replace"))
    token = (form.get("logout_token") or [""])[0]
    if not token:
        return _answer(400, "invalid_request")
    try:
        claims = oidc.validate_logout_token(p, token)
    except oidc.IdTokenError as e:
        log_action(s, action="auth.idp_logout_refused", details={"provider": provider_key, "why": str(e)[:200]})
        s.commit()
        return _answer(400, "invalid_request")
    # anti-rejeu : un `jti` ne sert qu'une fois (même table que les liens magiques)
    try:
        with s.begin_nested():
            s.add(ConsumedToken(jti=f"bcl:{claims['jti']}"[:255], purpose="backchannel_logout",
                                expires_at=utcnow() + timedelta(seconds=900)))
    except IntegrityError:
        return _answer(400, "invalid_request")
    issuer, sub, sid = claims.get("iss"), claims.get("sub"), claims.get("sid")
    method = f"oidc:{provider_key}"
    q = select(AuthSession).where(AuthSession.method == method, AuthSession.revoked_at.is_(None))
    if sid:
        q = q.where(AuthSession.idp_sid == str(sid))
    else:
        ident = s.execute(select(UserIdentity).where(UserIdentity.issuer == issuer,
                                                     UserIdentity.subject == str(sub))).scalar_one_or_none()
        if ident is None:
            s.commit()
            return _answer(200)
        q = q.where(AuthSession.user_id == ident.user_id)
    sessions = list(s.execute(q).scalars())
    now = utcnow()
    for sess in sessions:
        sess.revoked_at, sess.revoked_reason = now, "idp_logout"
    for uid in {x.user_id for x in sessions}:
        s.execute(update(AppUser).where(AppUser.id == uid).values(tokens_not_before=now))
        log_action(s, action="auth.idp_logout", user_id=uid,
                   details={"provider": provider_key, "sessions": sum(1 for x in sessions if x.user_id == uid)})
    s.commit()
    return _answer(200)


def close_idp_sessions(sessions: Iterable[AuthSession]) -> int:
    """Atlas → courtier : ferme dans Keycloak les sessions qui ont ouvert ces sessions Atlas.
    Au mieux : une panne du courtier n'empêche jamais la déconnexion d'Atlas."""
    sids = [x.idp_sid for x in sessions if x.idp_sid and x.method == "oidc:schools"]
    if not sids:
        return 0
    from src.rbac.keycloak_admin import KeycloakAdmin, KeycloakError
    kc = KeycloakAdmin.from_env()
    if kc is None:
        return 0
    done = 0
    try:
        for sid in sids:
            try:
                kc.delete_session(sid)
                done += 1
            except KeycloakError as e:
                log.warning("fermeture de la session du courtier refusée : %s", str(e)[:200])
    finally:
        kc.close()
    return done
