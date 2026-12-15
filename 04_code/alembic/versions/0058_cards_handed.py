"""school.cards_handed_at — « j'ai distribué les cartes » (première semaine)

Phase K, K5 : drapeau déclaratif de l'écran B5, sur l'espace d'un enseignant individuel.

Revision ID: 0058_cards_handed
Revises: 0057_student_card
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0058_cards_handed"
down_revision: Union[str, None] = "0057_student_card"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.add_column(sa.Column("cards_handed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.drop_column("cards_handed_at")
