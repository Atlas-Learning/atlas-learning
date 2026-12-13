"""Devoir maison (refonte F3, docs/refonte/04 « F3 »).

L'enseignant (ou le super admin) assigne à une classe — ou à quelques élèves — des compétences
à travailler à la maison, un nombre de questions et une échéance. L'élève le retrouve dans
« mes devoirs », sans code à 4 chiffres. Chaque élève ouvre au plus une `AssessmentSession`
liée au devoir ; ses réponses COMPTENT dans la mesure comme en classe (Q23) et portent la
source `home` (`response.source`) pour pouvoir changer la pondération plus tard sans migration.

`student_ids` (devoir ciblé) porte des identifiants d'élèves : couvert par l'effacement
(`compliance.erase_student`) et l'export.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class Homework(Base):
    __tablename__ = "homework"

    id: Mapped[uuid.UUID] = uuid_pk()
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    classroom_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("classroom.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL"), default=None
    )
    competency_ids: Mapped[list] = mapped_column(JSON)          # compétences visées (UUID en str)
    subject: Mapped[str] = mapped_column(String(32), default="MATH", server_default="MATH")  # F4
    n_questions: Mapped[int] = mapped_column(Integer)           # 3 à 20
    due_on: Mapped[date] = mapped_column(Date)
    student_ids: Mapped[Optional[list]] = mapped_column(JSON, default=None)  # None = toute la classe
    note: Mapped[Optional[str]] = mapped_column(String(280), default=None)   # consigne courte
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # Retours de test (H40) : dernière relance de l'enseignant, affichée aux élèves pas encore finis.
    reminded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
