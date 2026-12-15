"""SCIM 2.0 (phase M, M6 — `docs/refonte/25-sso-ecoles.md`) et sa gestion par l'IT de l'école.

Protocole (jeton SCIM de l'école, jamais un jeton de session) : `/scim/v2/ServiceProviderConfig`,
`/ResourceTypes`, `/Schemas`, `/Users` (liste filtrée, création, lecture, PUT, PATCH, DELETE =
désactivation), `/Groups` (idem). Servi au navigateur et aux annuaires sous `/api/scim/v2`.

Gestion (admin IT, puis super admin en console) : jetons (créer, révoquer), école et groupes
« personnel », désactivations retenues à confirmer ou écarter.
"""
from __future__ import annotations

import json
import os
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db, require_it_admin_org
from src.audit import log_action
from src.models.measurement import School
from src.models.org import Organization
from src.models.scim import ScimGroup, ScimToken
from src.models.sign_in_policy import OrganizationSignInPolicy
from src.onboarding import scim
from src.rbac.authz import UserContext, is_super

router = APIRouter()
_MEDIA = "application/scim+json"


def _base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/") + "/api/scim/v2"


def _ok(body: dict, status: int = 200) -> JSONResponse:
    return JSONResponse(body, status_code=status, media_type=_MEDIA)


def _err(e: scim.ScimError) -> JSONResponse:
    return JSONResponse(e.body(), status_code=e.status, media_type=_MEDIA)


async def _body(request: Request) -> dict:
    try:
        data = json.loads((await request.body()) or b"{}")
    except ValueError:
        raise scim.ScimError(400, "JSON invalide", "invalidSyntax")
    if not isinstance(data, dict):
        raise scim.ScimError(400, "objet JSON attendu", "invalidSyntax")
    return data


def _run(s: Session, authorization: Optional[str], fn):
    """Authentifie le jeton de l'école, exécute, commit ; erreurs au format SCIM."""
    try:
        org = scim.authenticate(s, authorization)
        out = fn(org)
        s.commit()
        return out
    except scim.ScimError as e:
        s.rollback()
        return _err(e)


# ---------- découverte ----------

@router.get("/scim/v2/ServiceProviderConfig")
def scim_spc():
    return _ok({"schemas": ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
                "patch": {"supported": True}, "bulk": {"supported": False, "maxOperations": 0, "maxPayloadSize": 0},
                "filter": {"supported": True, "maxResults": 200}, "changePassword": {"supported": False},
                "sort": {"supported": False}, "etag": {"supported": False},
                "authenticationSchemes": [{"type": "oauthbearertoken", "name": "Bearer token",
                                           "description": "Jeton SCIM de l'école, créé par son IT dans Atlas",
                                           "primary": True}]})


@router.get("/scim/v2/ResourceTypes")
def scim_types():
    res = [{"schemas": ["urn:ietf:params:scim:schemas:core:2.0:ResourceType"], "id": n, "name": n,
            "endpoint": f"/{n}s", "schema": sc, "meta": {"resourceType": "ResourceType"}}
           for n, sc in (("User", scim.USER_SCHEMA), ("Group", scim.GROUP_SCHEMA))]
    return _ok({"schemas": [scim.LIST_SCHEMA], "totalResults": 2, "startIndex": 1, "itemsPerPage": 2, "Resources": res})


@router.get("/scim/v2/Schemas")
def scim_schemas():
    def attr(name, typ="string", **kw):
        return {"name": name, "type": typ, "multiValued": kw.get("multi", False), "required": kw.get("required", False),
                "mutability": kw.get("mut", "readWrite"), "returned": "default", "uniqueness": kw.get("uniq", "none")}
    user = {"id": scim.USER_SCHEMA, "name": "User", "attributes": [
        attr("userName", required=True, uniq="server"), attr("externalId"), attr("displayName"), attr("userType"),
        attr("active", "boolean"), {**attr("name", "complex"), "subAttributes": [attr("givenName"), attr("familyName")]},
        {**attr("emails", "complex", multi=True), "subAttributes": [attr("value"), attr("type"), attr("primary", "boolean")]},
        attr("groups", "complex", multi=True, mut="readOnly")]}
    group = {"id": scim.GROUP_SCHEMA, "name": "Group", "attributes": [
        attr("displayName", required=True, uniq="server"), attr("externalId"),
        {**attr("members", "complex", multi=True), "subAttributes": [attr("value"), attr("display")]}]}
    res = [{**x, "schemas": ["urn:ietf:params:scim:schemas:core:2.0:Schema"], "meta": {"resourceType": "Schema"}}
           for x in (user, group)]
    return _ok({"schemas": [scim.LIST_SCHEMA], "totalResults": 2, "startIndex": 1, "itemsPerPage": 2, "Resources": res})


# ---------- comptes ----------

