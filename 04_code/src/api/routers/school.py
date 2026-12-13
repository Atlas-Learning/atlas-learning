"""Direction : preuves par niveau (D1) et classes / licences (D2) — refonte D2.

- `GET /schools/{id}/evidence?since=&until=&window_days=` : chiffres de l'écran D1, par niveau.
- `GET /schools/{id}/evidence-pack?…` : pack de preuves exportable (JSON ; l'écran l'imprime).
- `GET /schools/{id}/classes-usage` : usage par classe (statut, dernier check-in), licence.

Invariant 4 : aucun de ces endpoints ne renvoie de résultat par enseignant ni par classe
(`tests/test_leadership.py` le vérifie sur les clés renvoyées).
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from src.api import leadership_service as lead
from src.api.deps import get_context, get_db, get_live_school
from src.audit import log_action
from src.rbac.authz import UserContext, can_read_school_evidence, can_read_school_usage

router = APIRouter()


def _days(window_days: int) -> int:
    return min(max(window_days, 7), 366)


@router.get("/schools/{school_id}/evidence")
def school_evidence_ep(school_id: uuid.UUID, since: Optional[date] = None, until: Optional[date] = None,
                       window_days: int = 90, subject: Optional[str] = None, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    get_live_school(s, school_id)
    if not can_read_school_evidence(ctx, school_id):
        raise HTTPException(status_code=403, detail="accès refusé aux preuves de cet établissement")
    log_action(s, action="school.view_evidence", school_id=school_id, user_id=ctx.user_id,
               resource_type="school", resource_id=school_id)
    s.commit()
    return lead.school_evidence(s, school_id, since=since, until=until, window_days=_days(window_days), subject=subject)


@router.get("/schools/{school_id}/evidence-pack")
def school_evidence_pack_ep(school_id: uuid.UUID, since: Optional[date] = None, until: Optional[date] = None,
                            window_days: int = 90, subject: Optional[str] = None, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    get_live_school(s, school_id)
    if not can_read_school_evidence(ctx, school_id):
        raise HTTPException(status_code=403, detail="accès refusé aux preuves de cet établissement")
    log_action(s, action="school.export_evidence", school_id=school_id, user_id=ctx.user_id,
               resource_type="school", resource_id=school_id)
    s.commit()
    return lead.evidence_pack(s, school_id, since=since, until=until, window_days=_days(window_days), subject=subject)


@router.get("/schools/{school_id}/classes-usage")
def school_classes_usage_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    sch = get_live_school(s, school_id)
    if not can_read_school_usage(ctx, school_id, sch.organization_id):
        raise HTTPException(status_code=403, detail="accès refusé à l'usage de cet établissement")
    return lead.classes_usage(s, school_id)
