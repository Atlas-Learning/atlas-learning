"""O1 · Écoles et pilotes (refonte D6) — super admin Atlas.

- `GET /ops/tenants` : une ligne par organisation cliente.
- `GET /ops/tenants/{id}/pilot` : critères, indicateurs mesurés, brouillon de rapport.
- `PATCH /ops/tenants/{id}/pilot` : étape, offre, dates, critères `{label, status}` (Q8).
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import tenants_service as tenants
from src.api.deps import get_context, get_db
from src.audit import log_action
from src.models.org import Organization
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _super(ctx: UserContext) -> None:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")


def _org(s: Session, organization_id: uuid.UUID) -> Organization:
    org = s.get(Organization, organization_id)
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return org


@router.get("/ops/tenants")
def ops_tenants_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return {"tenants": tenants.tenant_rows(s), "individuals": tenants.individuals_summary(s),
            "stages": list(tenants.STAGES),
            "criterion_statuses": list(tenants.CRITERION_STATUSES)}


@router.get("/ops/tenants/{organization_id}/pilot")
def ops_tenant_pilot_ep(organization_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                        s: Session = Depends(get_db)):
    _super(ctx)
    return tenants.pilot_payload(s, _org(s, organization_id))


class CriterionIn(BaseModel):
    label: str
    status: str = "not_started"


class PilotIn(BaseModel):
    stage: Optional[str] = None
    plan_label: Optional[str] = None
    pilot_start: Optional[date] = None
    pilot_end: Optional[date] = None
    pilot_criteria: Optional[List[CriterionIn]] = None


@router.patch("/ops/tenants/{organization_id}/pilot")
def ops_tenant_pilot_patch_ep(organization_id: uuid.UUID, body: PilotIn, ctx: UserContext = Depends(get_context),
                              s: Session = Depends(get_db)):
    _super(ctx)
    org = _org(s, organization_id)
    data = body.model_dump(exclude_unset=True)
    if "pilot_criteria" in data and data["pilot_criteria"] is not None:
        data["pilot_criteria"] = [dict(c) for c in data["pilot_criteria"]]
    try:
        tenants.update_pilot(org, data)
    except tenants.TenantError as e:
        s.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    log_action(s, action="ops.tenant_pilot", user_id=ctx.user_id, resource_type="organization",
               resource_id=org.id, details={k: (str(v) if isinstance(v, date) else v) for k, v in data.items()})
    s.commit()
    return tenants.pilot_payload(s, org)
