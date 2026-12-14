"""Demandes adressées à Atlas (retours de test 2026-12, lot E).

- `LessonRequest` (H38) : un enseignant demande une mini-leçon pour une étape manquante qui
  n'en a pas. L'équipe pédagogique Atlas voit le nombre de demandes par compétence
  (`/ops/lessons`) ; les leçons restent du contenu écrit par des humains (B3).
- `SupportRequest` (H43, H44) : la direction ou l'admin IT d'une école demande un changement
  à Atlas (classe à ajouter, places de licence, document de conformité, autre). Le super admin
  les voit dans la console et les clôt. Aucune donnée d'élève dans le message attendu ; texte
  libre court, journalisé.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

# `school` (K8) : un enseignant individuel demande Atlas pour son école (écran E3).
SUPPORT_KINDS = ("add_class", "seats", "document", "contact", "school")


class LessonRequest(Base):
    __tablename__ = "lesson_request"
    id: Mapped[uuid.UUID] = uuid_pk()
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    classroom_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("classroom.id", ondelete="CASCADE"), index=True)
    competency_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("competency.id", ondelete="CASCADE"), index=True)
    requested_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SupportRequest(Base):
    __tablename__ = "support_request"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("school.id", ondelete="CASCADE"), default=None, index=True)
    kind: Mapped[str] = mapped_column(String(16))
    message: Mapped[str] = mapped_column(String(1000))
    status: Mapped[str] = mapped_column(String(16), default="open", server_default="open")   # open | done
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    resolution_note: Mapped[Optional[str]] = mapped_column(String(500), default=None)
