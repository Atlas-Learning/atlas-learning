"""user_identity, auth_session, rate_bucket — identités de connexion, sessions, limites de débit

Phase K, K1 : un compte est ancré sur l'identifiant du fournisseur (émetteur + sujet), les
sessions se renouvellent et se révoquent, les points d'entrée publics sont limités en débit.

Revision ID: 0054_identity_session
Revises: 0053_ai_call
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0054_identity_session"
down_revision: Union[str, None] = "0053_ai_call"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "user_identity",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(16), nullable=False),
        sa.Column("issuer", sa.String(255), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("email", sa.String(320), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("issuer", "subject", name="uq_user_identity_issuer_subject"),
    )
    op.create_index("ix_user_identity_user_id", "user_identity", ["user_id"])
    op.create_table(
        "auth_session",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("prev_hash", sa.String(64), nullable=True),
        sa.Column("method", sa.String(24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("idle_seconds", sa.Integer(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_reason", sa.String(24), nullable=True),
    )
    for col in ("user_id", "prev_hash", "expires_at"):
        op.create_index(f"ix_auth_session_{col}", "auth_session", [col])
    op.create_table(
        "rate_bucket",
        sa.Column("key", sa.String(160), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reset_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rate_bucket_reset_at", "rate_bucket", ["reset_at"])


def downgrade() -> None:
    op.drop_index("ix_rate_bucket_reset_at", table_name="rate_bucket")
    op.drop_table("rate_bucket")
    for col in ("expires_at", "prev_hash", "user_id"):
        op.drop_index(f"ix_auth_session_{col}", table_name="auth_session")
    op.drop_table("auth_session")
    op.drop_index("ix_user_identity_user_id", table_name="user_identity")
    op.drop_table("user_identity")