@router.get("/scim/v2/Users")
def scim_users(filter: Optional[str] = None, startIndex: int = 1, count: Optional[int] = None,
               authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    def go(org):
        f = scim.parse_filter(filter, ("username", "externalid", "id", "emails.value"))
        users = scim.org_users(s, org)
        if f:
            key, val = f
            if key in ("username", "emails.value"):
                users = [u for u in users if u.email.lower() == val.lower()]
            elif key == "id":
                users = [u for u in users if str(u.id) == val]
            else:
                ids = {i.user_id for i in s.execute(select(scim.ScimIdentity).where(
                    scim.ScimIdentity.organization_id == org.id, scim.ScimIdentity.external_id == val)).scalars()}
                users = [u for u in users if u.id in ids]
        return _ok(scim.page([scim.user_resource(s, org, u, _base()) for u in users], startIndex, count))
    return _run(s, authorization, go)


@router.post("/scim/v2/Users")
async def scim_user_create(request: Request, authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    try:
        body = await _body(request)
    except scim.ScimError as e:
        return _err(e)

    def go(org):
        u = scim.create_user(s, org, body)
        log_action(s, action="scim.user_create", resource_type="app_user", resource_id=u.id,
                   details={"organization_id": str(org.id)})
        return _ok(scim.user_resource(s, org, u, _base()), 201)
    return _run(s, authorization, go)


@router.get("/scim/v2/Users/{user_id}")
def scim_user_get(user_id: str, authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    return _run(s, authorization, lambda org: _ok(scim.user_resource(s, org, scim.get_user(s, org, user_id), _base())))


@router.put("/scim/v2/Users/{user_id}")
async def scim_user_put(user_id: str, request: Request, authorization: Optional[str] = Header(None),
                        s: Session = Depends(get_db)):
    try:
        body = await _body(request)
    except scim.ScimError as e:
        return _err(e)

    def go(org):
        u = scim.get_user(s, org, user_id)
        scim.update_user(s, org, u, body)
        return _ok(scim.user_resource(s, org, u, _base()))
    return _run(s, authorization, go)


@router.patch("/scim/v2/Users/{user_id}")
async def scim_user_patch(user_id: str, request: Request, authorization: Optional[str] = Header(None),
                          s: Session = Depends(get_db)):
    try:
        body = await _body(request)
    except scim.ScimError as e:
        return _err(e)

    def go(org):
        u = scim.get_user(s, org, user_id)
        scim.patch_user(s, org, u, body.get("Operations") or body.get("operations") or [])
        return _ok(scim.user_resource(s, org, u, _base()))
    return _run(s, authorization, go)


@router.delete("/scim/v2/Users/{user_id}")
def scim_user_delete(user_id: str, authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    def go(org):
        u = scim.get_user(s, org, user_id)
        scim.set_active(s, org, u, False, reason="delete")     # jamais de suppression de données
        return Response(status_code=204)
    return _run(s, authorization, go)


# ---------- groupes ----------

@router.get("/scim/v2/Groups")
def scim_groups(filter: Optional[str] = None, startIndex: int = 1, count: Optional[int] = None,
                excludedAttributes: Optional[str] = None,
                authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    def go(org):
        f = scim.parse_filter(filter, ("displayname", "externalid", "id"))
        rows = list(s.execute(select(ScimGroup).where(ScimGroup.organization_id == org.id)
                              .order_by(ScimGroup.display_name)).scalars())
        if f:
            key, val = f
            rows = [g for g in rows if (key == "displayname" and g.display_name == val)
                    or (key == "externalid" and g.external_id == val) or (key == "id" and str(g.id) == val)]
        res = [scim.group_resource(s, org, g, _base()) for g in rows]
        if excludedAttributes and "members" in excludedAttributes:
            for r in res:
                r.pop("members", None)
        return _ok(scim.page(res, startIndex, count))
    return _run(s, authorization, go)


@router.post("/scim/v2/Groups")
async def scim_group_create(request: Request, authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    try:
        body = await _body(request)
    except scim.ScimError as e:
        return _err(e)
    return _run(s, authorization, lambda org: _ok(scim.group_resource(s, org, scim.create_group(s, org, body), _base()), 201))


@router.get("/scim/v2/Groups/{gid}")
def scim_group_get(gid: str, authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    return _run(s, authorization, lambda org: _ok(scim.group_resource(s, org, scim.get_group(s, org, gid), _base())))


@router.put("/scim/v2/Groups/{gid}")
async def scim_group_put(gid: str, request: Request, authorization: Optional[str] = Header(None),
                         s: Session = Depends(get_db)):
    try:
        body = await _body(request)
    except scim.ScimError as e:
        return _err(e)

    def go(org):
        g = scim.get_group(s, org, gid)
        scim.replace_group(s, org, g, body)
        return _ok(scim.group_resource(s, org, g, _base()))
    return _run(s, authorization, go)


@router.patch("/scim/v2/Groups/{gid}")
async def scim_group_patch(gid: str, request: Request, authorization: Optional[str] = Header(None),
                           s: Session = Depends(get_db)):
    try:
        body = await _body(request)
    except scim.ScimError as e:
        return _err(e)

    def go(org):
        g = scim.get_group(s, org, gid)
        scim.patch_group(s, org, g, body.get("Operations") or body.get("operations") or [])
        return Response(status_code=204)
    return _run(s, authorization, go)


@router.delete("/scim/v2/Groups/{gid}")
def scim_group_delete(gid: str, authorization: Optional[str] = Header(None), s: Session = Depends(get_db)):
    def go(org):
        scim.delete_group(s, org, scim.get_group(s, org, gid))
        return Response(status_code=204)
    return _run(s, authorization, go)


# ---------- gestion par l'IT de l'école (et le super admin) ----------

class TokenIn(BaseModel):
    name: str = "SCIM"


class SettingsIn(BaseModel):
    school_id: Optional[str] = None
    staff_groups: List[str] = []


def _state(s: Session, org: Organization) -> dict:
    p = s.get(OrganizationSignInPolicy, org.id)
    schools = s.execute(select(School).where(School.organization_id == org.id).order_by(School.name)).scalars()
    return {"endpoint": _base(), "tokens": scim.tokens(s, org), "pending": scim.pending(s, org),
            "school_id": str(p.scim_school_id) if p and p.scim_school_id else None,
            "staff_groups": list(p.scim_staff_groups or []) if p else [],
            "groups": [g.display_name for g in s.execute(select(ScimGroup).where(ScimGroup.organization_id == org.id)
                                                          .order_by(ScimGroup.display_name)).scalars()],
            "schools": [{"id": str(x.id), "name": x.name} for x in schools],
            "pushed": len(list(s.execute(select(scim.ScimIdentity.id).where(scim.ScimIdentity.organization_id == org.id)).scalars()))}


def _org_for(ctx: UserContext, s: Session, org_id: Optional[uuid.UUID]) -> Organization:
    if org_id is None:
        return require_it_admin_org(ctx, s)
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")
    org = s.get(Organization, org_id)
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return org


def _create_token(s, org, body, ctx):
    row, raw = scim.create_token(s, org, body.name, ctx.user_id)
    log_action(s, action="scim.token_create", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"token": row.prefix})
    s.commit()
    return {**_state(s, org), "new_token": raw}           # montré une seule fois


def _revoke(s, org, token_id, ctx):
    row = s.get(ScimToken, token_id)
    if row is None or row.organization_id != org.id:
        raise HTTPException(status_code=404, detail="jeton introuvable")
    if row.revoked_at is None:
        from src.models.base import utcnow
        row.revoked_at = utcnow()
        log_action(s, action="scim.token_revoke", user_id=ctx.user_id, resource_type="organization",
                   resource_id=org.id, details={"token": row.prefix})
    s.commit()
    return _state(s, org)


def _settings(s, org, body, ctx):
    sids = {str(x) for x in s.execute(select(School.id).where(School.organization_id == org.id)).scalars()}
    if body.school_id and body.school_id not in sids:
        raise HTTPException(status_code=400, detail="choisissez une école de l'organisation")
    groups = [g.strip()[:255] for g in body.staff_groups if g and g.strip()][:20]
    p = s.get(OrganizationSignInPolicy, org.id)
    if p is None:
        p = OrganizationSignInPolicy(organization_id=org.id, entra_tenant_ids=[], google_domains=[], jit_domains=[])
        s.add(p)
    p.scim_school_id = uuid.UUID(body.school_id) if body.school_id else None
    p.scim_staff_groups = groups
    s.flush()
    for u in scim.org_users(s, org):
        scim.sync_role(s, org, u)
    log_action(s, action="scim.settings", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"school_id": body.school_id, "staff_groups": groups})
    s.commit()
    return _state(s, org)


def _pending(s, org, confirm, ctx):
    n = scim.resolve_pending(s, org, confirm)
    log_action(s, action="scim.pending_" + ("confirm" if confirm else "discard"), user_id=ctx.user_id,
               resource_type="organization", resource_id=org.id, details={"count": n})
    s.commit()
    return _state(s, org)


@router.get("/admin/scim")
def it_scim_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _state(s, _org_for(ctx, s, None))


@router.post("/admin/scim/tokens")
def it_scim_token_ep(body: TokenIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _create_token(s, _org_for(ctx, s, None), body, ctx)


@router.delete("/admin/scim/tokens/{token_id}")
def it_scim_revoke_ep(token_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _revoke(s, _org_for(ctx, s, None), token_id, ctx)


@router.put("/admin/scim/settings")
def it_scim_settings_ep(body: SettingsIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _settings(s, _org_for(ctx, s, None), body, ctx)


@router.post("/admin/scim/pending/{action}")
def it_scim_pending_ep(action: str, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if action not in ("confirm", "discard"):
        raise HTTPException(status_code=404, detail="action inconnue")
    return _pending(s, _org_for(ctx, s, None), action == "confirm", ctx)


@router.get("/console/organizations/{org_id}/scim")
def console_scim_ep(org_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _state(s, _org_for(ctx, s, org_id))


@router.delete("/console/organizations/{org_id}/scim/tokens/{token_id}")
def console_scim_revoke_ep(org_id: uuid.UUID, token_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                           s: Session = Depends(get_db)):
    return _revoke(s, _org_for(ctx, s, org_id), token_id, ctx)
