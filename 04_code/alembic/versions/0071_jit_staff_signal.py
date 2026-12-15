"""création à la première connexion : signal « personnel » exigé (phase M, M5)

Élèves et personnel sur le même domaine : un compte enseignant n'est créé que si l'annuaire de
l'école dit « personnel » (rôle d'application Entra, eduPersonAffiliation relayé par le courtier) ou
si le domaine est réservé au personnel. `app_user.created_via` marque ces comptes pour que l'IT les
voie et puisse les désactiver.

Revision ID: 0071_jit_staff_signal
Revises: 0070_global_logout
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0071_jit_staff_signal"
down_revision: Union[str, None] = "0070_global_logout"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("organization_sign_in_policy") as batch:
        batch.add_column(sa.Column("jit_entra_roles", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("jit_affiliations", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("jit_staff_only_domains", sa.JSON(), nullable=True))
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("created_via", sa.String(24), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("created_via")
    with op.batch_alter_table("organization_sign_in_policy") as batch:
        batch.drop_column("jit_staff_only_domains")
        batch.drop_column("jit_affiliations")
        batch.drop_column("jit_entra_roles")
