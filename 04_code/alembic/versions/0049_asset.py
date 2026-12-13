"""asset — pièces jointes des questions (figures)

Phase I, étape 1 : une question peut porter une image (énoncé ou option). Image ou SVG nettoyé,
rattaché à une organisation (exercices d'école) ou global (banques Atlas), dédoublonné par sha256.

Revision ID: 0049_asset
Revises: 0048_decision_subject
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0049_asset"
down_revision: Union[str, None] = "0048_decision_subject"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "asset",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=True),
        sa.Column("uploaded_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("mime", sa.String(32), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("filename", sa.String(200), nullable=True),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_asset_organization_id", "asset", ["organization_id"])
    op.create_index("ix_asset_sha256", "asset", ["sha256"])


def downgrade() -> None:
    op.drop_index("ix_asset_sha256", table_name="asset")
    op.drop_index("ix_asset_organization_id", table_name="asset")
    op.drop_table("asset")
