"""Dépendances FastAPI partagées par `app.py` et les routeurs de `src/api/routers/`.

`get_db` et `get_context` sont les MÊMES objets partout : les tests qui posent
`app.dependency_overrides[get_db]` couvrent donc aussi les routes des routeurs.
"""
from __future__ import annotations

import uuid
from dataclasses import replace

from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.db import active, make_engine
from src.models.measurement import School, Student
from src.models.base import Role
from src.models.org import AppUser, Classroom, Organization, StudentClassroom
from src.rbac import connector as _cx
from src.rbac.auth import parse_token
from src.rbac.authz import UserContext, build_user_context, can_access_student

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
    token = authorization[len("Bearer "):]
    # J1 : un jeton du connecteur d'assistants ne vaut QUE pour les routes du connecteur
    # (`get_connector`). Ici, il est refusé d'emblée, quels que soient les droits de l'enseignant.
    if token.startswith((_cx.ACCESS_PREFIX, _cx.REFRESH_PREFIX)):
        raise HTTPException(status_code=403, detail="jeton de connecteur : outils du connecteur seulement")
    try:
        user_id = parse_token(token)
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
    # Phase M (M7) : déconnexion lancée par le fournisseur → jetons d'accès antérieurs refusés
    if user.tokens_not_before is not None:
        from src.models.base import ensure_utc as as_utc
        from src.rbac.auth import session_token_issued_at
        if session_token_issued_at(token) < int(as_utc(user.tokens_not_before).timestamp()):
            raise HTTPException(status_code=401, detail="session close par le fournisseur d'identité")
    return build_user_context(s, user.id)


def get_connector(authorization: str = Header(None), s: Session = Depends(get_db)) -> "_cx.Connected":
    """Appelant des routes du connecteur d'assistants (J1) : un jeton du connecteur, et rien d'autre.

    Un jeton de session y est refusé comme tout autre jeton inconnu. Le refus porte l'adresse où
    s'autoriser (RFC 9728) : c'est ainsi qu'un assistant découvre le serveur d'autorisation."""
    token = authorization[len("Bearer "):] if authorization and authorization.startswith("Bearer ") else None
    try:
        return _cx.authenticate(s, token)
    except _cx.ConnectorDenied as e:
        challenge = (f'Bearer resource_metadata="{_cx.public_base()}/.well-known/oauth-protected-resource", '
                     f'scope="{_cx.DEFAULT_SCOPE}"')
        if e.reason != "missing":
            challenge += ', error="invalid_token"'
        raise HTTPException(status_code=401, detail={"reason": e.reason}, headers={"WWW-Authenticate": challenge})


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


def authorize_student(ctx: UserContext, s: Session, student_id: uuid.UUID,
                      staff_only: bool = False) -> Student:
    """Élève vivant (école vivante) accessible à l'appelant, sinon 404 / 403."""
    # staff_only (gestion des tuteurs) : seules les branches staff de can_access_student
    # comptent — jamais le lien parent ni l'identité élève, même cumulés à un rôle staff.
    if staff_only:
        ctx = replace(ctx, child_student_ids=frozenset(), own_student_id=None)
    # Soft delete filtré (revue sécurité) : un élève supprimé — ou dont l'école est
    # supprimée — n'est plus accessible par AUCUN endpoint (sessions, vues, parent).
    st = s.execute(active(Student).where(Student.id == student_id)).scalar_one_or_none()
    if st is None:
        raise HTTPException(status_code=404, detail="élève introuvable")
    if s.execute(active(School).where(School.id == st.school_id)).scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="élève introuvable")
    # Ensemble des classes de l'élève (principale + spécialités) pour le contrôle enseignant.
    class_ids = set(s.execute(
        select(StudentClassroom.classroom_id).where(StudentClassroom.student_id == st.id)
    ).scalars())
    if st.classroom_id:
        class_ids.add(st.classroom_id)
    if not can_access_student(ctx, st.id, st.school_id, class_ids):
        raise HTTPException(status_code=403, detail="accès refusé à cet élève")
    return st


def require_it_admin_org(ctx: UserContext, s: Session) -> Organization:
    """Organisation administrée par l'admin IT appelant (une seule), sinon 403 / 400 / 404."""
    if not ctx.has(Role.IT_ADMIN, Role.SUPER_ADMIN):
        raise HTTPException(status_code=403, detail="rôle IT admin requis")
    if len(ctx.org_ids) != 1:
        raise HTTPException(status_code=400, detail="organisation non résolue")
    org = s.get(Organization, next(iter(ctx.org_ids)))
    if org is None or org.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return org


def get_email_sender():
    """Expéditeur d'e-mails, injectable (tests : FakeEmailSender ; production : fournisseur via l'env).
    Défini ici pour être le MÊME objet dans `app.py` et dans les routeurs (K3)."""
    from src.notify.email import build_email_sender
    return build_email_sender()
