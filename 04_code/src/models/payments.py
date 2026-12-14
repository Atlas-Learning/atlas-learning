"""Achats d'AI Pass (phase K, K7). Une commande par passage en caisse ; aucune donnée de carte.

`receipt_no` : numéro du reçu, attribué au paiement, unique et croissant (« AP-2026-000001 »).
La commande payée est gardée même si le compte est supprimé (pièce comptable) : `user_id` passe
alors à NULL, l'e-mail de l'acheteur reste sur le reçu.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

ORDER_STATUSES = ("pending", "paid", "failed", "canceled")


class AIPassOrder(Base):
    __tablename__ = "ai_pass_order"
    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), index=True)
    buyer_email: Mapped[str] = mapped_column(String(320))
    product: Mapped[str] = mapped_column(String(24))
    credits: Mapped[int] = mapped_column(Integer)
    amount_minor: Mapped[int] = mapped_column(Integer)                     # en fils (centièmes de dirham)
    currency: Mapped[str] = mapped_column(String(3), default="AED")
    vat_included: Mapped[bool] = mapped_column(Boolean, default=False)
    country: Mapped[str] = mapped_column(String(2))                        # pays de résidence déclaré
    lang: Mapped[str] = mapped_column(String(2), default="en")
    # Accord de l'acheteur : mise à disposition immédiate, renonciation au droit de rétractation (CGV §6).
    waiver_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # K9 : commande d'une école (les crédits vont à sa cagnotte), par quantité, par carte ou sur facture.
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("school.id", ondelete="SET NULL"), index=True, default=None)
    quantity: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    method: Mapped[str] = mapped_column(String(12), default="card", server_default="card")       # card | invoice
    invoice_to: Mapped[Optional[str]] = mapped_column(String(200), default=None)
    tax_no: Mapped[Optional[str]] = mapped_column(String(40), default=None)
    invoice_no: Mapped[Optional[str]] = mapped_column(String(24), unique=True, default=None)
    status: Mapped[str] = mapped_column(String(12), default="pending")
    provider: Mapped[str] = mapped_column(String(16))
    provider_ref: Mapped[Optional[str]] = mapped_column(String(120), unique=True, default=None)
    receipt_no: Mapped[Optional[str]] = mapped_column(String(24), unique=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)   # fin des crédits
