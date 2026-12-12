"""Clés d'API d'IA saisies dans l'interface (super admin) — chiffrées au repos.

Une ligne par (portée, école, fournisseur). Aujourd'hui : portée `platform` (la clé d'Atlas,
saisie par le super admin) et fournisseur `anthropic`. La portée `school` est prévue pour
qu'une école branche sa propre IA plus tard (Q31) ; aucun écran ne l'expose encore.

La clé n'est JAMAIS renvoyée par l'API ni écrite dans un journal : seuls `key_hint` (4 derniers
caractères) et le statut de vérification le sont.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

AI_PROVIDERS = ("anthropic",)
AI_SCOPES = ("platform", "school")
AI_KEY_STATUSES = ("unverified", "valid", "invalid")


class AICredential(Base):
    __tablename__ = "ai_credential"

    id: Mapped[uuid.UUID] = uuid_pk()
    scope: Mapped[str] = mapped_column(String(16), default="platform")
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("school.id", ondelete="CASCADE"), default=None, index=True
    )
    provider: Mapped[str] = mapped_column(String(32), default="anthropic")
    key_encrypted: Mapped[str] = mapped_column(Text)
    key_hint: Mapped[str] = mapped_column(String(16))
    model: Mapped[Optional[str]] = mapped_column(String(64), default=None)
    status: Mapped[str] = mapped_column(String(16), default="unverified")
    last_error: Mapped[Optional[str]] = mapped_column(String, default=None)
    last_checked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("app_user.id", ondelete="SET NULL"), default=None
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
