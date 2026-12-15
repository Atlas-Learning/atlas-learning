"""Connecteur d'assistants (phase J, J1) : autorisation OAuth, réglages, connexions.

Public (appelé par l'assistant, sans session Atlas) :
- `GET /.well-known/oauth-protected-resource[/…]` : où s'autoriser pour le serveur MCP (RFC 9728) ;
- `GET /.well-known/oauth-authorization-server[/…]` : métadonnées du serveur d'autorisation (RFC 8414) ;
- `POST /oauth/register` : enregistrement dynamique d'un client (RFC 7591) ;
- `GET /oauth/authorize` : valide la demande puis envoie l'enseignant sur l'écran d'accord d'Atlas ;
- `POST /oauth/token` : échange du code, renouvellement ; `POST /oauth/revoke` : le client rend un jeton.

Enseignant (session Atlas) : `GET|PUT /me/connector`, `DELETE /me/connector/connections/{id}`,
`GET|POST /me/connector/requests/{référence}` (l'écran d'accord).

Admin IT et direction de l'école : `GET|PUT /schools/{id}/connector`,
`DELETE /schools/{id}/connector/connections/{id}`.

Connecteur (jeton du connecteur, et lui seul) : `GET /connector/whoami`. Les outils arrivent en J2.
"""
from __future__ import annotations

import uuid
from typing import List, Optional
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import connector_assign as assign
from src.api.deps import get_connector, get_context, get_db, get_email_sender, get_live_school
from src.models.measurement import School
from src.models.connector import ConnectorGrant
from src.models.org import AppUser
from src.rbac import connector as cx
from src.rbac import ratelimit
from src.rbac.authz import UserContext, can_manage_school_settings

router = APIRouter()
_NO_STORE = {"Cache-Control": "no-store", "Pragma": "no-cache"}


def _oauth_error(e: cx.OAuthError) -> JSONResponse:
    return JSONResponse({"error": e.error, "error_description": e.description}, status_code=e.status, headers=_NO_STORE)


# ---------- découverte ----------

def _resource_metadata() -> dict:
    return {"resource": cx.resource_url(), "authorization_servers": [cx.public_base()],
            "scopes_supported": list(cx.SCOPES), "bearer_methods_supported": ["header"],
            "resource_name": "Atlas Learning"}


def _server_metadata() -> dict:
    base = cx.public_base()
    return {"issuer": base, "authorization_endpoint": f"{base}/oauth/authorize", "token_endpoint": f"{base}/oauth/token",
            "registration_endpoint": f"{base}/oauth/register", "revocation_endpoint": f"{base}/oauth/revoke",
            "response_types_supported": ["code"], "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"], "token_endpoint_auth_methods_supported": ["none"],
            "revocation_endpoint_auth_methods_supported": ["none"], "scopes_supported": list(cx.SCOPES)}


# Les clients cherchent ces documents à la racine du domaine, suivie du chemin du serveur
# (`/.well-known/oauth-protected-resource/api/mcp`) : le suffixe est accepté tel quel.
@router.get("/.well-known/oauth-protected-resource")
@router.get("/.well-known/oauth-protected-resource/{rest:path}")
def protected_resource(rest: str = ""):
    return _resource_metadata()


@router.get("/.well-known/oauth-authorization-server")
@router.get("/.well-known/oauth-authorization-server/{rest:path}")
def authorization_server(rest: str = ""):
    return _server_metadata()


# ---------- OAuth ----------

class RegisterIn(BaseModel):
    redirect_uris: List[str] = []
    client_name: Optional[str] = None


@router.post("/oauth/register", status_code=201)
def oauth_register(body: RegisterIn, request: Request, s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("oauth:register", ratelimit.client_ip(request), 20, 3600)])
    try:
        client = cx.register(s, body.client_name, body.redirect_uris)
    except cx.OAuthError as e:
        return _oauth_error(e)
    return JSONResponse({"client_id": client.client_id, "client_name": client.name, "redirect_uris": client.redirect_uris,
                         "token_endpoint_auth_method": "none", "grant_types": ["authorization_code", "refresh_token"],
                         "response_types": ["code"]}, status_code=201, headers=_NO_STORE)


@router.get("/oauth/authorize")
def oauth_authorize(request: Request, s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("oauth:authorize", ratelimit.client_ip(request), 120, 3600)])
    try:
        return RedirectResponse(cx.start(s, dict(request.query_params)), status_code=302, headers=_NO_STORE)
    except cx.OAuthError as e:
        return _oauth_error(e)


