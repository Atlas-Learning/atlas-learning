"""ai_pass_order — achats d'AI Pass

Phase K, K7 : une commande par passage en caisse, son état, son reçu numéroté. Aucune donnée de carte.

Revision ID: 0060_ai_pass_order
Revises: 0059_credit_entry
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0060_ai_pass_order"
down_revision: Union[str, None] = "0059_credit_entry"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_pass_order",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("buyer_email", sa.String(320), nullable=False),
        sa.Column("product", sa.String(24), nullable=False),
        sa.Column("credits", sa.Integer(), nullable=False),
        sa.Column("amount_minor", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("vat_included", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("country", sa.String(2), nullable=False),
        sa.Column("lang", sa.String(2), nullable=False, server_default="en"),
        sa.Column("waiver_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("provider", sa.String(16), nullable=False),
        sa.Column("provider_ref", sa.String(120), nullable=True),
        sa.Column("receipt_no", sa.String(24), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("provider_ref", name="uq_ai_pass_order_provider_ref"),
        sa.UniqueConstraint("receipt_no", name="uq_ai_pass_order_receipt_no"),
    )
    op.create_index("ix_ai_pass_order_user_id", "ai_pass_order", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_ai_pass_order_user_id", table_name="ai_pass_order")
    op.drop_table("ai_pass_order")
