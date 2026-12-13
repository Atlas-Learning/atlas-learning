"""assistant_thread — conversations de l'assistant d'exercices de l'enseignant

Phase I, I6 : demande écrite, dictée ou manuscrite ; l'assistant répond par écrit et tient un
brouillon d'exercices (doc_import) relu puis publié par l'enseignant.

Revision ID: 0052_assistant_thread
Revises: 0051_teacher_sequence
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0052_assistant_thread"
down_revision: Union[str, None] = "0051_teacher_sequence"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assistant_thread",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=True),
        sa.Column("classroom_id", sa.Uuid(), sa.ForeignKey("classroom.id", ondelete="SET NULL"), nullable=True),
        sa.Column("subject", sa.String(16), nullable=False),
        sa.Column("messages", sa.JSON(), nullable=False),
        sa.Column("doc_import_id", sa.Uuid(), sa.ForeignKey("doc_import.id", ondelete="SET NULL"), nullable=True),
        sa.Column("n_turns", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    for col in ("organization_id", "school_id", "user_id"):
        op.create_index(f"ix_assistant_thread_{col}", "assistant_thread", [col])


def downgrade() -> None:
    for col in ("user_id", "school_id", "organization_id"):
        op.drop_index(f"ix_assistant_thread_{col}", table_name="assistant_thread")
    op.drop_table("assistant_thread")
