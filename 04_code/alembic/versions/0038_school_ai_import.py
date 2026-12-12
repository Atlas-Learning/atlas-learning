"""school.ai_import_enabled — import assisté par IA des documents de l'école (Q24, refonte G5)

Désactivé par défaut ; seul l'admin IT (ou le super admin) l'active. Ne concerne que la
transformation de documents de l'école en propositions de compétences et d'exercices, qui
passent toutes par la revue humaine et linguistique. Jamais de donnée d'élève.

Revision ID: 0038_school_ai_import
Revises: 0037_student_first_name
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0038_school_ai_import"
down_revision: Union[str, None] = "0037_student_first_name"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.add_column(sa.Column("ai_import_enabled", sa.Boolean(), nullable=False,
                                   server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.drop_column("ai_import_enabled")
