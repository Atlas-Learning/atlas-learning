"""Hiérarchie tenant + utilisateurs (Epic 6, T6.1).

organization → school → classroom → student. Users + memberships (rôle scopé).
Liens spécifiques : enseignant→classes, parent→enfants, élève→compte.
Toute donnée élève porte déjà school_id (response/ability/session). Soft delete sur
les entités importantes.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import Text, JSON, Boolean, Date, DateTime, ForeignKey, Integer, String, false
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, Role, TimestampMixin, native_enum, utcnow, uuid_pk


class Organization(Base):
    __tablename__ = "organization"
    id: Mapped[uuid.UUID] = uuid_pk()
    name: Mapped[str] = mapped_column(String)
    # Domaine Google Workspace primaire (ex. "school.edu") — clé de résolution du tenant.
    domain: Mapped[Optional[str]] = mapped_column(String, unique=True, index=True, default=None)
    external_ref: Mapped[Optional[str]] = mapped_column(String, default=None)  # Google customer id
    seats: Mapped[Optional[int]] = mapped_column(Integer, default=None)  # sièges sous licence
    # Framework curriculaire affiché aux vues de restitution (B3 ; refonte C1 : FK vers la
    # table des frameworks). NULL = vue neutre ATLAS (aucune étiquette), comportement historique.
    curriculum_framework_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("curriculum_framework.id", ondelete="SET NULL"), default=None
    )
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # Refonte D2/D6 (O1, Q8) : suivi commercial et pilote, tenus par l'équipe Atlas.
    # `stage` : demo | onboarding | pilot | licensed (chaîne, pas d'enum : liste ouverte côté ops).
    # `pilot_criteria` : liste JSON `{label, status}` avec status ∈ not_started | on_track | at_risk | met.
    stage: Mapped[Optional[str]] = mapped_column(String, default=None)
    plan_label: Mapped[Optional[str]] = mapped_column(String, default=None)
    pilot_start: Mapped[Optional[date]] = mapped_column(Date, default=None)
    pilot_end: Mapped[Optional[date]] = mapped_column(Date, default=None)
    pilot_criteria: Mapped[Optional[list]] = mapped_column(JSON, default=None)
    # F2b · console d'administration : type d'organisation (school_group | single_school |
    # district), contact support désigné et notes libres transmises au support Atlas.
    org_type: Mapped[Optional[str]] = mapped_column(String, default=None)
    support_contact: Mapped[Optional[str]] = mapped_column(String, default=None)
    notes: Mapped[Optional[str]] = mapped_column(Text, default=None)


class Classroom(Base):
    __tablename__ = "classroom"
    id: Mapped[uuid.UUID] = uuid_pk()
    school_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("school.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String)
    external_ref: Mapped[Optional[str]] = mapped_column(String, index=True, default=None)  # group id
    # Niveau (grade) de la classe — rempli par le roster quand la source l'expose (OneRoster
    # `grades`), sinon saisi en admin (PATCH /classrooms/{id}/grade). Pilote la portée du
    # `dept_lead` (dept_lead_scope). [À CLARIFIER] Year (UK) ↔ Grade : aucune conversion
    # ici (Q6 de docs/refonte/05-questions-ouvertes.md).
    grade: Mapped[Optional[int]] = mapped_column(Integer, index=True, default=None)
    # F4 : matière de la classe (code de la table `subject`).
    subject: Mapped[str] = mapped_column(String(32), default="MATH", server_default="MATH")
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class AppUser(Base, TimestampMixin):
    """Identité applicative. Auth = SSO (IdP) uniquement : plus de mot de passe ni de secret
    TOTP en base (MFA portée par l'IdP). L'identité durable est ancrée sur `external_ref`
    (id immuable de la source : IdP / annuaire de rostering), jamais l'email."""
    __tablename__ = "app_user"
    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    external_ref: Mapped[Optional[str]] = mapped_column(String, index=True, default=None)  # id IdP/annuaire
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # K2 : prénom donné par le fournisseur d'identité à l'inscription d'un enseignant individuel
    # (« Welcome, Rana »), et langue choisie (accueil, e-mails). Jamais envoyés à une IA.
    first_name: Mapped[Optional[str]] = mapped_column(String(80), default=None)
    # Phase M (M7) : jetons d'accès émis avant cette date refusés (déconnexion par le fournisseur) ;
    # les autres appareils renouvellent simplement leur jeton, leur session reste ouverte.
    tokens_not_before: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # Phase M (M5) : « jit:<fournisseur> » quand le compte a été créé à sa première connexion
    created_via: Mapped[Optional[str]] = mapped_column(String(24), default=None)
    # Q59 : avertissement envoyé avant la suppression d'un compte individuel inactif depuis 24 mois
    retention_warned_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    lang: Mapped[Optional[str]] = mapped_column(String(2), default=None)
    # K11 : l'enseignant individuel a vu la proposition « votre école a rejoint Atlas » (« Later »).
    school_offer_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # J1 : l'enseignant a activé le connecteur d'assistants pour lui-même (second des deux accords).
    connector_enabled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # J3 : l'enseignant veut approuver dans Atlas avant toute distribution demandée par son assistant.
    connector_approval: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())


