"""Console IT (refonte D5) : I1 SSO et roster, I2 données et conformité.

Admin IT de l'organisation (même résolution de tenant que les endpoints `/admin/*` existants).
- `GET /admin/sso` : fournisseurs OIDC activés, émetteur masqué.
- `GET /admin/roster/warnings` : avertissements de synchronisation actionnables.
- `GET /admin/data-governance` : où et quoi, rétention réelle, legal holds, documents.
- `GET /admin/students?q=` : choisir l'élève à exporter / effacer (identifiants du roster).
- `GET /admin/students/{id}/export` : export des données d'un élève.
L'effacement reste `POST /admin/students/{id}/erase` (existant).
"""
from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from src.api import it_service
from src.api.deps import get_context, get_db, require_it_admin_org
from src.audit import log_action
from src.compliance import service as compliance
from src.rbac.authz import UserContext

router = APIRouter()


@router.get("/admin/sso")
def admin_sso_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    require_it_admin_org(ctx, s)
    return it_service.sso_status()


@router.get("/admin/roster/warnings")
def admin_roster_warnings_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    org = require_it_admin_org(ctx, s)
    return it_service.roster_warnings(s, org)


@router.get("/admin/data-governance")
def admin_data_governance_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    org = require_it_admin_org(ctx, s)
    return it_service.data_governance(s, org)


@router.get("/admin/students")
def admin_students_ep(q: Optional[str] = None, limit: int = 50,
                      ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    org = require_it_admin_org(ctx, s)
    return {"students": it_service.list_students(s, org, q=q, limit=min(max(limit, 1), 200))}


@router.get("/admin/students/{student_id}/export")
def admin_student_export_ep(student_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    org = require_it_admin_org(ctx, s)
    st = compliance.student_in_org(s, org, student_id)
    if st is None or st.deleted_at is not None:
        raise HTTPException(status_code=404, detail="élève introuvable dans ce tenant")
    log_action(s, action="compliance.export_student", school_id=st.school_id, user_id=ctx.user_id,
               resource_type="student", resource_id=st.id)
    s.commit()
    return it_service.export_student(s, st)
