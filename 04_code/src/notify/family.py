"""Message famille mensuel (refonte D4) — logique pure, cron-able, opt-in de l'école.

Un cron HORAIRE (`scripts/send_family_update.py`) appelle `send_due`. Pour chaque école vivante
qui a activé l'envoi (`School.family_mail_enabled`), le message part le PREMIER jour de semaine
réglé du mois (même jour et même heure que le message « votre plan est prêt », B6), et porte sur
le mois écoulé. Chaque parent lié (ParentStudent) d'un élève vivant reçoit un e-mail par enfant.
Idempotent : journal d'audit `notify.family_update` (clé = mois + élève). Ne commit pas.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import department_service as dept
from src.api.family_service import family_summary
from src.audit import log_action
from src.models.audit import AuditLog
from src.models.base import ensure_utc, utcnow
from src.models.measurement import School, Student
from src.models.org import AppUser, ParentStudent
from src.notify.email import EmailSender
from src.notify.templates import family_update_email
from src.notify.weekly_plan import local_now, school_schedule

ACTION = "notify.family_update"


def is_due(school: School, now: datetime) -> "tuple[bool, date]":
    """(créneau atteint ?, mois résumé = mois précédant la date locale)."""
    sch = school_schedule(school)
    loc = local_now(now, sch.timezone)
    due = loc.day <= 7 and loc.weekday() == sch.weekday and loc.hour == sch.hour
    return due, dept.prev_month(date(loc.year, loc.month, 1))


def _already_sent(s: Session, parent_id: uuid.UUID, student_id: uuid.UUID, month_key: str) -> bool:
    rows = s.execute(select(AuditLog).where(AuditLog.action == ACTION, AuditLog.user_id == parent_id)
                     .order_by(AuditLog.created_at.desc()).limit(50)).scalars()
    return any((r.details or {}).get("month") == month_key and (r.details or {}).get("student_id") == str(student_id)
               for r in rows)


@dataclass
class FamilyReport:
    checked_schools: int = 0
    due_schools: List[str] = field(default_factory=list)
    sent: List[str] = field(default_factory=list)
    skipped_already: int = 0
    skipped_opt_out: int = 0

    def as_dict(self) -> dict:
        return {"checked_schools": self.checked_schools, "due_schools": self.due_schools, "sent": len(self.sent),
                "skipped_already": self.skipped_already, "skipped_opt_out": self.skipped_opt_out}


def send_for_school(s: Session, sender: EmailSender, school: School, *, month: date, web_base: str,
                    today: date, dry_run: bool = False, report: Optional[FamilyReport] = None) -> FamilyReport:
    report = report or FamilyReport()
    month_key = f"{month.year:04d}-{month.month:02d}"
    students = s.execute(select(Student).where(Student.school_id == school.id, Student.deleted_at.is_(None))
                         .order_by(Student.id)).scalars().all()
    for st in students:
        parents = s.execute(select(ParentStudent.user_id).where(ParentStudent.student_id == st.id)).scalars().all()
        if not parents:
            continue
        summary = None
        for pid in sorted(parents, key=str):
            user = s.get(AppUser, pid)
            if user is None or not user.is_active or user.deleted_at is not None:
                continue
            if _already_sent(s, pid, st.id, month_key):
                report.skipped_already += 1
                continue
            if summary is None:
                summary = family_summary(s, st.id, month=month, today=today)
            child = s.get(AppUser, st.user_id) if st.user_id else None
            label = child.email if child is not None else (st.external_ref or "your child")
            subject, html, text = family_update_email(summary, label, f"{web_base}/parent/{st.id}")
            if not dry_run:
                sender.send(to=user.email, subject=subject, html=html, text=text)
                log_action(s, action=ACTION, school_id=school.id, user_id=pid, resource_type="student",
                           resource_id=st.id, details={"month": month_key, "student_id": str(st.id)})
            report.sent.append(user.email)
    return report


def send_due(s: Session, sender: EmailSender, *, now: Optional[datetime] = None, web_base: str,
             dry_run: bool = False, force_school_id: Optional[uuid.UUID] = None) -> FamilyReport:
    """Envoie pour les écoles opt-in dont le créneau mensuel est atteint. `force_school_id` :
    envoie pour cette école quel que soit le créneau (démo, pilote) — l'opt-in reste exigé."""
    now = ensure_utc(now) or utcnow()
    report = FamilyReport()
    for school in s.execute(select(School).where(School.deleted_at.is_(None))).scalars():
        report.checked_schools += 1
        due, month = is_due(school, now)
        if force_school_id is not None:
            if school.id != force_school_id:
                continue
            due = True
        if not due:
            continue
        if not school.family_mail_enabled:
            report.skipped_opt_out += 1
            continue
        report.due_schools.append(str(school.id))
        send_for_school(s, sender, school, month=month, web_base=web_base, today=now.date(),
                        dry_run=dry_run, report=report)
    return report
