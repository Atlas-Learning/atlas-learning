"""credit_entry — registre des crédits IA, en ajout seul

Phase K, K6 : forfait du mois, crédits d'un AI Pass, débits et crédits rendus. Aucun solde stocké.

Revision ID: 0059_credit_entry
Revises: 0058_cards_handed
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0059_credit_entry"
down_revision: Union[str, None] = "0058_cards_handed"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "credit_entry",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("reserve", sa.String(8), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("lot_id", sa.Uuid(), sa.ForeignKey("credit_entry.id", ondelete="CASCADE"), nullable=True),
        sa.Column("hold_id", sa.Uuid(), nullable=True),
        sa.Column("period", sa.String(7), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("key", sa.String(120), nullable=True),
        sa.Column("action", sa.String(24), nullable=True),
        sa.Column("label", sa.String(120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("key", name="uq_credit_entry_key"),
    )
    op.create_index("ix_credit_entry_user_id", "credit_entry", ["user_id"])
    op.create_index("ix_credit_entry_lot_id", "credit_entry", ["lot_id"])
    op.create_index("ix_credit_entry_hold_id", "credit_entry", ["hold_id"])
    op.create_index("ix_credit_entry_created_at", "credit_entry", ["created_at"])


def downgrade() -> None:
    for ix in ("ix_credit_entry_created_at", "ix_credit_entry_hold_id", "ix_credit_entry_lot_id", "ix_credit_entry_user_id"):
        op.drop_index(ix, table_name="credit_entry")
    op.drop_table("credit_entry")
