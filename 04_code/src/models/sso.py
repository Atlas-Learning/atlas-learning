"""SSO propre à une école, branché sur le courtier Keycloak (phase M, M3 — `docs/refonte/25-sso-ecoles.md`).

L'admin IT de l'école (ou le super admin) déclare son fournisseur d'identité : SAML 2.0 (URL ou
fichier de métadonnées) ou OIDC (URL de découverte, identifiant et secret du client). Atlas crée le
fournisseur dans Keycloak, l'IT l'essaie avec son propre compte, puis l'active : seulement alors le
domaine est orienté vers ce fournisseur et la page de connexion d'Atlas propose le SSO de l'école.

Aucun secret n'est gardé ici : le secret du client OIDC part directement dans Keycloak.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import JSON, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk

SSO_STATUSES = ("draft", "tested", "active")


class OrganizationSSO(Base):
    __tablename__ = "organization_sso"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    protocol: Mapped[str] = mapped_column(String(8))                 # saml | oidc
    idp_alias: Mapped[str] = mapped_column(String(64), unique=True)  # alias du fournisseur dans Keycloak
    domain: Mapped[str] = mapped_column(String(253))                 # domaine prouvé orienté vers ce fournisseur
    source_url: Mapped[Optional[str]] = mapped_column(String(1024), default=None)  # métadonnées SAML ou découverte OIDC
    client_id: Mapped[Optional[str]] = mapped_column(String(255), default=None)    # OIDC seulement
    status: Mapped[str] = mapped_column(String(8), default="draft")  # draft | tested | active
    tested_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    tested_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    activated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    last_error: Mapped[Optional[str]] = mapped_column(String(200), default=None)   # dernier essai refusé (raison)
    # M9 (annuaire LDAP) : réglages non secrets (base des comptes, type d'annuaire, filtre…). Pour un
    # annuaire, `source_url` est l'adresse du serveur et `client_id` le compte de lecture (DN).
    settings: Mapped[Optional[dict]] = mapped_column(JSON, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
