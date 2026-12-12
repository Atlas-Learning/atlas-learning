"""ai_credential — clé d'API d'IA saisie dans l'interface, chiffrée au repos

Le super admin saisit et vérifie la clé du fournisseur d'IA (Anthropic) depuis l'interface,
au lieu d'une variable d'environnement. La clé est chiffrée (Fernet) avec une clé dérivée du
secret serveur ; seuls ses 4 derniers caractères sont lisibles. Portée `school` prévue pour
qu'une école branche sa propre IA plus tard (Q31).

Revision ID: 0045_ai_credential
Revises: 0044_item_origin_f6
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0045_ai_credential"
down_revision: Union[str, None] = "0044_item_origin_f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_credential",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("scope", sa.String(16), nullable=False, server_default="platform"),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=True),
        sa.Column("provider", sa.String(32), nullable=False, server_default="anthropic"),
        sa.Column("key_encrypted", sa.Text(), nullable=False),
        sa.Column("key_hint", sa.String(16), nullable=False),
        sa.Column("model", sa.String(64), nullable=True),
        sa.Column("status", sa.String(16), nullable=False, server_default="unverified"),
        sa.Column("last_error", sa.String(), nullable=True),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ai_credential_school_id", "ai_credential", ["school_id"])


def downgrade() -> None:
    op.drop_index("ix_ai_credential_school_id", table_name="ai_credential")
    op.drop_table("ai_credential")
