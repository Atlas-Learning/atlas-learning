"""Connecteur d'assistants (phase J, J1) : clients OAuth, demandes d'autorisation, connexions.

Un assistant externe (Claude, ChatGPT, Gemini, Copilot…) agit au nom d'un enseignant, avec son
accord, et seulement sur les outils du connecteur (`docs/refonte/18-connecteur-assistants.md`).

- `oauth_client` : un client enregistré (enregistrement dynamique, RFC 7591). Client public : pas
  de secret, la preuve est le PKCE à chaque autorisation.
- `oauth_request` : une demande d'autorisation, de l'arrivée sur Atlas jusqu'à l'échange du code.
- `connector_grant` : une connexion, c'est-à-dire l'accord donné par un enseignant à un client.
  Elle porte le jeton d'accès et le jeton de renouvellement en cours.

Aucun jeton ni code n'est stocké : seulement leur empreinte (SHA-256).
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import JSON, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class OAuthClient(Base):
    __tablename__ = "oauth_client"
    id: Mapped[uuid.UUID] = uuid_pk()
    client_id: Mapped[str] = mapped_column(String(64), unique=True)
    # Nom DÉCLARÉ par le client, donc non vérifié : l'écran d'accord montre aussi l'hôte de retour.
    name: Mapped[str] = mapped_column(String(80))
    redirect_uris: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class OAuthRequest(Base):
    __tablename__ = "oauth_request"
    id: Mapped[uuid.UUID] = uuid_pk()
    # Empreinte de la référence que porte l'adresse de l'écran d'accord.
    handle_hash: Mapped[str] = mapped_column(String(64), unique=True)
    client_pk: Mapped[uuid.UUID] = mapped_column(ForeignKey("oauth_client.id", ondelete="CASCADE"), index=True)
    redirect_uri: Mapped[str] = mapped_column(String(600))
    state: Mapped[Optional[str]] = mapped_column(Text, default=None)
    code_challenge: Mapped[str] = mapped_column(String(128))
    scope: Mapped[str] = mapped_column(String(120))
    resource: Mapped[str] = mapped_column(String(400))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Rempli quand l'enseignant accepte : le code part alors vers le client, une seule fois.
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), default=None)
    code_hash: Mapped[Optional[str]] = mapped_column(String(64), unique=True, default=None)
    code_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # Connexion née de ce code : un code présenté deux fois la révoque (code volé).
    grant_id: Mapped[Optional[uuid.UUID]] = mapped_column(default=None)


class ConnectorGrant(Base):
    __tablename__ = "connector_grant"
    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    client_pk: Mapped[uuid.UUID] = mapped_column(ForeignKey("oauth_client.id", ondelete="CASCADE"), index=True)
    scope: Mapped[str] = mapped_column(String(120))
    resource: Mapped[str] = mapped_column(String(400))           # le serveur pour lequel les jetons valent
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    revoked_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
    revoked_reason: Mapped[Optional[str]] = mapped_column(String(24), default=None)   # teacher | school | off | school_off | replaced | reuse
    access_hash: Mapped[Optional[str]] = mapped_column(String(64), unique=True, default=None)
    access_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # Le jeton de renouvellement tourne ; l'ancien, présenté à nouveau, signale une copie volée.
    refresh_hash: Mapped[Optional[str]] = mapped_column(String(64), unique=True, default=None)
    prev_refresh_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, default=None)
    refresh_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
