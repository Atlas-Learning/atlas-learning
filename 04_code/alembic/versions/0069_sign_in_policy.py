"""organization_sign_in_policy — réglages de connexion d'une organisation (phase M, M5)

Annuaire rattaché (locataire Entra, domaines Google Workspace), moyens de connexion autorisés pour
les comptes de ses domaines, création de compte enseignant à la première connexion, lien de portail.

Revision ID: 0069_sign_in_policy
Revises: 0068_organization_sso
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0069_sign_in_policy"
down_revision: Union[str, None] = "0068_organization_sso"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "organization_sign_in_policy",
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("entra_tenant_ids", sa.JSON(), nullable=False),
        sa.Column("google_domains", sa.JSON(), nullable=False),
        sa.Column("allowed_providers", sa.JSON(), nullable=True),
        sa.Column("jit_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("jit_domains", sa.JSON(), nullable=False),
        sa.Column("jit_school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="SET NULL"), nullable=True),
        sa.Column("portal_link", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("organization_sign_in_policy")
