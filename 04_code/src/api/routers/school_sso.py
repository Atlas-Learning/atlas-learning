"""SSO propre à une école, mis en place par son admin IT (phase M, M3 — `docs/refonte/25-sso-ecoles.md`).

- `GET  /admin/school-sso` : ce qu'il faut saisir chez le fournisseur, domaines prouvés, connexions ;
- `POST /admin/school-sso` : SAML (URL ou fichier de métadonnées) ou OIDC (découverte, client, secret) ;
- `POST /admin/school-sso/{id}/test` : adresse d'essai, valable 15 minutes, pour le compte qui la demande ;
- `POST /admin/school-sso/{id}/activate` | `/deactivate`, `DELETE /admin/school-sso/{id}`.
Mêmes routes pour le super admin sous `/console/organizations/{org_id}/school-sso…`.
Chaque action est journalisée ; le secret OIDC part dans Keycloak, jamais dans la base d'Atlas.
"""
from __future__ import annotations

import uuid
from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db, require_it_admin_org
from src.audit import log_action
from src.models.org import AppUser, Organization
from src.onboarding import domains as dom
from src.onboarding import school_sso_setup as setup
from src.rbac.auth import make_token
from src.rbac.authz import UserContext, is_super

router = APIRouter()

_STATUS = {"unavailable": 503, "not_found": 404, "keycloak": 502, "not_tested": 409}
_MESSAGES = {
    "unavailable": "le courtier SSO n'est pas configuré sur ce serveur",
    "protocol": "protocole inconnu (saml ou oidc)",
    "domain": "choisissez un domaine prouvé de l'organisation",
    "source": "URL https des métadonnées SAML ou fichier XML requis",
    "oidc_fields": "OIDC : URL de découverte, identifiant et secret du client requis",
    "not_found": "connexion introuvable",
    "not_tested": "essayez d'abord la connexion avec votre compte",
    "keycloak": "le courtier a refusé la configuration",
    "ldap_fields": "annuaire : adresse, compte de lecture, mot de passe et base des comptes requis",
    "ldap_connect": "le courtier n'a pas pu joindre l'annuaire ou s'y authentifier",
}


class SetupIn(BaseModel):
    protocol: str
    domain: str
    source_url: Optional[str] = None
    metadata_xml: Optional[str] = None
    client_id: Optional[str] = None
    client_secret: Optional[str] = None
    ldap: Optional[dict] = None              # M9 : users_dn, vendor (ad|other), user_filter, affiliation_attr, start_tls


def _raise(e: setup.SetupError):
    raise HTTPException(status_code=_STATUS.get(e.reason, 400),
                        detail=_MESSAGES.get(e.reason, e.reason) + (f" : {e.detail}" if e.detail else ""))


def _state(s: Session, org: Organization) -> dict:
    try:
        sp = {p: setup.sp_values(org, p) for p in setup.PROTOCOLS}
        available = setup._admin() is not None
    except setup.SetupError:
        sp, available = None, False
    return {"organization_id": str(org.id), "available": available, "sp": sp,
            "domains": dom.verified_domains(s, org),
            "connections": [setup.payload(c) for c in setup.connections(s, org)]}


def _save(s: Session, org: Organization, body: SetupIn, ctx: UserContext) -> dict:
    try:
        row = setup.save(s, org, protocol=body.protocol, domain=body.domain, source_url=body.source_url,
                         metadata_xml=body.metadata_xml, client_id=body.client_id, client_secret=body.client_secret,
                         ldap=body.ldap, by=ctx.user_id)
    except setup.SetupError as e:
        s.rollback()
        _raise(e)
    log_action(s, action="sso.setup_save", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"protocol": row.protocol, "domain": row.domain, "source_url": row.source_url})
    s.commit()
    return setup.payload(row)


