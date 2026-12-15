"""SCIM 2.0 : jetons, liens avec l'annuaire, groupes, désactivations retenues (phase M, M6)

Revision ID: 0074_scim
Revises: 0073_ldap_settings
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0074_scim"
down_revision: Union[str, None] = "0073_ldap_settings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "scim_token",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("prefix", sa.String(16), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("token_hash", name="uq_scim_token_token_hash"),
    )
    op.create_index("ix_scim_token_organization_id", "scim_token", ["organization_id"])
    op.create_table(
        "scim_identity",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("external_id", sa.String(255), nullable=True),
        sa.Column("user_type", sa.String(64), nullable=True),
        sa.Column("granted_teacher", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "user_id", name="uq_scim_identity_org_user"),
    )
    op.create_index("ix_scim_identity_organization_id", "scim_identity", ["organization_id"])
    op.create_index("ix_scim_identity_user_id", "scim_identity", ["user_id"])
    op.create_index("ix_scim_identity_external_id", "scim_identity", ["external_id"])
    op.create_table(
        "scim_group",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("display_name", sa.String(255), nullable=False),
        sa.Column("external_id", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "display_name", name="uq_scim_group_org_name"),
    )
    op.create_index("ix_scim_group_organization_id", "scim_group", ["organization_id"])
    op.create_table(
        "scim_group_member",
        sa.Column("group_id", sa.Uuid(), sa.ForeignKey("scim_group.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_table(
        "scim_pending",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.String(16), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.UniqueConstraint("organization_id", "user_id", name="uq_scim_pending_org_user"),
    )
    op.create_index("ix_scim_pending_organization_id", "scim_pending", ["organization_id"])
    with op.batch_alter_table("organization_sign_in_policy") as batch:
        batch.add_column(sa.Column("scim_school_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("scim_staff_groups", sa.JSON(), nullable=True))
        batch.create_foreign_key("fk_sip_scim_school", "school", ["scim_school_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    with op.batch_alter_table("organization_sign_in_policy") as batch:
        batch.drop_constraint("fk_sip_scim_school", type_="foreignkey")
        batch.drop_column("scim_staff_groups")
        batch.drop_column("scim_school_id")
    op.drop_index("ix_scim_pending_organization_id", table_name="scim_pending")
    op.drop_table("scim_pending")
    op.drop_table("scim_group_member")
    op.drop_index("ix_scim_group_organization_id", table_name="scim_group")
    op.drop_table("scim_group")
    op.drop_index("ix_scim_identity_external_id", table_name="scim_identity")
    op.drop_index("ix_scim_identity_user_id", table_name="scim_identity")
    op.drop_index("ix_scim_identity_organization_id", table_name="scim_identity")
    op.drop_table("scim_identity")
    op.drop_index("ix_scim_token_organization_id", table_name="scim_token")
    op.drop_table("scim_token")
