"""Séquences de l'enseignant (phase I, I4, décisions du 2026-12-13).

L'enseignant compose une évaluation avec SES exercices (exercices d'école), dans SON ordre, et
l'assigne à sa classe ou à quelques élèves. Les résultats comptent dans le dossier de l'élève
(visibles dans sa fiche), mais n'entrent dans AUCUNE mesure Atlas : ni maîtrise par compétence,
ni plan de la semaine, ni preuves agrégées. Les réponses vivent donc dans leur propre table,
jamais dans `response` (le moteur ne les lit pas).
"""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class TeacherSequence(Base):
    __tablename__ = "teacher_sequence"
    id: Mapped[uuid.UUID] = uuid_pk()
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    classroom_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("classroom.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    title: Mapped[str] = mapped_column(String(120))
    item_ids: Mapped[list] = mapped_column(JSON)                      # ordre de l'enseignant (UUID en str)
    student_ids: Mapped[Optional[list]] = mapped_column(JSON, default=None)  # None = toute la classe
    due_on: Mapped[Optional[date]] = mapped_column(Date, default=None)
    note: Mapped[Optional[str]] = mapped_column(String(280), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class SequenceAnswer(Base):
    __tablename__ = "sequence_answer"
    __table_args__ = (UniqueConstraint("sequence_id", "student_id", "item_id", name="uq_sequence_answer"),)
    id: Mapped[uuid.UUID] = uuid_pk()
    sequence_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("teacher_sequence.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("student.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("item.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    selected: Mapped[str] = mapped_column(String(200))
    is_correct: Mapped[bool] = mapped_column(Boolean)
    answered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
