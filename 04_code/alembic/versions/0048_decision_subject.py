"""department_decision.subject — une décision de département porte sur une matière

Point 13 (après la phase H) : maths et sciences coexistent ; la revue de département, le pack
de preuves et leurs décisions se lisent matière par matière (maths par défaut).

Revision ID: 0048_decision_subject
Revises: 0047_item_ar_provisional
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0048_decision_subject"
down_revision: Union[str, None] = "0047_item_ar_provisional"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("department_decision") as batch:
        batch.add_column(sa.Column("subject", sa.String(32), nullable=False, server_default="MATH"))


def downgrade() -> None:
    with op.batch_alter_table("department_decision") as batch:
        batch.drop_column("subject")
