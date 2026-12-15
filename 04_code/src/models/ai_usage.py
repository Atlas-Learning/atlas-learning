"""Mesure des appels à l'IA (phase K, K0, décisions du 2026-12-14).

Une ligne par appel à un modèle : qui, quelle école, quelle action, quel modèle, combien de
tokens, combien de temps, réussi ou non. Sert à connaître le coût réel par action avant de fixer
les prix des crédits IA (`docs/refonte/19-enseignant-individuel-ai-pass.md`). Rien n'est débité
ici.

Jamais de contenu : ni demande, ni document, ni réponse du modèle (invariant 2 : aucune donnée
d'élève n'est envoyée à l'IA, et rien de ce qui lui est envoyé n'est recopié dans cette table).
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

# Actions mesurées. Les deux premières sont celles de l'enseignant (elles consommeront des
# crédits en K6) ; les autres sont celles du staff Atlas, mesurées mais jamais débitées.
AI_ACTIONS = ("assistant_request", "doc_read", "curriculum_import", "propose_questions", "bank_review", "other")
TEACHER_ACTIONS = ("assistant_request", "doc_read")
# `ok` : une réponse exploitable est revenue. `empty` : réponse vide. `refused` : refus du modèle.
# `truncated` : réponse coupée. `error` : tout le reste (réseau, clé, fournisseur).
AI_STATUSES = ("ok", "empty", "refused", "truncated", "error")


class AICall(Base):
    __tablename__ = "ai_call"
    id: Mapped[uuid.UUID] = uuid_pk()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    action: Mapped[str] = mapped_column(String(32), index=True)
    status: Mapped[str] = mapped_column(String(16))
    # Qui et où. `SET NULL` : la mesure survit à l'effacement d'un compte ou d'une école, sans lien.
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"),
                                                         index=True, default=None)
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("school.id", ondelete="SET NULL"),
                                                           index=True, default=None)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("organization.id", ondelete="SET NULL"), index=True, default=None)
    provider: Mapped[str] = mapped_column(String(16), default="anthropic")
    # Modèle demandé, et modèle qui a réellement servi (un repli côté fournisseur peut en changer).
    model: Mapped[Optional[str]] = mapped_column(String(64), default=None)
    served_model: Mapped[Optional[str]] = mapped_column(String(64), default=None)
    # Tokens. NULL = le fournisseur n'a rien renvoyé (appel en échec avant réponse, IA simulée).
    input_tokens: Mapped[Optional[int]] = mapped_column(Integer, default=None)
    output_tokens: Mapped[Optional[int]] = mapped_column(Integer, default=None)
    cache_read_tokens: Mapped[Optional[int]] = mapped_column(Integer, default=None)
    cache_write_tokens: Mapped[Optional[int]] = mapped_column(Integer, default=None)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    # Nombre de pièces jointes envoyées (images, documents) : sert à comparer une demande simple
    # et une demande avec document. Aucun nom de fichier.
    attachments: Mapped[int] = mapped_column(Integer, default=0)
