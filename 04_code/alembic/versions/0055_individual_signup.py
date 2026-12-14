"""terms_acceptance, app_user.first_name / lang — inscription libre d'un enseignant individuel

Phase K, K2 : l'acceptation des conditions est tracée (document, version, date) ; le compte garde
le prénom donné par le fournisseur d'identité et la langue choisie, pour l'accueil et les e-mails.

Revision ID: 0055_individual_signup
Revises: 0054_identity_session
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0055_individual_signup"
down_revision: Union[str, None] = "0054_identity_session"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "terms_acceptance",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("document", sa.String(24), nullable=False),
        sa.Column("version", sa.String(32), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_terms_acceptance_user_id", "terms_acceptance", ["user_id"])
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("first_name", sa.String(80), nullable=True))
        batch.add_column(sa.Column("lang", sa.String(2), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("lang")
        batch.drop_column("first_name")
    op.drop_index("ix_terms_acceptance_user_id", table_name="terms_acceptance")
    op.drop_table("terms_acceptance")
