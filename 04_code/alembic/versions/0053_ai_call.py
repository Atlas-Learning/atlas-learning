"""ai_call — mesure des appels à l'IA (qui, quelle action, quel modèle, combien de tokens)

Phase K, K0 : une ligne par appel, sans aucun contenu. Sert à connaître le coût réel par action
avant de fixer les prix des crédits IA. Rien n'est débité.

Revision ID: 0053_ai_call
Revises: 0052_assistant_thread
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0053_ai_call"
down_revision: Union[str, None] = "0052_assistant_thread"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_INDEXED = ("created_at", "action", "user_id", "school_id", "organization_id")


def upgrade() -> None:
    op.create_table(
        "ai_call",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("action", sa.String(32), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="SET NULL"), nullable=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="SET NULL"), nullable=True),
        sa.Column("provider", sa.String(16), nullable=False, server_default="anthropic"),
        sa.Column("model", sa.String(64), nullable=True),
        sa.Column("served_model", sa.String(64), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("cache_read_tokens", sa.Integer(), nullable=True),
        sa.Column("cache_write_tokens", sa.Integer(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("attachments", sa.Integer(), nullable=False, server_default="0"),
    )
    for col in _INDEXED:
        op.create_index(f"ix_ai_call_{col}", "ai_call", [col])


def downgrade() -> None:
    for col in reversed(_INDEXED):
        op.drop_index(f"ix_ai_call_{col}", table_name="ai_call")
    op.drop_table("ai_call")
