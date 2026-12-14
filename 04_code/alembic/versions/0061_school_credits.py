"""school_credits — cagnotte d'école et AI Pass d'école

Phase K, K9 : une ligne du registre peut appartenir à une école (crédits d'un AI Pass d'école, pas
encore donnés à un enseignant) ; une commande peut être celle d'une école (quantité, carte ou
facture et virement, destinataire de la facture).

Revision ID: 0061_school_credits
Revises: 0060_ai_pass_order
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0061_school_credits"
down_revision: Union[str, None] = "0060_ai_pass_order"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("credit_entry") as batch:
        batch.alter_column("user_id", existing_type=sa.Uuid(), nullable=True)
        batch.add_column(sa.Column("school_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key("fk_credit_entry_school", "school", ["school_id"], ["id"], ondelete="CASCADE")
        batch.create_index("ix_credit_entry_school_id", ["school_id"])
    with op.batch_alter_table("ai_pass_order") as batch:
        batch.add_column(sa.Column("school_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"))
        batch.add_column(sa.Column("method", sa.String(12), nullable=False, server_default="card"))
        batch.add_column(sa.Column("invoice_to", sa.String(200), nullable=True))
        batch.add_column(sa.Column("tax_no", sa.String(40), nullable=True))
        batch.add_column(sa.Column("invoice_no", sa.String(24), nullable=True))
        batch.create_foreign_key("fk_ai_pass_order_school", "school", ["school_id"], ["id"], ondelete="SET NULL")
        batch.create_unique_constraint("uq_ai_pass_order_invoice_no", ["invoice_no"])
        batch.create_index("ix_ai_pass_order_school_id", ["school_id"])


def downgrade() -> None:
    with op.batch_alter_table("ai_pass_order") as batch:
        batch.drop_index("ix_ai_pass_order_school_id")
        batch.drop_constraint("uq_ai_pass_order_invoice_no", type_="unique")
        batch.drop_constraint("fk_ai_pass_order_school", type_="foreignkey")
        for col in ("invoice_no", "tax_no", "invoice_to", "method", "quantity", "school_id"):
            batch.drop_column(col)
    # Les lignes d'école n'ont pas de compte : elles ne survivent pas au retour en arrière.
    op.execute("DELETE FROM credit_entry WHERE user_id IS NULL")
    with op.batch_alter_table("credit_entry") as batch:
        batch.drop_index("ix_credit_entry_school_id")
        batch.drop_constraint("fk_credit_entry_school", type_="foreignkey")
        batch.drop_column("school_id")
        batch.alter_column("user_id", existing_type=sa.Uuid(), nullable=False)
