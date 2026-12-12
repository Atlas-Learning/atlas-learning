"""Dépendances FastAPI partagées par `app.py` et les routeurs de `src/api/routers/`.

`get_db` et `get_context` sont les MÊMES objets partout : les tests qui posent
`app.dependency_overrides[get_db]` couvrent donc aussi les routes des routeurs.
"""
from __future__ import annotations

import uuid

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from src.db import active, make_engine
from src.models.measurement import School
from src.models.org import AppUser, Classroom
from src.rbac.auth import parse_token
from src.rbac.authz import UserContext, build_user_context

_engine = make_engine()


def get_db():
    s = Session(bind=_engine)
    try:
        yield s
    finally:
        s.close()


def get_context(authorization: str = Header(None), s: Session = Depends(get_db)) -> UserContext:
    """Résout le UserContext depuis le jeton Bearer (RBAC vérifié côté serveur)."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="jeton manquant")
    try:
        user_id = parse_token(authorization[len("Bearer "):])
    except ValueError:
        raise HTTPException(status_code=401, detail="jeton invalide")
    # Le jeton de session (TTL 1 h) peut survivre à l'offboarding : on re-vérifie l'état
    # RÉEL du compte à CHAQUE requête — soft-deleted ou désactivé (roster sync, départ,
    # droit à l'oubli) → 401 immédiat, sans attendre l'expiration (revue 2026-07-08).
    # Les jetons de purpose spécial (parent_login, admin_login, oidc_state…) ne passent
    # jamais ici : parse_token (purpose="session") les rejette déjà, et leurs endpoints
    # de login font ce même contrôle AVANT d'émettre le jeton de session.
    user = s.get(AppUser, uuid.UUID(user_id))
    if user is None or user.deleted_at is not None or not user.is_active:
        raise HTTPException(status_code=401, detail="compte inactif ou supprimé")
    return build_user_context(s, user.id)


def get_live_classroom(s: Session, classroom_id: uuid.UUID) -> Classroom:
    """Classe vivante (soft delete filtré, y compris l'école porteuse) ou 404."""
    cls = s.execute(active(Classroom).where(Classroom.id == classroom_id)).scalar_one_or_none()
    if cls is None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    if s.execute(active(School).where(School.id == cls.school_id)).scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    return cls


def get_live_school(s: Session, school_id: uuid.UUID) -> School:
    """École vivante (soft delete filtré) ou 404."""
    sch = s.execute(active(School).where(School.id == school_id)).scalar_one_or_none()
    if sch is None:
        raise HTTPException(status_code=404, detail="établissement introuvable")
    return sch
