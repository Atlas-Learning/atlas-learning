"""G1 · Vue multi-écoles (refonte D3) : `GET /organizations/{id}/overview`.

group_admin de l'organisation ou super admin. Agrégats PAR ÉCOLE, comparaison sur le graphe
commun ; aucun résultat par classe ni par enseignant (invariant 4).
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from src.api import group_service
from src.api.deps import get_context, get_db
from src.audit import log_action
from src.models.org import Organization
from src.rbac.authz import UserContext, can_read_organization

router = APIRouter()


@router.get("/organizations/{organization_id}/overview")
def organization_overview_ep(organization_id: uuid.UUID, since: Optional[date] = None, until: Optional[date] = None,
                             window_days: int = 90, subject: Optional[str] = None, ctx: UserContext = Depends(get_context),
                             s: Session = Depends(get_db)):
    org = s.get(Organization, organization_id)
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    if not can_read_organization(ctx, organization_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette organisation")
    log_action(s, action="organization.view_overview", user_id=ctx.user_id, resource_type="organization",
               resource_id=organization_id)
    s.commit()
    return group_service.organization_overview(s, organization_id, since=since, until=until,
                                               window_days=min(max(window_days, 7), 366), subject=subject)