async def _form(request: Request) -> dict:
    raw = (await request.body())[:8192].decode("utf-8", "replace")
    return {k: v[0] for k, v in parse_qs(raw, keep_blank_values=True).items()}


@router.post("/oauth/token")
async def oauth_token(request: Request, s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("oauth:token", ratelimit.client_ip(request), 300, 3600)])
    f = await _form(request)
    try:
        if f.get("grant_type") == "authorization_code":
            t = cx.exchange_code(s, f)
        elif f.get("grant_type") == "refresh_token":
            t = cx.refresh(s, f)
        else:
            raise cx.OAuthError("unsupported_grant_type", "authorization_code or refresh_token")
    except cx.OAuthError as e:
        return _oauth_error(e)
    return JSONResponse({"access_token": t.access, "token_type": "Bearer", "expires_in": t.expires_in,
                         "refresh_token": t.refresh, "scope": t.scope}, headers=_NO_STORE)


@router.post("/oauth/revoke")
async def oauth_revoke(request: Request, s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("oauth:revoke", ratelimit.client_ip(request), 120, 3600)])
    cx.revoke_token(s, (await _form(request)).get("token", ""))
    return JSONResponse({}, headers=_NO_STORE)


# ---------- enseignant ----------

def _me(s: Session, ctx: UserContext) -> AppUser:
    return s.get(AppUser, ctx.user_id)


def _state(s: Session, ctx: UserContext) -> dict:
    user = _me(s, ctx)
    el = cx.eligibility(s, user, ctx)
    return {"teacher": el.teacher, "individual": el.individual, "school_allowed": el.school_allowed,
            "self_enabled": el.self_enabled, "usable": el.usable,
            "schools": [{"id": str(i), "name": n, "allowed": ok} for i, n, ok in el.schools],
            "server_url": cx.resource_url(), "scopes": list(cx.SCOPES),
            # J3 : distribution directe par défaut ; l'enseignant ou son école peuvent demander d'approuver dans Atlas
            "approval": bool(user.connector_approval),
            "approval_forced": any(bool(s.get(School, i).connector_requires_approval) for i, _n, ok in el.schools if ok),
            "connections": cx.connections(s, user.id) if el.teacher else [],
            "assignments": assign.mine(s, user.id) if el.teacher else []}


