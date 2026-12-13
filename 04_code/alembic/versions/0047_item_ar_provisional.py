"""item.ar_provisional — arabe provisoire des banques de matières

Décision du 2026-12-13 : les banques de matières (data/subjects/*.json) passent en mesure avec
un arabe provisoire, avant la validation du linguiste. La colonne marque ces items ; le
linguiste la remet à faux en validant ou corrigeant l'arabe.

Revision ID: 0047_item_ar_provisional
Revises: 0046_lot_e_requests
Create Date: 2026-12-13
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0047_item_ar_provisional"
down_revision: Union[str, None] = "0046_lot_e_requests"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("item") as batch:
        batch.add_column(sa.Column("ar_provisional", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("item") as batch:
        batch.drop_column("ar_provisional")
