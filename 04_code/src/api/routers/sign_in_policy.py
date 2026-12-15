"""Réglages de connexion d'une organisation (phase M, M5 — `docs/refonte/25-sso-ecoles.md`).

- `GET|PUT /admin/sign-in-policy` : admin IT de l'école ;
- `GET|PUT /console/organizations/{org_id}/sign-in-policy` : super admin Atlas ;
- `GET /sso/portal/{org_id}` : lien de portail (public), qui lance la connexion de l'école quand
  l'IT l'a activé. Rien d'autre n'en sort qu'une redirection vers le fournisseur de l'école.
Chaque enregistrement est journalisé.
"""
from __future__ import annotations

import os
import uuid
from typing import List, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db, require_it_admin_org
from src.audit import log_action
from src.models.org import Organization
from src.onboarding import sign_in_policy as policy
from src.rbac.authz import UserContext, is_super

router = APIRouter()

_MESSAGES = {
    "tenant": "identifiant de locataire Entra invalide (GUID attendu)",
    "google_domain": "un domaine Google Workspace doit être un domaine prouvé de l'organisation",
    "edu_id": "identifiant de district Clever ou de tenant ClassLink invalide",
    "providers": "moyens de connexion inconnus ou liste vide",
    "lockout": "il doit rester au moins un moyen de connexion utilisable sur ce serveur",
    "jit_domains": "création à la première connexion : choisissez des domaines prouvés",
    "jit_school": "création à la première connexion : choisissez une école de l'organisation",
    "jit_signal": "rôles ou affiliations : au plus 10 libellés de 64 caractères",
    "not_found": "compte introuvable dans cette organisation",
}


class PolicyIn(BaseModel):
    entra_tenant_ids: List[str] = []
    google_domains: List[str] = []
    clever_district_ids: List[str] = []
    classlink_tenant_ids: List[str] = []
    allowed_providers: Optional[List[str]] = None
    jit_enabled: bool = False
    jit_domains: List[str] = []
    jit_school_id: Optional[str] = None
    jit_entra_roles: Optional[List[str]] = None
    jit_affiliations: Optional[List[str]] = None
    jit_staff_only_domains: List[str] = []
    portal_link: bool = False


class ActiveIn(BaseModel):
    active: bool


def _web() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def _save(s: Session, org: Organization, body: PolicyIn, ctx: UserContext) -> dict:
    try:
        p = policy.save(s, org, body.model_dump(), by=ctx.user_id)
    except policy.PolicyError as e:
        s.rollback()
        raise HTTPException(status_code=400, detail=_MESSAGES.get(e.reason, e.reason))
    log_action(s, action="sso.policy_save", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"tenants": len(p.entra_tenant_ids or []), "google_domains": list(p.google_domains or []),
                        "allowed": p.allowed_providers, "jit": p.jit_enabled, "jit_domains": list(p.jit_domains or []),
                        "jit_entra_roles": list(p.jit_entra_roles or []), "jit_affiliations": list(p.jit_affiliations or []),
                        "jit_staff_only_domains": list(p.jit_staff_only_domains or []),
                        "portal_link": p.portal_link})
    s.commit()
    return policy.payload(s, org, _web())


def _set_active(s: Session, org: Organization, user_id: uuid.UUID, active: bool, ctx: UserContext) -> dict:
    try:
        policy.set_jit_active(s, org, user_id, active)
    except policy.PolicyError as e:
        raise HTTPException(status_code=404, detail=_MESSAGES.get(e.reason, e.reason))
    log_action(s, action="sso.jit_account_active", user_id=ctx.user_id, resource_type="app_user", resource_id=user_id,
               details={"active": active, "organization_id": str(org.id)})
    s.commit()
    return {"accounts": policy.jit_accounts(s, org)}


@router.get("/admin/sign-in-policy/jit-accounts")
def it_jit_accounts_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return {"accounts": policy.jit_accounts(s, require_it_admin_org(ctx, s))}


@router.post("/admin/sign-in-policy/jit-accounts/{user_id}/active")
def it_jit_active_ep(user_id: uuid.UUID, body: ActiveIn, ctx: UserContext = Depends(get_context),
                     s: Session = Depends(get_db)):
    return _set_active(s, require_it_admin_org(ctx, s), user_id, body.active, ctx)


@router.get("/console/organizations/{org_id}/sign-in-policy/jit-accounts")
def console_jit_accounts_ep(org_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return {"accounts": policy.jit_accounts(s, _super_org(ctx, s, org_id))}


@router.post("/console/organizations/{org_id}/sign-in-policy/jit-accounts/{user_id}/active")
def console_jit_active_ep(org_id: uuid.UUID, user_id: uuid.UUID, body: ActiveIn,
                          ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _set_active(s, _super_org(ctx, s, org_id), user_id, body.active, ctx)


@router.get("/admin/sign-in-policy")
def it_policy_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return policy.payload(s, require_it_admin_org(ctx, s), _web())


@router.put("/admin/sign-in-policy")
def it_policy_save_ep(body: PolicyIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _save(s, require_it_admin_org(ctx, s), body, ctx)


def _super_org(ctx: UserContext, s: Session, org_id: uuid.UUID) -> Organization:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")
    org = s.get(Organization, org_id)
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return org


@router.get("/console/organizations/{org_id}/sign-in-policy")
def console_policy_ep(org_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return policy.payload(s, _super_org(ctx, s, org_id), _web())


@router.put("/console/organizations/{org_id}/sign-in-policy")
def console_policy_save_ep(org_id: uuid.UUID, body: PolicyIn, ctx: UserContext = Depends(get_context),
                           s: Session = Depends(get_db)):
    return _save(s, _super_org(ctx, s, org_id), body, ctx)


@router.get("/sso/portal/{org_id}")
def portal_ep(org_id: uuid.UUID, s: Session = Depends(get_db)):
    """Lien posé dans le portail de l'école : lance la connexion de l'école (fournisseur choisi par
    ses réglages). Une connexion SP-initiated ordinaire : `state` et `nonce` signés comme d'habitude."""
    org = s.get(Organization, org_id)
    target = policy.portal_target(s, org) if org is not None and org.deleted_at is None else None
    if target is None:
        raise HTTPException(status_code=404, detail="lien de portail indisponible")
    provider_key, _extra = target
    return RedirectResponse(f"{_web()}/api/oauth/{provider_key}/start?{urlencode({'org': str(org.id)})}", status_code=302)