@router.get("/me/connector")
def my_connector(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _state(s, ctx)


class EnableIn(BaseModel):
    enabled: bool


@router.put("/me/connector")
def set_my_connector(body: EnableIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    user = _me(s, ctx)
    el = cx.eligibility(s, user, ctx)
    if not el.teacher:
        raise HTTPException(status_code=403, detail={"reason": "not_teacher"})
    if body.enabled and not el.school_allowed:
        raise HTTPException(status_code=403, detail={"reason": "school_off"})
    cx.set_self(s, user, body.enabled)
    return _state(s, ctx)


@router.delete("/me/connector/connections/{grant_id}")
def disconnect_mine(grant_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    grant = s.get(ConnectorGrant, grant_id)
    if grant is None or grant.user_id != ctx.user_id:
        raise HTTPException(status_code=404, detail="connexion introuvable")
    cx.revoke(s, grant, by=ctx.user_id, reason="teacher")
    s.commit()
    return _state(s, ctx)


@router.get("/me/connector/requests/{handle}")
def consent_view(handle: str, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Ce que montre l'écran d'accord : qui demande, vers où il repart, ce qu'il pourra faire."""
    try:
        req, client = cx.pending(s, handle)
    except cx.OAuthError:
        raise HTTPException(status_code=404, detail={"reason": "expired"})
    host = cx.redirect_host(req.redirect_uri)
    return {"client": client.name, "host": host, "local": host in ("localhost", "127.0.0.1", "::1"),
            "scope": req.scope.split(), **{k: v for k, v in _state(s, ctx).items() if k not in ("connections", "assignments")}}


class DecideIn(BaseModel):
    approve: bool


@router.post("/me/connector/requests/{handle}")
def consent_decide(handle: str, body: DecideIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    try:
        if not body.approve:
            return {"redirect": cx.deny(s, handle)}
        return {"redirect": cx.approve(s, handle, _me(s, ctx))}
    except cx.OAuthError as e:
        raise HTTPException(status_code=e.status if e.status in (403, 404) else 400,
                            detail={"reason": "expired" if e.status == 404 else "not_enabled" if e.status == 403 else e.error})


@router.put("/me/connector/approval")
def set_my_approval(body: EnableIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """« J'approuve dans Atlas avant toute distribution » : coupé par défaut."""
    user = _me(s, ctx)
    if not cx.eligibility(s, user, ctx).teacher:
        raise HTTPException(status_code=403, detail={"reason": "not_teacher"})
    user.connector_approval = bool(body.enabled)
    s.commit()
    return _state(s, ctx)


@router.get("/me/connector/assignments/{assignment_id}")
def my_assignment(assignment_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Une distribution demandée par mon assistant : les exercices tels qu'ils partiront."""
    out = assign.detail(s, ctx.user_id, assignment_id)
    if out is None:
        raise HTTPException(status_code=404, detail="distribution introuvable")
    return out


@router.post("/me/connector/assignments/{assignment_id}")
def decide_assignment(assignment_id: uuid.UUID, body: DecideIn, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    """Approuver ou refuser une distribution en attente (quand l'approbation dans Atlas est demandée)."""
    try:
        out = assign.decide(s, _me(s, ctx), assignment_id, body.approve, sender=sender)
    except assign.ToolError:
        s.rollback()
        raise HTTPException(status_code=409, detail={"reason": "not_assignable"})
    if out is None:
        raise HTTPException(status_code=404, detail="distribution introuvable")
    return out


@router.delete("/me/connector/assignments/{assignment_id}")
def cancel_my_assignment(assignment_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    a = assign._mine(s, ctx.user_id, assignment_id)
    if a is None:
        raise HTTPException(status_code=404, detail="distribution introuvable")
    assign.cancel(s, a, ctx.user_id)
    return assign._row(s, a)


# ---------- admin IT et direction ----------

def _school(s: Session, ctx: UserContext, school_id: uuid.UUID):
    sch = get_live_school(s, school_id)
    if not can_manage_school_settings(ctx, sch.id, sch.organization_id):
        raise HTTPException(status_code=403, detail="réservé à l'admin IT et à la direction de l'école")
    return sch


def _school_state(s: Session, sch) -> dict:
    return {"enabled": bool(sch.assistant_connector_enabled), "requires_approval": bool(sch.connector_requires_approval),
            "results": bool(sch.connector_results),
            "server_url": cx.resource_url(), "connections": cx.school_connections(s, sch)}


@router.get("/schools/{school_id}/connector")
def school_connector(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _school_state(s, _school(s, ctx, school_id))


class SchoolIn(BaseModel):
    enabled: Optional[bool] = None
    requires_approval: Optional[bool] = None
    results: Optional[bool] = None


@router.put("/schools/{school_id}/connector")
def set_school_connector(school_id: uuid.UUID, body: SchoolIn, ctx: UserContext = Depends(get_context),
                         s: Session = Depends(get_db)):
    sch = _school(s, ctx, school_id)
    if body.enabled is not None:
        cx.set_school(s, sch, body.enabled, ctx.user_id)
    if body.requires_approval is not None and bool(sch.connector_requires_approval) != body.requires_approval:
        # J3 : l'école impose à ses enseignants d'approuver dans Atlas avant toute distribution
        sch.connector_requires_approval = body.requires_approval
        from src.audit import log_action
        log_action(s, action="connector.school_approval_on" if body.requires_approval else "connector.school_approval_off",
                   school_id=sch.id, user_id=ctx.user_id)
        s.commit()
    if body.results is not None and bool(sch.connector_results) != body.results:
        # J4 : l'école coupe ou rétablit le bilan agrégé lu par les assistants
        sch.connector_results = body.results
        from src.audit import log_action
        log_action(s, action="connector.school_results_on" if body.results else "connector.school_results_off",
                   school_id=sch.id, user_id=ctx.user_id)
        s.commit()
    return _school_state(s, sch)


@router.delete("/schools/{school_id}/connector/connections/{grant_id}")
def disconnect_teacher(school_id: uuid.UUID, grant_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                       s: Session = Depends(get_db)):
    sch = _school(s, ctx, school_id)
    grant = s.get(ConnectorGrant, grant_id)
    # Seulement la connexion d'un enseignant de CETTE école (isolation entre écoles).
    if grant is None or grant.user_id not in cx.school_teacher_ids(s, sch.id):
        raise HTTPException(status_code=404, detail="connexion introuvable")
    cx.revoke(s, grant, by=ctx.user_id, reason="school")
    s.commit()
    return _school_state(s, sch)


# ---------- connecteur ----------

@router.get("/connector/whoami")
def whoami(c: cx.Connected = Depends(get_connector)):
    """Contrôle de la connexion par l'assistant : ce qu'il a le droit de faire, rien sur la personne."""
    return {"client": c.client.name, "scope": c.grant.scope.split(), "resource": c.grant.resource}
