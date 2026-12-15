"""subject.hidden — une matière peut être masquée aux écoles (éducation islamique au lancement)

Décision du 2026-12-15 : l'éducation islamique est masquée tant qu'une personne qualifiée n'a pas
relu sa banque. Masquée : aucune classe ne peut la prendre, elle n'est pas proposée aux enseignants
individuels ; l'équipe Atlas la voit toujours (relecture) et le super admin la rend visible.

Revision ID: 0067_subject_hidden
Revises: 0066_organization_domain
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0067_subject_hidden"
down_revision: Union[str, None] = "0066_organization_domain"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("subject") as batch:
        batch.add_column(sa.Column("hidden", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute(sa.text("UPDATE subject SET hidden = :t WHERE code = 'ISL'").bindparams(t=True))


def downgrade() -> None:
    with op.batch_alter_table("subject") as batch:
        batch.drop_column("hidden")