def _test(s: Session, org: Organization, sso_id: uuid.UUID, ctx: UserContext) -> dict:
    try:
        row = setup.get(s, org, sso_id)
    except setup.SetupError as e:
        _raise(e)
    user = s.get(AppUser, ctx.user_id)
    token = make_token(f"{row.id}|{ctx.user_id}", purpose="sso_test", ttl_s=900)
    hint = f"&login_hint={quote(user.email)}" if user and user.email and dom.domain_of_email(user.email) == row.domain else ""
    log_action(s, action="sso.setup_test", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"protocol": row.protocol})
    s.commit()
    return {"url": f"/api/oauth/schools/start?test={quote(token)}{hint}",
            "note": "own_account", "domain": row.domain}


def _activate(s: Session, org: Organization, sso_id: uuid.UUID, ctx: UserContext, on: bool) -> dict:
    try:
        row = setup.get(s, org, sso_id)
        (setup.activate if on else setup.deactivate)(s, org, row)
    except setup.SetupError as e:
        s.rollback()
        _raise(e)
    log_action(s, action="sso.setup_activate" if on else "sso.setup_deactivate", user_id=ctx.user_id,
               resource_type="organization", resource_id=org.id, details={"protocol": row.protocol, "domain": row.domain})
    s.commit()
    return setup.payload(row)


def _remove(s: Session, org: Organization, sso_id: uuid.UUID, ctx: UserContext) -> dict:
    try:
        row = setup.get(s, org, sso_id)
        proto = row.protocol
        setup.remove(s, org, row)
    except setup.SetupError as e:
        s.rollback()
        _raise(e)
    log_action(s, action="sso.setup_remove", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"protocol": proto})
    s.commit()
    return _state(s, org)


# ---------- admin IT de l'école ----------

@router.get("/admin/school-sso")
def it_sso_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _state(s, require_it_admin_org(ctx, s))


@router.post("/admin/school-sso")
def it_sso_save_ep(body: SetupIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _save(s, require_it_admin_org(ctx, s), body, ctx)


@router.post("/admin/school-sso/{sso_id}/test")
def it_sso_test_ep(sso_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _test(s, require_it_admin_org(ctx, s), sso_id, ctx)


@router.post("/admin/school-sso/{sso_id}/activate")
def it_sso_activate_ep(sso_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _activate(s, require_it_admin_org(ctx, s), sso_id, ctx, True)


@router.post("/admin/school-sso/{sso_id}/deactivate")
def it_sso_deactivate_ep(sso_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _activate(s, require_it_admin_org(ctx, s), sso_id, ctx, False)


@router.delete("/admin/school-sso/{sso_id}")
def it_sso_remove_ep(sso_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _remove(s, require_it_admin_org(ctx, s), sso_id, ctx)


# ---------- super admin Atlas ----------

def _super_org(ctx: UserContext, s: Session, org_id: uuid.UUID) -> Organization:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")
    org = s.get(Organization, org_id)
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return org


@router.get("/console/organizations/{org_id}/school-sso")
def console_sso_ep(org_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _state(s, _super_org(ctx, s, org_id))


@router.post("/console/organizations/{org_id}/school-sso")
def console_sso_save_ep(org_id: uuid.UUID, body: SetupIn, ctx: UserContext = Depends(get_context),
                        s: Session = Depends(get_db)):
    return _save(s, _super_org(ctx, s, org_id), body, ctx)


@router.post("/console/organizations/{org_id}/school-sso/{sso_id}/activate")
def console_sso_activate_ep(org_id: uuid.UUID, sso_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    return _activate(s, _super_org(ctx, s, org_id), sso_id, ctx, True)


@router.post("/console/organizations/{org_id}/school-sso/{sso_id}/deactivate")
def console_sso_deactivate_ep(org_id: uuid.UUID, sso_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                              s: Session = Depends(get_db)):
    return _activate(s, _super_org(ctx, s, org_id), sso_id, ctx, False)


@router.delete("/console/organizations/{org_id}/school-sso/{sso_id}")
def console_sso_remove_ep(org_id: uuid.UUID, sso_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                          s: Session = Depends(get_db)):
    return _remove(s, _super_org(ctx, s, org_id), sso_id, ctx)
