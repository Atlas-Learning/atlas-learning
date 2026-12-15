"""Registre des crédits IA (phase K, K6). En AJOUT SEUL : aucune ligne n'est modifiée ni
supprimée, aucun solde n'est stocké. Le solde se recalcule depuis les lignes, lot par lot.

- `grant` : forfait du mois (réserve `monthly`), valable jusqu'à la fin du mois, heure des Émirats.
- `purchase` : crédits d'un AI Pass (réserve `pass`, K7), valables 12 mois.
- `debit` : crédits pris sur un lot (`lot_id`) au moment où l'appel part ; montant négatif.
- `release` : les mêmes crédits rendus au lot quand l'appel n'a rien donné ; montant positif.
- `transfer_out` / `transfer_in` (K9, école) : crédits retirés d'un lot (d'un enseignant, ou de la
  cagnotte de l'école) et le lot qu'ils forment chez l'enseignant qui les reçoit, même réserve et
  même fin de validité. `label` : qui a fait le mouvement.

`hold_id` réunit les lignes d'un même appel (un débit peut porter sur deux lots). `key` est unique :
il rend la recharge du mois et chaque débit impossibles à écrire deux fois.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

KINDS = ("grant", "purchase", "debit", "release", "transfer_out", "transfer_in")
RESERVES = ("monthly", "pass")


class CreditEntry(Base):
    __tablename__ = "credit_entry"
    id: Mapped[uuid.UUID] = uuid_pk()
    # Un compte, OU une école (K9 : crédits d'un AI Pass d'école pas encore donnés à un enseignant).
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True, default=None)
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True, default=None)
    kind: Mapped[str] = mapped_column(String(12))
    reserve: Mapped[str] = mapped_column(String(8))
    amount: Mapped[int] = mapped_column(Integer)
    lot_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("credit_entry.id", ondelete="CASCADE"),
                                                         default=None, index=True)
    hold_id: Mapped[Optional[uuid.UUID]] = mapped_column(default=None, index=True)
    period: Mapped[Optional[str]] = mapped_column(String(7), default=None)          # « 2026-12 » (forfait)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    key: Mapped[Optional[str]] = mapped_column(String(120), unique=True, default=None)
    action: Mapped[Optional[str]] = mapped_column(String(24), default=None)         # assistant_request | doc_read
    # Ce que l'enseignant relit dans son historique : début de sa demande ou nom de son fichier.
    # Visible de lui seul ; jamais envoyé ailleurs ; effacé avec son compte.
    label: Mapped[Optional[str]] = mapped_column(String(120), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
