"""SCIM 2.0 : comptes poussés par l'annuaire de l'école (phase M, M6 — `docs/refonte/25-sso-ecoles.md`).

- `scim_token` : jeton propre à l'école, créé et révoqué par son IT ; seule son empreinte est gardée.
- `scim_identity` : lien entre le compte Atlas et l'identifiant de l'annuaire (`externalId`) pour
  CETTE organisation ; la ressource SCIM `User` a pour `id` l'identifiant du compte Atlas.
- `scim_group` / `scim_group_member` : groupes poussés par l'annuaire ; un groupe que l'IT a désigné
  comme « personnel » donne le rôle enseignant (jamais un rôle d'administration).
- `scim_pending` : désactivations retenues (désactivations en masse), à confirmer par l'IT.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class ScimToken(Base):
    __tablename__ = "scim_token"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    prefix: Mapped[str] = mapped_column(String(16))                 # début affichable (« scim_ab12… »)
    name: Mapped[str] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class ScimIdentity(Base):
    __tablename__ = "scim_identity"
    __table_args__ = (UniqueConstraint("organization_id", "user_id", name="uq_scim_identity_org_user"),)
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[Optional[str]] = mapped_column(String(255), index=True, default=None)
    user_type: Mapped[Optional[str]] = mapped_column(String(64), default=None)
    # rôle enseignant donné par SCIM (et donc retiré par SCIM) ; ceux de l'annuaire OneRoster ou de l'IT restent
    granted_teacher: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ScimGroup(Base):
    __tablename__ = "scim_group"
    __table_args__ = (UniqueConstraint("organization_id", "display_name", name="uq_scim_group_org_name"),)
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    display_name: Mapped[str] = mapped_column(String(255))
    external_id: Mapped[Optional[str]] = mapped_column(String(255), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ScimGroupMember(Base):
    __tablename__ = "scim_group_member"
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("scim_group.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True)


class ScimPending(Base):
    __tablename__ = "scim_pending"
    __table_args__ = (UniqueConstraint("organization_id", "user_id", name="uq_scim_pending_org_user"),)
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"))
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    reason: Mapped[str] = mapped_column(String(16), default="inactive")    # inactive | delete
    done: Mapped[bool] = mapped_column(Boolean, default=False)
