"""lot E — demandes de leçon, demandes à Atlas, relance d'un devoir

Retours de test 2026-12 (lot E) : `lesson_request` (H38), `support_request` (H43, H44) et
`homework.reminded_at` (H40).

Revision ID: 0046_lot_e_requests
Revises: 0045_ai_credential
Create Date: 2026-12-13
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0046_lot_e_requests"
down_revision: Union[str, None] = "0045_ai_credential"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "lesson_request",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("classroom_id", sa.Uuid(), sa.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False),
        sa.Column("competency_id", sa.Uuid(), sa.ForeignKey("competency.id", ondelete="CASCADE"), nullable=False),
        sa.Column("requested_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for col in ("school_id", "classroom_id", "competency_id"):
        op.create_index(f"ix_lesson_request_{col}", "lesson_request", [col])
    op.create_table(
        "support_request",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=True),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("message", sa.String(1000), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="open"),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolution_note", sa.String(500), nullable=True),
    )
    op.create_index("ix_support_request_organization_id", "support_request", ["organization_id"])
    op.create_index("ix_support_request_school_id", "support_request", ["school_id"])
    with op.batch_alter_table("homework") as batch:
        batch.add_column(sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("homework") as batch:
        batch.drop_column("reminded_at")
    op.drop_index("ix_support_request_school_id", table_name="support_request")
    op.drop_index("ix_support_request_organization_id", table_name="support_request")
    op.drop_table("support_request")
    for col in ("school_id", "classroom_id", "competency_id"):
        op.drop_index(f"ix_lesson_request_{col}", table_name="lesson_request")
    op.drop_table("lesson_request")
