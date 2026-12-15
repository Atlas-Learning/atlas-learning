"""Réglages de connexion d'une organisation (phase M, M5 — `docs/refonte/25-sso-ecoles.md`).

Cas visé : une école qui gère toutes ses identités par Google Education ou Microsoft Entra ID.
- Rattachement à l'annuaire : le locataire Entra (`tid` du jeton Microsoft) et le domaine Workspace
  (`hd` du jeton Google) de l'école. Un compte de ses domaines n'entre alors que si le jeton vient de
  CET annuaire.
- Création de compte à la première connexion : non par défaut ; si oui, rôle enseignant seulement,
  pour les domaines choisis, dans l'école choisie.
- Moyens de connexion autorisés pour les comptes de ses domaines (None : tous).
- Lien de portail : une adresse à poser dans le portail de l'école, qui lance la connexion de l'école.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import List, Optional

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow


DEFAULT_ENTRA_ROLES = ("Teacher",)
DEFAULT_AFFILIATIONS = ("staff", "faculty", "employee")


class OrganizationSignInPolicy(Base):
    __tablename__ = "organization_sign_in_policy"
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"),
                                                       primary_key=True)
    entra_tenant_ids: Mapped[List[str]] = mapped_column(JSON, default=list)    # `tid` acceptés (GUID)
    google_domains: Mapped[List[str]] = mapped_column(JSON, default=list)      # `hd` acceptés
    # M8 : districts Clever (claim `district`) et tenants ClassLink (`TenantId`) de l'école
    clever_district_ids: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)
    classlink_tenant_ids: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)
    allowed_providers: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)  # None : tous
    jit_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    jit_domains: Mapped[List[str]] = mapped_column(JSON, default=list)
    # Signal « personnel » exigé pour créer un compte (élèves et personnel sur le même domaine) :
    # rôles d'application Entra (claim `roles`), valeurs d'eduPersonAffiliation (SAML, par le
    # courtier : claim `affiliation`), et domaines réservés au personnel où le domaine suffit.
    # None : valeurs par défaut (DEFAULT_ENTRA_ROLES, DEFAULT_AFFILIATIONS)
    jit_entra_roles: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)
    jit_affiliations: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)
    jit_staff_only_domains: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)
    jit_school_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("school.id", ondelete="SET NULL"), default=None)
    portal_link: Mapped[bool] = mapped_column(Boolean, default=False)
    # M6 (SCIM) : école des comptes poussés par l'annuaire, et groupes de l'annuaire qui valent
    # « personnel » (rôle enseignant). `userType` teacher/staff/faculty/employee vaut aussi.
    scim_school_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("school.id", ondelete="SET NULL"), default=None)
    scim_staff_groups: Mapped[Optional[List[str]]] = mapped_column(JSON, default=None)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
