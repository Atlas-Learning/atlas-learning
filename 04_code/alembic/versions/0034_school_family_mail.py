"""school.family_mail_enabled — message famille mensuel, opt-in de l'école (refonte D4)

Revision ID: 0034_school_family_mail
Revises: 0033_organization_pilot
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0034_school_family_mail"
down_revision: Union[str, None] = "0033_organization_pilot"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.add_column(sa.Column("family_mail_enabled", sa.Boolean(), nullable=False,
                                   server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.drop_column("family_mail_enabled")
