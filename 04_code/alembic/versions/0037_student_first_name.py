"""student.first_name — prénom venu de l'IdP de l'école (refonte G0, Q26)

Rempli à la synchro roster (annuaire de l'IdP) et à la connexion OIDC (claim given_name).
Nullable : l'UI se replie sur le code élève tant qu'aucun prénom n'est connu.

Revision ID: 0037_student_first_name
Revises: 0036_school_items
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0037_student_first_name"
down_revision: Union[str, None] = "0036_school_items"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("student") as batch:
        batch.add_column(sa.Column("first_name", sa.String(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("student") as batch:
        batch.drop_column("first_name")
