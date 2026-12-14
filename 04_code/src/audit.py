"""Helper de journalisation d'audit (must-have V1 sécu).

`log_action` ajoute une entrée APPEND-ONLY à la session courante (le commit appartient
à l'appelant → l'audit s'inscrit dans la même transaction que l'action auditée).
Ne journalise JAMAIS de PII (énoncés, réponses élève) — seulement qui/quoi/quand.
"""
from __future__ import annotations

import uuid
from typing import Optional

from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.base import utcnow


def log_action(
    session: Session,
    *,
    action: str,
    school_id: Optional[uuid.UUID] = None,
    user_id: Optional[uuid.UUID] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[uuid.UUID] = None,
    details: Optional[dict] = None,
) -> AuditLog:
    # Retours test 3 : une consultation n'est notée qu'une fois (l'écran peut appeler la même vue
    # deux fois de suite : mode développement, rechargement) — même personne, même action, même
    # ressource, dans les 30 secondes. Les actions qui changent quelque chose sont toutes notées.
    if _is_view(action) and user_id is not None:
        from datetime import timedelta
        from sqlalchemy import select
        recent = session.execute(select(AuditLog).where(
            AuditLog.action == action, AuditLog.user_id == user_id,
            AuditLog.resource_id == resource_id if resource_id is not None else AuditLog.resource_id.is_(None),
            AuditLog.created_at >= utcnow() - timedelta(seconds=30)).limit(1)).scalar_one_or_none()
        if recent is not None:
            return recent
    entry = AuditLog(
        action=action, school_id=school_id, user_id=user_id,
        resource_type=resource_type, resource_id=resource_id,
        details=details or {}, created_at=utcnow(),
    )
    session.add(entry)
    return entry


def _is_view(action: str) -> bool:
    return ".view" in action or action.startswith("super.open_") or action.endswith(".read")
