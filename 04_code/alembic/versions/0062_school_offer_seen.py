"""app_user.school_offer_seen_at — « votre école a rejoint Atlas » : proposition déjà vue

Phase K, K11 : l'enseignant individuel dont l'école devient cliente se voit proposer de rattacher
sa classe. « Later » note qu'il l'a vue ; la proposition reste dans « Mon compte ».

Revision ID: 0062_school_offer_seen
Revises: 0061_school_credits
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0062_school_offer_seen"
down_revision: Union[str, None] = "0061_school_credits"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("school_offer_seen_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("school_offer_seen_at")
