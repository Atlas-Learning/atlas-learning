"""Retours de test 2026-12 · lot E : demandes et vues qui manquaient.

- `POST /classrooms/{id}/lesson-requests` (H38) : l'enseignant demande une mini-leçon pour une
  étape manquante sans leçon. `GET /lesson-requests` : demandes agrégées par compétence (équipe
  pédagogique Atlas). Aucune donnée d'élève.
- `POST|GET /schools/{id}/support-requests` (H43, H44) : la direction ou l'admin IT demande un
  changement à Atlas (classe, places, document, contact). `GET /console/support-requests`,
  `POST /console/support-requests/{id}/resolve` : le super admin les traite.
- `GET /it/schools/{id}/people` (H44) : élèves et enseignants de l'école, pour l'admin IT.
- `GET /classrooms/{id}/family-status` (H45) : le message mensuel aux familles est-il activé ?
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db, get_live_school
from src.api.display import student_display_name
from src.audit import log_action
from src.db import active
from src.models.audit import AuditLog
from src.models.base import utcnow
from src.models.competency import Competency
from src.models.measurement import School, Student
from src.models.org import AppUser, Classroom, Organization, ParentStudent, StudentClassroom, TeacherClassroom
from src.models.requests import SUPPORT_KINDS, LessonRequest, SupportRequest
from src.models.session import AssessmentSession
from src.notify.weekly_plan import local_now, school_schedule
from src.rbac.authz import (UserContext, can_access_classroom, can_manage_school_settings,
                            can_review_items, can_run_checkin, is_super)

router = APIRouter()


def _classroom(s: Session, cid: uuid.UUID) -> Classroom:
    c = s.get(Classroom, cid)
    if c is None or c.deleted_at is not None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    return c


# --- H38 · demander une mini-leçon ------------------------------------------------------

class LessonRequestIn(BaseModel):
    competency_id: uuid.UUID


def requested_competencies(s: Session, classroom_id: uuid.UUID) -> Dict[str, str]:
    """{competency_id: date ISO de la demande la plus récente} pour une classe."""
    out: Dict[str, str] = {}
    for r in s.execute(select(LessonRequest).where(LessonRequest.classroom_id == classroom_id)
                       .order_by(LessonRequest.created_at)).scalars():
        out[str(r.competency_id)] = r.created_at.isoformat() if r.created_at else ""
    return out


@router.post("/classrooms/{classroom_id}/lesson-requests")
def lesson_request_ep(classroom_id: uuid.UUID, body: LessonRequestIn, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_run_checkin(ctx, cls.id):
        raise HTTPException(status_code=403, detail="réservé à l'enseignant de cette classe")
    if s.get(Competency, body.competency_id) is None:
        raise HTTPException(status_code=404, detail="compétence inconnue")
    existing = s.execute(select(LessonRequest).where(LessonRequest.classroom_id == cls.id,
                                                     LessonRequest.competency_id == body.competency_id)).scalars().first()
    if existing is None:
        existing = LessonRequest(school_id=cls.school_id, classroom_id=cls.id, competency_id=body.competency_id,
                                 requested_by=ctx.user_id)
        s.add(existing)
        s.flush()
        log_action(s, action="lesson.request", school_id=cls.school_id, user_id=ctx.user_id,
                   resource_type="competency", resource_id=body.competency_id)
        s.commit()
    return {"competency_id": str(body.competency_id), "requested_at": existing.created_at.isoformat()}


@router.get("/classrooms/{classroom_id}/lesson-requests")
def lesson_requests_class_ep(classroom_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                             s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_access_classroom(ctx, cls.id, cls.school_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette classe")
    return {"requested": requested_competencies(s, cls.id)}


@router.get("/lesson-requests")
def lesson_requests_ops_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Demandes par compétence, toutes écoles : nombre de classes et d'écoles, dernière date.
    Équipe pédagogique Atlas seulement ; ni classe ni école nommée."""
    if not can_review_items(ctx):
        raise HTTPException(status_code=403, detail="rôle relecteur requis")
    rows = s.execute(select(LessonRequest.competency_id, func.count(LessonRequest.id),
                            func.count(func.distinct(LessonRequest.school_id)), func.max(LessonRequest.created_at))
                     .group_by(LessonRequest.competency_id)).all()
    comps = {c.id: c for c in s.execute(select(Competency).where(
        Competency.id.in_([r[0] for r in rows]))).scalars()} if rows else {}
    return {"requests": {str(cid): {"n_classes": int(n), "n_schools": int(ns),
                                    "last_at": last.isoformat() if last else None,
                                    "code": comps[cid].code if cid in comps else None,
                                    "label_en": comps[cid].label_en if cid in comps else None,
                                    "label_ar": comps[cid].label_ar if cid in comps else None,
                                    "grade": comps[cid].grade if cid in comps else None}
                         for cid, n, ns, last in rows}}


