"""Résolution du compte à la connexion par un fournisseur d'identité (phase K, K1).

Avant K1, un compte se retrouvait par son e-mail : il suffisait qu'un fournisseur ANNONCE un
e-mail pour ouvrir le compte qui le portait. Chez Microsoft, cet attribut est libre : n'importe
quel locataire pouvait donc entrer dans n'importe quel compte, super admin compris.

Règle depuis K1 :

1. Le compte se retrouve par l'identité (émetteur + sujet) déjà rattachée. L'e-mail ne compte plus.
2. Première connexion par ce fournisseur : l'identité est rattachée au compte qui porte l'e-mail,
   seulement si le fournisseur GARANTIT cet e-mail (`oidc.trusted_email`). Sinon, refus.
3. Un compte déjà rattaché à une identité du même émetteur ne s'ouvre pas à une autre personne de
   cet émetteur, même avec le bon e-mail (adresse réattribuée à un nouvel arrivant).

Aucun compte n'est créé ici : l'inscription libre est K2.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.models.base import utcnow
from src.models.identity import UserIdentity
from src.models.org import AppUser
from src.rbac import oidc

# Motifs de refus, repris tels quels dans `?sso_error=` :
#   identity   : le fournisseur n'a donné aucun identifiant stable
#   unverified : l'e-mail n'est pas garanti par le fournisseur (ou absent)
#   unknown    : aucun compte actif ne porte cet e-mail
#   conflict   : le compte est déjà rattaché à une autre personne chez ce fournisseur
OK = "ok"


@dataclass(frozen=True)
class Resolution:
    user: Optional[AppUser]
    reason: str
    bound: bool = False            # vrai quand l'identité vient d'être rattachée (première fois)


def _live(s: Session, user_id) -> Optional[AppUser]:
    u = s.get(AppUser, user_id)
    return u if u is not None and u.is_active and u.deleted_at is None else None


def resolve(s: Session, provider: oidc.Provider, claims: dict, email: Optional[str] = None) -> Resolution:
    """`email` : e-mail garanti autrement que par le jeton lui-même (phase M, M5 : locataire Entra
    rattaché par l'école propriétaire du domaine). Sinon, règle du fournisseur (`trusted_email`)."""
    issuer, subject = oidc.identity_of(provider, claims)
    if not subject:
        return Resolution(None, "identity")
    ident = s.execute(select(UserIdentity).where(UserIdentity.issuer == issuer,
                                                 UserIdentity.subject == subject)).scalar_one_or_none()
    if ident is not None:
        user = _live(s, ident.user_id)
        if user is None:
            return Resolution(None, "unknown")
        ident.last_login_at = utcnow()
        return Resolution(user, OK)

    email = email or oidc.trusted_email(provider, claims)
    if not email:
        # Même réponse qu'il existe ou non un compte à cet e-mail : rien à apprendre pour un tiers.
        return Resolution(None, "unverified")
    user = s.execute(select(AppUser).where(AppUser.email == email, AppUser.deleted_at.is_(None))).scalar_one_or_none()
    if user is None or not user.is_active:
        return Resolution(None, "unknown")
    taken = s.execute(select(UserIdentity.id).where(UserIdentity.user_id == user.id,
                                                    UserIdentity.issuer == issuer).limit(1)).first()
    if taken is not None:
        return Resolution(None, "conflict")
    now = utcnow()
    try:
        with s.begin_nested():
            s.add(UserIdentity(user_id=user.id, provider=provider.key, issuer=issuer, subject=subject,
                               email=email, created_at=now, last_login_at=now))
    except IntegrityError:
        # Deux premières connexions en même temps : l'autre a gagné, on relit.
        ident = s.execute(select(UserIdentity).where(UserIdentity.issuer == issuer,
                                                     UserIdentity.subject == subject)).scalar_one_or_none()
        if ident is None or ident.user_id != user.id:
            return Resolution(None, "conflict")
        return Resolution(user, OK)
    return Resolution(user, OK, bound=True)


def identities(s: Session, user_id) -> list:
    rows = s.execute(select(UserIdentity).where(UserIdentity.user_id == user_id)
                     .order_by(UserIdentity.created_at)).scalars()
    return [{"id": str(r.id), "provider": r.provider, "email": r.email,
             "created_at": r.created_at.isoformat() if r.created_at else None,
             "last_login_at": r.last_login_at.isoformat() if r.last_login_at else None} for r in rows]


def unlink_all(s: Session, user_id) -> int:
    """Détache toutes les identités d'un compte (compte recréé chez le fournisseur) : la prochaine
    connexion repasse par la règle 2. Réservé au super admin, journalisé par l'appelant."""
    rows = list(s.execute(select(UserIdentity).where(UserIdentity.user_id == user_id)).scalars())
    for r in rows:
        s.delete(r)
    return len(rows)
