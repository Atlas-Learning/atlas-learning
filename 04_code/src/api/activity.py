"""Mesures d'usage : Monthly Active Users et Quarterly Active Users (Q18, tranché le 2026-12-12).

Une seule définition pour tous les écrans (direction, groupe, ops) :
- **MAU** : actifs sur les 30 derniers jours ; **QAU** : actifs sur les 90 derniers jours.
- **Enseignant actif** : enseignant d'une classe de l'école qui a ouvert un check-in OU dont une
  action est journalisée (audit : plan marqué fait, membres corrigés, vues…) dans la fenêtre.
- **Élève actif** : élève vivant qui a répondu à au moins une question dans la fenêtre.
- **Classe active** : au moins un check-in ouvert dans la fenêtre (même découpage 30 / 90 jours).

Usage seulement, jamais de résultat (invariant 4) : ce sont des comptes, par école au plus fin
pour les enseignants (jamais « qui » est actif côté direction).
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import Dict, Iterable, List, Optional, Set

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.base import CheckInStatus, ensure_utc, utcnow
from src.models.checkin import CheckIn
from src.models.measurement import Response, Student
from src.models.org import Classroom, TeacherClassroom

MONTH_DAYS = 30
QUARTER_DAYS = 90


def _windows(now: datetime):
    return now - timedelta(days=MONTH_DAYS), now - timedelta(days=QUARTER_DAYS)


def class_last_checkin(s: Session, class_ids: Iterable[uuid.UUID]) -> Dict[uuid.UUID, datetime]:
    ids = list(class_ids)
    last: Dict[uuid.UUID, datetime] = {}
    if not ids:
        return last
    for c in s.execute(select(CheckIn).where(CheckIn.classroom_id.in_(ids),
                                             CheckIn.status != CheckInStatus.SCHEDULED)).scalars():
        at = ensure_utc(c.opened_at)
        if at and (c.classroom_id not in last or at > last[c.classroom_id]):
            last[c.classroom_id] = at
    return last


def class_activity(s: Session, class_ids: Iterable[uuid.UUID], *, now: Optional[datetime] = None) -> Dict[str, Set[uuid.UUID]]:
    """{"month": classes actives sur 30 jours, "quarter": sur 90 jours}."""
    now = ensure_utc(now) or utcnow()
    m, q = _windows(now)
    last = class_last_checkin(s, class_ids)
    return {"month": {cid for cid, at in last.items() if m <= at <= now},
            "quarter": {cid for cid, at in last.items() if q <= at <= now}}


def active_users(s: Session, school_ids: Iterable[uuid.UUID], *, now: Optional[datetime] = None) -> dict:
    """MAU / QAU enseignants et élèves d'un ensemble d'écoles."""
    now = ensure_utc(now) or utcnow()
    m, q = _windows(now)
    sids = list(school_ids)
    empty = {"mau": 0, "qau": 0, "total": 0}
    if not sids:
        return {"teachers": dict(empty), "students": dict(empty)}
    class_ids = list(s.execute(select(Classroom.id).where(Classroom.school_id.in_(sids),
                                                          Classroom.deleted_at.is_(None))).scalars())
    teachers: Set[uuid.UUID] = set(s.execute(select(TeacherClassroom.user_id).where(
        TeacherClassroom.classroom_id.in_(class_ids))).scalars()) if class_ids else set()
    last_t: Dict[uuid.UUID, datetime] = {}

    def seen(uid, at):
        at = ensure_utc(at)
        if uid in teachers and at is not None and at <= now and (uid not in last_t or at > last_t[uid]):
            last_t[uid] = at
    if teachers:
        for c in s.execute(select(CheckIn.created_by, CheckIn.opened_at).where(
                CheckIn.school_id.in_(sids), CheckIn.status != CheckInStatus.SCHEDULED,
                CheckIn.created_by.in_(list(teachers)))).all():
            seen(*c)
        for uid, at in s.execute(select(AuditLog.user_id, AuditLog.created_at).where(
                AuditLog.user_id.in_(list(teachers)), AuditLog.created_at >= q)).all():
            seen(uid, at)
    students = set(s.execute(select(Student.id).where(Student.school_id.in_(sids),
                                                      Student.deleted_at.is_(None))).scalars())
    last_s: Dict[uuid.UUID, datetime] = {}
    if students:
        for sid, at in s.execute(select(Response.student_id, Response.created_at).where(
                Response.school_id.in_(sids))).all():
            at = ensure_utc(at)
            if sid in students and at is not None and at <= now and (sid not in last_s or at > last_s[sid]):
                last_s[sid] = at

    def counts(last: Dict[uuid.UUID, datetime], total: int) -> dict:
        return {"mau": sum(1 for at in last.values() if at >= m),
                "qau": sum(1 for at in last.values() if at >= q), "total": total}
    return {"teachers": counts(last_t, len(teachers)), "students": counts(last_s, len(students)),
            "windows": {"month_days": MONTH_DAYS, "quarter_days": QUARTER_DAYS}}