class Membership(Base):
    """Rôle d'un utilisateur, scopé à une organisation et/ou une école."""
    __tablename__ = "membership"
    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[Role] = mapped_column(native_enum(Role, "role"))
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("organization.id", ondelete="CASCADE"), default=None, index=True
    )
    school_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("school.id", ondelete="CASCADE"), default=None, index=True
    )


class DeptLeadScope(Base):
    """Niveaux couverts par une membership `dept_lead`.

    Un coordinateur couvre une ou plusieurs années d'UNE école : la membership porte
    `school_id`, cette table porte les grades. Sa portée effective = les classes vivantes de
    cette école dont `Classroom.grade` est dans la liste (résolue par `build_user_context`).
    """
    __tablename__ = "dept_lead_scope"
    membership_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("membership.id", ondelete="CASCADE"), primary_key=True
    )
    grade: Mapped[int] = mapped_column(Integer, primary_key=True)


class TeacherClassroom(Base):
    """Affectation enseignant → classe."""
    __tablename__ = "teacher_classroom"
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True
    )
    classroom_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classroom.id", ondelete="CASCADE"), primary_key=True
    )


class StudentClassroom(Base):
    """Inscription élève → classe (M:N).

    Source de vérité des inscriptions : un élève peut être dans **plusieurs** classes
    (classe principale + spécialités). La « classe principale » (homeroom) reste pointée
    par `Student.classroom_id` ; cette table porte l'ensemble complet des inscriptions.
    """
    __tablename__ = "student_classroom"
    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("student.id", ondelete="CASCADE"), primary_key=True
    )
    classroom_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("classroom.id", ondelete="CASCADE"), primary_key=True
    )


class ParentStudent(Base):
    """Lien parent → enfant (lecture seule).

    `source` = autorité qui a établi le lien : "roster" (Google Classroom, miroir) ou
    "staff" (rattachement manuel par un prof/admin). Une sync Classroom ne réconcilie QUE
    les liens "roster" → elle n'efface jamais un lien "staff". Jamais auto-déclaré par le parent.
    """
    __tablename__ = "parent_student"
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True
    )
    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("student.id", ondelete="CASCADE"), primary_key=True
    )
    source: Mapped[str] = mapped_column(String, default="roster")


class TenantIntegration(Base, TimestampMixin):
    """Configuration de l'intégration d'annuaire (Google Workspace) d'une organisation.

    `status` opérationnel (pending → connected → error), pas un enum métier.
    Le secret d'accès (service account) est GLOBAL au vendeur (app Marketplace), donc
    ici on ne stocke que le ciblage : domaine, admin à impersonner, customer id.
    """
    __tablename__ = "tenant_integration"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organization.id", ondelete="CASCADE"), unique=True, index=True
    )
    provider: Mapped[str] = mapped_column(String, default="google")
    status: Mapped[str] = mapped_column(String, default="pending")
    admin_email: Mapped[Optional[str]] = mapped_column(String, default=None)  # impersonation
    customer_id: Mapped[Optional[str]] = mapped_column(String, default=None)
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    last_error: Mapped[Optional[str]] = mapped_column(String, default=None)


class RosterRun(Base):
    """Trace d'audit d'une synchronisation de rostering (must-have : preuve d'achat)."""
    __tablename__ = "roster_run"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organization.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[str] = mapped_column(String, default="ok")  # ok | error
    created_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_count: Mapped[int] = mapped_column(Integer, default=0)
    deactivated_count: Mapped[int] = mapped_column(Integer, default=0)
    pending_deactivations: Mapped[int] = mapped_column(Integer, default=0)  # retenues (garde-fou)
    error_count: Mapped[int] = mapped_column(Integer, default=0)
    summary: Mapped[Optional[str]] = mapped_column(String, default=None)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)


class OrganizationDomain(Base):
    """Phase M, M1 : domaines d'e-mail d'une organisation (un groupe scolaire peut en avoir plusieurs).

    Un domaine n'a d'effet (rattachement des enseignants individuels, orientation vers le SSO de
    l'école, inscription refusée « votre école est cliente ») qu'une fois PROUVÉ : enregistrement DNS
    TXT `_atlas-verify.<domaine>` = `atlas-verify=<jeton>`, ou ajout par le super admin Atlas, ou
    vérification d'administrateur Google Workspace à l'embarquement. Un domaine appartient à une
    seule organisation. `organization.domain` reste le domaine principal (compatibilité).
    """
    __tablename__ = "organization_domain"
    id: Mapped[uuid.UUID] = uuid_pk()
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organization.id", ondelete="CASCADE"), index=True)
    domain: Mapped[str] = mapped_column(String(253), unique=True)
    verification_token: Mapped[str] = mapped_column(String(64))
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), default=None)
    # dns | super_admin | google_admin | legacy (repris de organization.domain)
    method: Mapped[Optional[str]] = mapped_column(String(16), default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("app_user.id", ondelete="SET NULL"), default=None)
