"""organization : type, notes et contact support — console d'administration (F2b)

Revision ID: 0039_org_console_fields
Revises: 0038_school_ai_import
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0039_org_console_fields"
down_revision: Union[str, None] = "0038_school_ai_import"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("organization") as batch:
        batch.add_column(sa.Column("org_type", sa.String(), nullable=True))
        batch.add_column(sa.Column("support_contact", sa.String(), nullable=True))
        batch.add_column(sa.Column("notes", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("organization") as batch:
        batch.drop_column("notes")
        batch.drop_column("support_contact")
        batch.drop_column("org_type")
