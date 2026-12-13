"""P1 · Famille (refonte D4).

- `GET /students/{id}/family-summary?month=YYYY-MM` : résumé famille d'un élève (parent lié,
  enseignant de l'élève pour l'aperçu E6, coordinateur, admins de l'école, super admin).
- `POST /admin/notify/family-update?dry_run=&school_id=` : déclenche (ou simule) l'envoi mensuel,
  super admin (démo, pilote) ; l'opt-in de l'école reste exigé.
"""
from __future__ import annotations

import os
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from src.api import department_service as dept
from src.api.deps import authorize_student, get_context, get_db
from src.api.family_service import family_summary
from src.audit import log_action
from src.notify import family as family_mail
from src.notify.email import build_email_sender
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def get_family_sender():
    """Injectable (tests : FakeEmailSender)."""
    return build_email_sender()


@router.get("/students/{student_id}/family-summary")
def family_summary_ep(student_id: uuid.UUID, month: Optional[str] = None, subject: Optional[str] = None,
                      ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    st = authorize_student(ctx, s, student_id)
    try:
        m = dept.parse_month(month)
    except dept.DepartmentError as e:
        raise HTTPException(status_code=400, detail=str(e))
    log_action(s, action="student.view_family_summary", school_id=st.school_id, user_id=ctx.user_id,
               resource_type="student", resource_id=st.id)
    s.commit()
    return family_summary(s, student_id, month=m, subject=subject)


@router.post("/admin/notify/family-update")
def admin_notify_family_ep(dry_run: bool = True, school_id: Optional[uuid.UUID] = None,
                           ctx: UserContext = Depends(get_context), s: Session = Depends(get_db),
                           sender=Depends(get_family_sender)):
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")
    web_base = os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")
    rep = family_mail.send_due(s, sender, web_base=web_base, dry_run=dry_run, force_school_id=school_id)
    if not dry_run:
        s.commit()
    return {**rep.as_dict(), "dry_run": dry_run, "recipients": rep.sent if dry_run else len(rep.sent)}
