"""Dépôts de documents par les enseignants (phase I, I3 : chaîne de dépôt).

L'enseignant dépose ce qu'il a (photo de page, PDF, Word, texte, CSV, JSON) ; la chaîne en tire
un brouillon d'exercices rattachés à la carte Atlas (aucune compétence créée par l'école), que
l'enseignant corrige puis publie dans son organisation, sans validation humaine (décisions du
2026-12-13, `docs/refonte/12-chaine-enseignant.md`).

Le document source est gardé le temps du brouillon (redécoupe d'une figure), puis effacé à la
publication ou à l'abandon : il ne quitte jamais l'organisation et n'entraîne aucun modèle.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

IMPORT_STATUSES = ("ready", "failed", "published", "discarded")


class DocImport(Base):
    __tablename__ = "doc_import"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    uploaded_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    subject: Mapped[str] = mapped_column(String(16))
    filename: Mapped[str] = mapped_column(String(200))
    mime: Mapped[str] = mapped_column(String(80))
    sha256: Mapped[str] = mapped_column(String(64))
    size: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(16))          # "structured" (CSV/JSON) | "ai"
    status: Mapped[str] = mapped_column(String(16), default="ready")
    error: Mapped[Optional[str]] = mapped_column(Text, default=None)
    draft: Mapped[Optional[list]] = mapped_column(JSON, default=None)
    source: Mapped[Optional[bytes]] = mapped_column(LargeBinary, default=None)
    n_published: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