# --- H43, H44 · demandes à Atlas --------------------------------------------------------

class SupportRequestIn(BaseModel):
    kind: str
    message: str


def _support_payload(s: Session, r: SupportRequest, *, with_org: bool = False) -> dict:
    by = s.get(AppUser, r.created_by) if r.created_by else None
    out = {"id": str(r.id), "kind": r.kind, "message": r.message, "status": r.status,
           "created_at": r.created_at.isoformat() if r.created_at else None,
           "created_by": by.email if by else None,
           "resolved_at": r.resolved_at.isoformat() if r.resolved_at else None,
           "resolution_note": r.resolution_note,
           "school_id": str(r.school_id) if r.school_id else None}
    if with_org:
        org = s.get(Organization, r.organization_id)
        sch = s.get(School, r.school_id) if r.school_id else None
        out.update({"organization_id": str(r.organization_id), "organization_name": org.name if org else None,
                    "school_name": sch.name if sch else None})
    return out


@router.post("/schools/{school_id}/support-requests", status_code=201)
def support_request_create_ep(school_id: uuid.UUID, body: SupportRequestIn, ctx: UserContext = Depends(get_context),
                              s: Session = Depends(get_db)):
    sch = get_live_school(s, school_id)
    if not can_manage_school_settings(ctx, sch.id, sch.organization_id):
        raise HTTPException(status_code=403, detail="réservé à la direction ou à l'admin IT de l'école")
    if body.kind not in SUPPORT_KINDS:
        raise HTTPException(status_code=400, detail=f"kind : {' | '.join(SUPPORT_KINDS)}")
    msg = (body.message or "").strip()
    if not msg:
        raise HTTPException(status_code=400, detail="message requis")
    r = SupportRequest(organization_id=sch.organization_id, school_id=sch.id, kind=body.kind, message=msg[:1000],
                       created_by=ctx.user_id)
    s.add(r)
    s.flush()
    log_action(s, action="support.request", school_id=sch.id, user_id=ctx.user_id,
               resource_type="support_request", resource_id=r.id, details={"kind": body.kind})
    s.commit()
    return _support_payload(s, r)


@router.get("/schools/{school_id}/support-requests")
def support_request_list_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    sch = get_live_school(s, school_id)
    if not can_manage_school_settings(ctx, sch.id, sch.organization_id):
        raise HTTPException(status_code=403, detail="réservé à la direction ou à l'admin IT de l'école")
    rows = s.execute(select(SupportRequest).where(SupportRequest.school_id == sch.id)
                     .order_by(SupportRequest.created_at.desc())).scalars().all()
    return {"requests": [_support_payload(s, r) for r in rows]}


