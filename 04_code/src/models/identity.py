"""Identités de connexion, sessions et limites de débit (phase K, K1, décisions du 2026-12-14).

- `user_identity` : un compte est ancré sur l'identifiant que le fournisseur donne à la personne
  (émetteur + sujet), plus jamais sur son e-mail seul. Un e-mail se change, se réattribue et, chez
  certains fournisseurs, se déclare sans preuve.
- `auth_session` : une session renouvelable et révocable. Le jeton de renouvellement n'est jamais
  stocké : seule son empreinte l'est.
- `rate_bucket` : compteurs de limitation de débit (liens envoyés, renouvellements, essais).
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow, uuid_pk


class UserIdentity(Base):
    __tablename__ = "user_identity"
    __table_args__ = (UniqueConstraint("issuer", "subject", name="uq_user_identity_issuer_subject"),)
    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(16))            # google | microsoft | uaepass | generic
    issuer: Mapped[str] = mapped_column(String(255))             # pour Microsoft, il porte le locataire
    subject: Mapped[str] = mapped_column(String(255))            # identifiant stable de la personne chez l'émetteur
    email: Mapped[Optional[str]] = mapped_column(String(320), default=None)   # tel que vu à la liaison (information)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class AuthSession(Base):
    __tablename__ = "auth_session"
    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    # Empreinte (SHA-256) du jeton de renouvellement en cours, et de celui qu'il a remplacé : un
    # ancien jeton présenté à nouveau signale un vol, la session est alors révoquée.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    prev_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, default=None)
    method: Mapped[str] = mapped_column(String(24))              # oidc:google | magic_link | dev …
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    idle_seconds: Mapped[int] = mapped_column(Integer)           # inactivité tolérée avant la fin de la session
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    revoked_reason: Mapped[Optional[str]] = mapped_column(String(24), default=None)
    # Phase M (M7) : session du fournisseur (claim `sid`) qui a ouvert celle-ci, pour la
    # déconnexion globale dans les deux sens (courtier → Atlas, Atlas → courtier)
    idp_sid: Mapped[Optional[str]] = mapped_column(String(128), index=True, default=None)


class TermsAcceptance(Base):
    """K2 : acceptation tracée d'un document (conditions, confidentialité, attestation de
    l'enseignant) dans une version donnée. Une ligne par document accepté."""
    __tablename__ = "terms_acceptance"
    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app_user.id", ondelete="CASCADE"), index=True)
    document: Mapped[str] = mapped_column(String(24))            # terms | privacy | teacher_attestation
    version: Mapped[str] = mapped_column(String(32))
    accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class EmailChallenge(Base):
    """K3 : preuve de possession d'une adresse e-mail (enseignant individuel). Un e-mail porte un
    lien et un code à 6 chiffres ; l'un OU l'autre, une seule fois, pendant 15 minutes. La base ne
    garde que les empreintes du lien et du code."""
    __tablename__ = "email_challenge"
    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String(320), index=True)
    intent: Mapped[str] = mapped_column(String(8))                       # signup | login
    accepted_version: Mapped[Optional[str]] = mapped_column(String(32), default=None)
    lang: Mapped[Optional[str]] = mapped_column(String(2), default=None)
    token_hash: Mapped[str] = mapped_column(String(64))
    code_hash: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0)            # essais de code ratés
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    consumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class RateBucket(Base):
    __tablename__ = "rate_bucket"
    key: Mapped[str] = mapped_column(String(160), primary_key=True)    # jamais un e-mail en clair : une empreinte
    count: Mapped[int] = mapped_column(Integer, default=0)
    reset_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class StudentCard(Base):
    """K4 : carte de connexion d'un élève d'un enseignant individuel (espace personnel seulement).
    Deux secrets : le jeton du QR (long, aléatoire) et le code à 6 chiffres qui accompagne
    l'identifiant. La base garde leurs empreintes, plus une copie chiffrée (`secret_enc`, Fernet,
    comme `src/imports/credentials.py`) pour que l'enseignant puisse réafficher la carte.
    « Nouvelle carte » remplace les trois valeurs : l'ancienne carte cesse de marcher aussitôt."""
    __tablename__ = "student_card"
    id: Mapped[uuid.UUID] = uuid_pk()
    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("student.id", ondelete="CASCADE"), unique=True)
    school_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("school.id", ondelete="CASCADE"), index=True)
    login_id: Mapped[str] = mapped_column(String(8), unique=True)        # « KXTP23 », affiché « KXTP-23 »
    code_hash: Mapped[str] = mapped_column(String(64))
    qr_hash: Mapped[str] = mapped_column(String(64), unique=True)
    secret_enc: Mapped[str] = mapped_column(String)                      # {"code", "qr"} chiffré
    failed: Mapped[int] = mapped_column(Integer, default=0)              # essais ratés depuis le dernier succès
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    first_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
