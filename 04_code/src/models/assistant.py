"""Assistant d'exercices de l'enseignant (phase I, I6, décisions du 2026-12-13).

Une conversation ÉCRITE : l'enseignant tape, dicte ou écrit à la main sa demande (« voici la page
42, fais 10 questions pour ma 4B, plus faciles ») ; l'assistant répond par écrit et tient à jour
un brouillon d'exercices, relu et publié comme un dépôt de document (`doc_import`, I3). Pas de voix
d'IA : la dictée n'est qu'un moyen de saisie.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class AssistantThread(Base):
    __tablename__ = "assistant_thread"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    classroom_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("classroom.id", ondelete="SET NULL"), default=None)
    subject: Mapped[str] = mapped_column(String(16))
    messages: Mapped[list] = mapped_column(JSON, default=list)      # [{role, text, at, attachment?, via?}]
    doc_import_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("doc_import.id", ondelete="SET NULL"),
                                                               default=None)
    n_turns: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