@router.get("/console/support-requests")
def support_console_list_ep(status: str = "open", organization_id: Optional[uuid.UUID] = None,
                            ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin")
    q = select(SupportRequest).order_by(SupportRequest.created_at.desc())
    if status != "all":
        q = q.where(SupportRequest.status == status)
    if organization_id is not None:
        q = q.where(SupportRequest.organization_id == organization_id)
    return {"requests": [_support_payload(s, r, with_org=True) for r in s.execute(q.limit(500)).scalars()]}


class ResolveIn(BaseModel):
    note: Optional[str] = None


@router.post("/console/support-requests/{request_id}/resolve")
def support_console_resolve_ep(request_id: uuid.UUID, body: ResolveIn, ctx: UserContext = Depends(get_context),
                               s: Session = Depends(get_db)):
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin")
    r = s.get(SupportRequest, request_id)
    if r is None:
        raise HTTPException(status_code=404, detail="demande introuvable")
    if not (body.note or "").strip():          # retours test 4 : l'école reçoit toujours une réponse
        raise HTTPException(status_code=422, detail="une réponse à l'école est obligatoire")
    r.status, r.resolved_by, r.resolved_at = "done", ctx.user_id, utcnow()
    r.resolution_note = (body.note or "").strip()[:500] or None
    log_action(s, action="support.resolve", school_id=r.school_id, user_id=ctx.user_id,
               resource_type="support_request", resource_id=r.id)
    s.commit()
    return _support_payload(s, r, with_org=True)


# --- H44 · élèves et enseignants (admin IT) ---------------------------------------------

def _class_order(name: str):
    """Retours test 4 : « KG2 » avant « 2A » avant « 10B » (niveau puis nom), pas l'ordre alphabétique."""
    import re as _re
    m = _re.match(r"\s*(KG|K)?\s*(\d+)", name or "", _re.I)
    if not m:
        return (99, name or "")
    return (-1 if m.group(1) else int(m.group(2)), name)


@router.get("/it/schools/{school_id}/people")
def it_people_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    sch = get_live_school(s, school_id)
    if not can_manage_school_settings(ctx, sch.id, sch.organization_id):
        raise HTTPException(status_code=403, detail="réservé à l'admin IT de l'école")
    classes = {c.id: c for c in s.execute(active(Classroom).where(Classroom.school_id == sch.id)).scalars()}
    students = s.execute(active(Student).where(Student.school_id == sch.id)).scalars().all()
    enrol: Dict[uuid.UUID, List[str]] = {}
    for sid, cid in s.execute(select(StudentClassroom.student_id, StudentClassroom.classroom_id)
                              .where(StudentClassroom.classroom_id.in_(list(classes)))).all() if classes else []:
        enrol.setdefault(sid, []).append(classes[cid].name)
    last_seen = dict(s.execute(select(AssessmentSession.student_id, func.max(AssessmentSession.started_at))
                               .where(AssessmentSession.school_id == sch.id)
                               .group_by(AssessmentSession.student_id)).all())
    st_rows = []
    for st in students:
        names = sorted(set(enrol.get(st.id, []) + ([classes[st.classroom_id].name]
                                                   if st.classroom_id in classes else [])), key=_class_order)
        seen = last_seen.get(st.id)
        st_rows.append({"student_id": str(st.id), "display_name": student_display_name(st), "code": st.external_ref,
                        "classes": names, "last_active": seen.isoformat() if seen else None,
                        "has_account": st.user_id is not None})
    st_rows.sort(key=lambda r: ([_class_order(c) for c in r["classes"][:1]], r["display_name"] or ""))
    t_rows: Dict[uuid.UUID, dict] = {}
    t_ids = set(s.execute(select(TeacherClassroom.user_id).where(
        TeacherClassroom.classroom_id.in_(list(classes)))).scalars()) if classes else set()
    t_seen = dict(s.execute(select(AuditLog.user_id, func.max(AuditLog.created_at))
                            .where(AuditLog.user_id.in_(list(t_ids))).group_by(AuditLog.user_id)).all()) if t_ids else {}
    for uid, cid in s.execute(select(TeacherClassroom.user_id, TeacherClassroom.classroom_id)
                              .where(TeacherClassroom.classroom_id.in_(list(classes)))).all() if classes else []:
        u = s.get(AppUser, uid)
        if u is None:
            continue
        la = t_seen.get(uid)
        row = t_rows.setdefault(uid, {"user_id": str(uid), "email": u.email, "classes": [],
                                      "last_active": la.isoformat() if la else None})
        row["classes"].append(classes[cid].name)
    teachers = sorted(t_rows.values(), key=lambda r: r["email"] or "")
    for r in teachers:
        r["classes"].sort(key=_class_order)
    return {"school_id": str(sch.id), "school_name": sch.name, "students": st_rows, "teachers": teachers}


# --- H45 · statut du message mensuel aux familles ---------------------------------------

def next_family_send(sch: School, now: datetime) -> date:
    """Premier créneau du message famille : le jour de semaine de l'école, dans les 7 premiers
    jours du mois (même règle que `notify.family.is_due`)."""
    sch_ = school_schedule(sch)
    today = local_now(now, sch_.timezone).date()

    def first_slot(y: int, m: int) -> date:
        d = date(y, m, 1)
        while d.weekday() != sch_.weekday:
            d += timedelta(days=1)
        return d

    cand = first_slot(today.year, today.month)
    if cand < today:
        nxt = (date(today.year, today.month, 28) + timedelta(days=4)).replace(day=1)
        cand = first_slot(nxt.year, nxt.month)
    return cand


@router.get("/classrooms/{classroom_id}/family-status")
def family_status_ep(classroom_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    cls = _classroom(s, classroom_id)
    if not can_access_classroom(ctx, cls.id, cls.school_id):
        raise HTTPException(status_code=403, detail="accès refusé à cette classe")
    sch = get_live_school(s, cls.school_id)
    enabled = bool(sch.family_mail_enabled)
    # retours test 3 : combien de familles de la classe ont un compte parent pour le lire
    ids = set(s.execute(select(StudentClassroom.student_id).where(StudentClassroom.classroom_id == cls.id)).scalars())
    ids |= set(s.execute(select(Student.id).where(Student.classroom_id == cls.id)).scalars())
    linked = (s.execute(select(func.count(func.distinct(ParentStudent.student_id)))
                        .where(ParentStudent.student_id.in_(ids))).scalar() or 0) if ids else 0
    return {"enabled": enabled, "next_send_on": next_family_send(sch, utcnow()).isoformat() if enabled else None,
            "families_linked": int(linked), "students": len(ids)}
