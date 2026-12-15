"""assistant_connector — connecteur d'assistants : réglages, clients OAuth, connexions

Phase J, J1 : un assistant externe agit au nom d'un enseignant, avec l'accord de l'admin IT de
l'école (`school.assistant_connector_enabled`, désactivé par défaut) ET de l'enseignant
(`app_user.connector_enabled_at`). Trois tables : clients enregistrés, demandes d'autorisation,
connexions (jetons en empreinte seulement).

Revision ID: 0063_assistant_connector
Revises: 0062_school_offer_seen
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0063_assistant_connector"
down_revision: Union[str, None] = "0062_school_offer_seen"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    with op.batch_alter_table("school") as batch:
        batch.add_column(sa.Column("assistant_connector_enabled", sa.Boolean(), nullable=False, server_default=sa.false()))
    with op.batch_alter_table("app_user") as batch:
        batch.add_column(sa.Column("connector_enabled_at", _TS, nullable=True))
    op.create_table(
        "oauth_client",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("client_id", sa.String(64), nullable=False, unique=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("redirect_uris", sa.JSON(), nullable=False),
        sa.Column("created_at", _TS, nullable=False),
        sa.Column("last_used_at", _TS, nullable=True),
    )
    op.create_table(
        "oauth_request",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("handle_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("client_pk", sa.Uuid(), sa.ForeignKey("oauth_client.id", ondelete="CASCADE"), nullable=False),
        sa.Column("redirect_uri", sa.String(600), nullable=False),
        sa.Column("state", sa.Text(), nullable=True),
        sa.Column("code_challenge", sa.String(128), nullable=False),
        sa.Column("scope", sa.String(120), nullable=False),
        sa.Column("resource", sa.String(400), nullable=False),
        sa.Column("created_at", _TS, nullable=False),
        sa.Column("expires_at", _TS, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=True),
        sa.Column("code_hash", sa.String(64), nullable=True, unique=True),
        sa.Column("code_expires_at", _TS, nullable=True),
        sa.Column("used_at", _TS, nullable=True),
        sa.Column("grant_id", sa.Uuid(), nullable=True),
    )
    op.create_index("ix_oauth_request_client_pk", "oauth_request", ["client_pk"])
    op.create_table(
        "connector_grant",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("client_pk", sa.Uuid(), sa.ForeignKey("oauth_client.id", ondelete="CASCADE"), nullable=False),
        sa.Column("scope", sa.String(120), nullable=False),
        sa.Column("resource", sa.String(400), nullable=False),
        sa.Column("created_at", _TS, nullable=False),
        sa.Column("last_used_at", _TS, nullable=True),
        sa.Column("revoked_at", _TS, nullable=True),
        sa.Column("revoked_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("revoked_reason", sa.String(24), nullable=True),
        sa.Column("access_hash", sa.String(64), nullable=True, unique=True),
        sa.Column("access_expires_at", _TS, nullable=True),
        sa.Column("refresh_hash", sa.String(64), nullable=True, unique=True),
        sa.Column("prev_refresh_hash", sa.String(64), nullable=True),
        sa.Column("refresh_expires_at", _TS, nullable=True),
    )
    op.create_index("ix_connector_grant_user_id", "connector_grant", ["user_id"])
    op.create_index("ix_connector_grant_client_pk", "connector_grant", ["client_pk"])
    op.create_index("ix_connector_grant_prev_refresh_hash", "connector_grant", ["prev_refresh_hash"])


def downgrade() -> None:
    op.drop_table("connector_grant")
    op.drop_table("oauth_request")
    op.drop_table("oauth_client")
    with op.batch_alter_table("app_user") as batch:
        batch.drop_column("connector_enabled_at")
    with op.batch_alter_table("school") as batch:
        batch.drop_column("assistant_connector_enabled")
