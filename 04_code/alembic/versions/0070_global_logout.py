"""déconnexion globale — auth_session.idp_sid, app_user.tokens_not_before (phase M, M7)

`idp_sid` : session du fournisseur (claim `sid`) qui a ouvert la session Atlas ; sert à la fermer
quand le fournisseur l'annonce (back-channel logout) et à fermer la session du courtier quand
l'utilisateur se déconnecte d'Atlas. `tokens_not_before` : jetons d'accès émis avant cette date
refusés (déconnexion par le fournisseur).

Revision ID: 0070_global_logout
Revises: 0069_sign_in_policy
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0070_global_logout"
down_revision: Union[str, None] = "0069_sign_in_policy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("auth_session") as batch:
        batch.add_column(sa.Column("idp_sid", sa.String(128), nullable=True))
        batch.create_index("ix_auth_session_idp_sid", ["idp_sid"])
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("tokens_not_before", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("tokens_not_before")
    with op.batch_alter_table("auth_session") as batch:
        batch.drop_index("ix_auth_session_idp_sid")
        batch.drop_column("idp_sid")
