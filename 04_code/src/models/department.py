"""Revue de département (refonte D1, docs/refonte/03 « 0028 », migration 0032).

`DepartmentDecision` : décision consignée par le coordinateur maths (`dept_lead`) pour un niveau
d'une école et un mois (le 1er du mois). Texte libre, rattaché si possible à une cause racine du
graphe : la revue du mois suivant s'ouvre sur l'effet de la décision (élèves bloqués par cette
racine avant / maintenant, déblocages mesurés). Ne porte aucun `student_id` (rétention : rien à
effacer par élève) ni aucun résultat par enseignant (invariant 4).
"""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import String, Date, DateTime, ForeignKey, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class DepartmentDecision(Base):
    __tablename__ = "department_decision"
    id: Mapped[uuid.UUID] = uuid_pk()
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    grade: Mapped[int] = mapped_column(Integer, index=True)
    # Point 13 (après la phase H) : une décision porte sur une matière (maths par défaut).
    subject: Mapped[str] = mapped_column(String(32), default="MATH", server_default="MATH")
    month: Mapped[date] = mapped_column(Date, index=True)          # 1er du mois
    text: Mapped[str] = mapped_column(Text)
    root_cause_competency_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("competency.id", ondelete="SET NULL"), default=None
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL"), default=None
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
