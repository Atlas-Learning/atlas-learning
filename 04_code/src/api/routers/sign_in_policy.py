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
    "providers": "moyens de connexion inconnus ou liste vide",
    "lockout": "il doit rester au moins un moyen de connexion utilisable sur ce serveur",
    "jit_domains": "création à la première connexion : choisissez des domaines prouvés",
    "jit_school": "création à la première connexion : choisissez une école de l'organisation",
}


class PolicyIn(BaseModel):
    entra_tenant_ids: List[str] = []
    google_domains: List[str] = []
    allowed_providers: Optional[List[str]] = None
    jit_enabled: bool = False
    jit_domains: List[str] = []
    jit_school_id: Optional[str] = None
    portal_link: bool = False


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
                        "portal_link": p.portal_link})
    s.commit()
    return policy.payload(s, org, _web())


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
