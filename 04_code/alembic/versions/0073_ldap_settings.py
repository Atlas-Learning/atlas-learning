"""organization_sso.settings — réglages non secrets d'un annuaire LDAP / Active Directory (phase M, M9)

Base des comptes, type d'annuaire, filtre, attribut du signal « personnel », StartTLS. Le mot de
passe du compte de lecture n'est jamais ici : il part directement dans Keycloak.

Revision ID: 0073_ldap_settings
Revises: 0072_edu_providers
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0073_ldap_settings"
down_revision: Union[str, None] = "0072_edu_providers"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("organization_sso") as batch:
        batch.add_column(sa.Column("settings", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("organization_sso") as batch:
        batch.drop_column("settings")
