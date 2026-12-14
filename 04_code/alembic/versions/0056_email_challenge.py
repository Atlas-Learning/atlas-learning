"""email_challenge — lien magique et code à 6 chiffres de l'enseignant individuel

Phase K, K3 : preuve de possession d'une adresse e-mail (inscription et connexion). Une ligne par
e-mail envoyé ; seules les empreintes du lien et du code sont gardées.

Revision ID: 0056_email_challenge
Revises: 0055_individual_signup
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0056_email_challenge"
down_revision: Union[str, None] = "0055_individual_signup"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "email_challenge",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("intent", sa.String(8), nullable=False),
        sa.Column("accepted_version", sa.String(32), nullable=True),
        sa.Column("lang", sa.String(2), nullable=True),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_email_challenge_email", "email_challenge", ["email"])
    op.create_index("ix_email_challenge_expires_at", "email_challenge", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_email_challenge_expires_at", table_name="email_challenge")
    op.drop_index("ix_email_challenge_email", table_name="email_challenge")
    op.drop_table("email_challenge")
