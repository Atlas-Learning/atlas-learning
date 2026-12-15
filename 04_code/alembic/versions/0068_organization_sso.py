"""organization_sso — SSO propre à une école, branché sur le courtier Keycloak (phase M, M3)

L'admin IT déclare le fournisseur d'identité de son école (SAML ou OIDC). Atlas le crée dans
Keycloak, l'IT l'essaie avec son propre compte, puis l'active : alors seulement le domaine est
orienté vers ce fournisseur. Aucun secret n'est gardé ici (le secret OIDC part dans Keycloak).

Revision ID: 0068_organization_sso
Revises: 0067_subject_hidden
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0068_organization_sso"
down_revision: Union[str, None] = "0067_subject_hidden"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "organization_sso",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("protocol", sa.String(8), nullable=False),
        sa.Column("idp_alias", sa.String(64), nullable=False),
        sa.Column("domain", sa.String(253), nullable=False),
        sa.Column("source_url", sa.String(1024), nullable=True),
        sa.Column("client_id", sa.String(255), nullable=True),
        sa.Column("status", sa.String(8), nullable=False, server_default="draft"),
        sa.Column("tested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("tested_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("activated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.UniqueConstraint("idp_alias", name="uq_organization_sso_idp_alias"),
    )
    op.create_index("ix_organization_sso_organization_id", "organization_sso", ["organization_id"])


def downgrade() -> None:
    op.drop_index("ix_organization_sso_organization_id", table_name="organization_sso")
    op.drop_table("organization_sso")
