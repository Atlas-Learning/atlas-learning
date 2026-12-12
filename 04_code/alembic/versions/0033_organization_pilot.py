"""organization : étape commerciale, offre, dates et critères du pilote (refonte D2/D6, Q8)

Revision ID: 0033_organization_pilot
Revises: 0032_department_decision
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0033_organization_pilot"
down_revision: Union[str, None] = "0032_department_decision"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLS = ("stage", "plan_label", "pilot_start", "pilot_end", "pilot_criteria")


def upgrade() -> None:
    with op.batch_alter_table("organization") as batch:
        batch.add_column(sa.Column("stage", sa.String(), nullable=True))
        batch.add_column(sa.Column("plan_label", sa.String(), nullable=True))
        batch.add_column(sa.Column("pilot_start", sa.Date(), nullable=True))
        batch.add_column(sa.Column("pilot_end", sa.Date(), nullable=True))
        batch.add_column(sa.Column("pilot_criteria", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("organization") as batch:
        for c in reversed(COLS):
            batch.drop_column(c)
