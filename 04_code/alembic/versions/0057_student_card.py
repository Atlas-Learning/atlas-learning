"""student_card — cartes de connexion des élèves d'un enseignant individuel

Phase K, K4 : un compte par élève, sans e-mail, ouvert par un QR ou par un identifiant et un code.
Empreintes du jeton et du code, plus une copie chiffrée pour réafficher la carte.

Revision ID: 0057_student_card
Revises: 0056_email_challenge
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0057_student_card"
down_revision: Union[str, None] = "0056_email_challenge"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "student_card",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("student_id", sa.Uuid(), sa.ForeignKey("student.id", ondelete="CASCADE"), nullable=False),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("login_id", sa.String(8), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("qr_hash", sa.String(64), nullable=False),
        sa.Column("secret_enc", sa.String(), nullable=False),
        sa.Column("failed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("first_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("student_id", name="uq_student_card_student"),
        sa.UniqueConstraint("login_id", name="uq_student_card_login_id"),
        sa.UniqueConstraint("qr_hash", name="uq_student_card_qr_hash"),
    )
    op.create_index("ix_student_card_school_id", "student_card", ["school_id"])


def downgrade() -> None:
    op.drop_index("ix_student_card_school_id", table_name="student_card")
    op.drop_table("student_card")
