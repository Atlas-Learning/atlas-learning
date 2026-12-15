"""school.connector_results — l'école autorise le bilan agrégé pour les assistants

Phase J, J4 : un assistant connecté lit un bilan de classe (totaux, aucun nom, aucun groupe de moins
de 5). Autorisé par défaut ; l'admin IT peut le couper pour son école.

Revision ID: 0065_connector_results
Revises: 0064_connector_assignment
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0065_connector_results"
down_revision: Union[str, None] = "0064_connector_assignment"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.add_column(sa.Column("connector_results", sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.drop_column("connector_results")
