"""app_user.retention_warned_at — avertissement avant effacement d'un compte inactif (Q59)

Revision ID: 0075_retention_warned
Revises: 0074_scim
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0075_retention_warned"
down_revision: Union[str, None] = "0074_scim"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("retention_warned_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("retention_warned_at")
