"""Pièces jointes des questions (phase I, étape 1 : figures).

Une image (PNG, JPEG, WebP) ou un SVG nettoyé, rattaché à une organisation (exercices d'école)
ou global (organisation NULL : figures des banques Atlas). Stockée en base pour l'instant
(au plus 2 Mo) ; en production, déplaçable vers le stockage objet aux Émirats sans changer l'API.
L'empreinte (sha256) évite de stocker deux fois la même image dans une organisation.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

ASSET_MIMES = ("image/png", "image/jpeg", "image/webp", "image/svg+xml")
ASSET_MAX_BYTES = 2 * 1024 * 1024


class Asset(Base):
    __tablename__ = "asset"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("organization.id", ondelete="CASCADE"), default=None, index=True)
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), default=None)
    uploaded_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    mime: Mapped[str] = mapped_column(String(32))
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    size: Mapped[int] = mapped_column(Integer)
    filename: Mapped[Optional[str]] = mapped_column(String(200), default=None)
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
