"""doc_import — dépôts de documents des enseignants (chaîne de dépôt)

Phase I, I3 : un document déposé (photo, PDF, Word, texte, CSV, JSON) devient un brouillon
d'exercices de l'organisation. Le document source est effacé à la publication ou à l'abandon.

Revision ID: 0050_doc_import
Revises: 0049_asset
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0050_doc_import"
down_revision: Union[str, None] = "0049_asset"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "doc_import",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("subject", sa.String(16), nullable=False),
        sa.Column("filename", sa.String(200), nullable=False),
        sa.Column("mime", sa.String(80), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("draft", sa.JSON(), nullable=True),
        sa.Column("source", sa.LargeBinary(), nullable=True),
        sa.Column("n_published", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_doc_import_organization_id", "doc_import", ["organization_id"])
    op.create_index("ix_doc_import_school_id", "doc_import", ["school_id"])


def downgrade() -> None:
    op.drop_index("ix_doc_import_school_id", table_name="doc_import")
    op.drop_index("ix_doc_import_organization_id", table_name="doc_import")
    op.drop_table("doc_import")
