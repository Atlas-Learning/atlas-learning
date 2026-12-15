"""connector_assignment — distribution demandée par un assistant, et ses deux réglages

Phase J, J3 : un assistant connecté distribue un brouillon à une classe. Par défaut tout de suite ;
`app_user.connector_approval` (l'enseignant) ou `school.connector_requires_approval` (l'admin IT)
demandent une approbation dans Atlas. `connector_assignment` porte la demande et son reçu.

Revision ID: 0064_connector_assignment
Revises: 0063_assistant_connector
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0064_connector_assignment"
down_revision: Union[str, None] = "0063_assistant_connector"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.add_column(sa.Column("connector_requires_approval", sa.Boolean(), nullable=False, server_default=sa.false()))
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("connector_approval", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "connector_assignment",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("grant_id", sa.Uuid(), sa.ForeignKey("connector_grant.id", ondelete="SET NULL"), nullable=True),
        sa.Column("client_name", sa.String(80), nullable=False),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("classroom_id", sa.Uuid(), sa.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False),
        sa.Column("import_id", sa.Uuid(), sa.ForeignKey("doc_import.id", ondelete="CASCADE"), nullable=False),
        sa.Column("key", sa.String(120), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("note", sa.String(280), nullable=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("mode", sa.String(16), nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("n_items", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("item_ids", sa.JSON(), nullable=True),
        sa.Column("sequence_id", sa.Uuid(), sa.ForeignKey("teacher_sequence.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", _TS, nullable=False),
        sa.Column("decided_at", _TS, nullable=True),
        sa.UniqueConstraint("user_id", "key", name="uq_connector_assignment_user_key"),
    )
    op.create_index("ix_connector_assignment_user_id", "connector_assignment", ["user_id"])
    op.create_index("ix_connector_assignment_school_id", "connector_assignment", ["school_id"])
    op.create_index("ix_connector_assignment_import_id", "connector_assignment", ["import_id"])


def downgrade() -> None:
    op.drop_table("connector_assignment")
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("connector_approval")
    with op.batch_alter_table("school") as batch:
        batch.drop_column("connector_requires_approval")
