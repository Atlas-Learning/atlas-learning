"""Import de programmes (refonte F5) — un brouillon par import, revu puis publié.

Le super admin charge un programme (fichier JSON ou CSV, ou document lu par l'IA) pour une
matière. Rien n'entre dans le graphe tant que le brouillon n'est pas publié : `payload` garde
les compétences, prérequis et questions proposés, modifiables à la revue. À la publication,
les compétences et prérequis rejoignent le graphe ; les questions entrent dans la banque au
statut `ai_generated` (origine `import`) et suivent la machine à états (invariant 6).

Aucune donnée d'élève n'est envoyée à l'IA : seul le document importé l'est (invariant 2).
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import JSON, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

IMPORT_SOURCES = ("file", "ai")
IMPORT_STATUSES = ("draft", "published", "discarded")


class CurriculumImport(Base):
    __tablename__ = "curriculum_import"

    id: Mapped[uuid.UUID] = uuid_pk()
    subject: Mapped[str] = mapped_column(String(32), index=True)
    source: Mapped[str] = mapped_column(String(16))            # file | ai
    filename: Mapped[str] = mapped_column(String)
    status: Mapped[str] = mapped_column(String(16), default="draft", index=True)
    payload: Mapped[dict] = mapped_column(JSON)                # competencies, prerequisites, items
    ai_model: Mapped[Optional[str]] = mapped_column(String, default=None)
    summary: Mapped[Optional[dict]] = mapped_column(JSON, default=None)   # compteurs à la publication
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL"), default=None
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
