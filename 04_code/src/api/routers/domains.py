"""Domaines d'e-mail des organisations (phase M, M1 — `docs/refonte/25-sso-ecoles.md`).

Deux portes :
- admin IT de l'école (`/admin/domains…`) : il ajoute un domaine, Atlas lui donne l'enregistrement
  DNS TXT à créer, il demande la vérification. Un domaine non prouvé n'a aucun effet.
- super admin Atlas (`/console/organizations/{id}/domains…`) : mêmes actions, et il peut déclarer un
  domaine prouvé d'emblée (`trusted`), après une vérification faite hors d'Atlas.
Chaque action est journalisée. Isolation : un admin IT n'agit que sur SON organisation.
"""
from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db, require_it_admin_org
from src.audit import log_action
from src.models.org import Organization
from src.onboarding import domains as dom
from src.rbac.authz import UserContext, is_super

router = APIRouter()

_MESSAGES = {
    "invalid": "domaine invalide (ex. ecole.ae)",
    "public": "domaine de messagerie publique refusé",
    "taken": "domaine déjà détenu par une autre organisation",
    "not_found": "domaine introuvable",
}


class DomainIn(BaseModel):
    domain: str
    trusted: Optional[bool] = False      # super admin seulement


def _raise(e: dom.DomainError):
    raise HTTPException(status_code=404 if e.reason == "not_found" else 409 if e.reason == "taken" else 400,
                        detail=_MESSAGES.get(e.reason, e.reason))


def _listing(s: Session, org: Organization) -> dict:
    dom.ensure_primary(s, org)
    s.commit()
    return {"organization_id": str(org.id), "primary": org.domain,
            "domains": [dom.payload(r, org.domain) for r in dom.list_for(s, org)]}


def _add(s: Session, org: Organization, body: DomainIn, ctx: UserContext, trusted: Optional[str]) -> dict:
    try:
        row = dom.add(s, org, body.domain, by=ctx.user_id, trusted=trusted)
    except dom.DomainError as e:
        s.rollback()
        _raise(e)
    log_action(s, action="org.domain_add", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"domain": row.domain, "trusted": bool(trusted)})
    s.commit()
    return dom.payload(row, org.domain)


def _verify(s: Session, org: Organization, domain_id: uuid.UUID, ctx: UserContext) -> dict:
    try:
        row = dom.verify(s, org, domain_id)
    except dom.DomainError as e:
        _raise(e)
    log_action(s, action="org.domain_verify", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"domain": row.domain, "verified": row.verified_at is not None})
    s.commit()
    return dom.payload(row, org.domain)


def _remove(s: Session, org: Organization, domain_id: uuid.UUID, ctx: UserContext) -> dict:
    try:
        d = dom.remove(s, org, domain_id)
    except dom.DomainError as e:
        _raise(e)
    log_action(s, action="org.domain_remove", user_id=ctx.user_id, resource_type="organization", resource_id=org.id,
               details={"domain": d})
    s.commit()
    return _listing(s, org)


# ---------- admin IT de l'école ----------

@router.get("/admin/domains")
def it_domains_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _listing(s, require_it_admin_org(ctx, s))


@router.post("/admin/domains")
def it_domain_add_ep(body: DomainIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    org = require_it_admin_org(ctx, s)
    return _add(s, org, body, ctx, trusted=None)          # l'IT prouve toujours par DNS


@router.post("/admin/domains/{domain_id}/verify")
def it_domain_verify_ep(domain_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _verify(s, require_it_admin_org(ctx, s), domain_id, ctx)


@router.delete("/admin/domains/{domain_id}")
def it_domain_remove_ep(domain_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _remove(s, require_it_admin_org(ctx, s), domain_id, ctx)


# ---------- super admin Atlas ----------

def _super_org(ctx: UserContext, s: Session, org_id: uuid.UUID) -> Organization:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")
    org = s.get(Organization, org_id)
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return org


@router.get("/console/organizations/{org_id}/domains")
def console_domains_ep(org_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _listing(s, _super_org(ctx, s, org_id))


@router.post("/console/organizations/{org_id}/domains")
def console_domain_add_ep(org_id: uuid.UUID, body: DomainIn, ctx: UserContext = Depends(get_context),
                          s: Session = Depends(get_db)):
    org = _super_org(ctx, s, org_id)
    return _add(s, org, body, ctx, trusted="super_admin" if body.trusted else None)


@router.post("/console/organizations/{org_id}/domains/{domain_id}/verify")
def console_domain_verify_ep(org_id: uuid.UUID, domain_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                             s: Session = Depends(get_db)):
    return _verify(s, _super_org(ctx, s, org_id), domain_id, ctx)


@router.delete("/console/organizations/{org_id}/domains/{domain_id}")
def console_domain_remove_ep(org_id: uuid.UUID, domain_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                             s: Session = Depends(get_db)):
    return _remove(s, _super_org(ctx, s, org_id), domain_id, ctx)
