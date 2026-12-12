"""homework, assessment_session.homework_id, response.source — devoirs maison (refonte F3, Q23)

Revision ID: 0040_homework
Revises: 0039_org_console_fields
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0040_homework"
down_revision: Union[str, None] = "0039_org_console_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "homework",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("classroom_id", sa.Uuid(), sa.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("competency_ids", sa.JSON(), nullable=False),
        sa.Column("n_questions", sa.Integer(), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("student_ids", sa.JSON(), nullable=True),
        sa.Column("note", sa.String(280), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_homework_school_id", "homework", ["school_id"])
    op.create_index("ix_homework_classroom_id", "homework", ["classroom_id"])
    with op.batch_alter_table("assessment_session") as batch:
        batch.add_column(sa.Column("homework_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key("fk_assessment_session_homework", "homework", ["homework_id"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_assessment_session_homework_id", ["homework_id"])
    with op.batch_alter_table("response") as batch:
        batch.add_column(sa.Column("source", sa.String(8), nullable=False, server_default="class"))


def downgrade() -> None:
    with op.batch_alter_table("response") as batch:
        batch.drop_column("source")
    with op.batch_alter_table("assessment_session") as batch:
        batch.drop_index("ix_assessment_session_homework_id")
        batch.drop_constraint("fk_assessment_session_homework", type_="foreignkey")
        batch.drop_column("homework_id")
    op.drop_index("ix_homework_classroom_id", table_name="homework")
    op.drop_index("ix_homework_school_id", table_name="homework")
    op.drop_table("homework")
