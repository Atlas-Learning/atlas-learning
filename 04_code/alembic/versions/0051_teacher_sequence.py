"""teacher_sequence, sequence_answer — évaluations composées par l'enseignant

Phase I, I4 : les exercices de l'enseignant, dans son ordre, assignés à sa classe. Résultats
dans le dossier de l'élève, hors de toute mesure Atlas (table de réponses séparée).

Revision ID: 0051_teacher_sequence
Revises: 0050_doc_import
Create Date: 2026-12-14
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0051_teacher_sequence"
down_revision: Union[str, None] = "0050_doc_import"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "teacher_sequence",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("school.id", ondelete="CASCADE"), nullable=False),
        sa.Column("classroom_id", sa.Uuid(), sa.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("item_ids", sa.JSON(), nullable=False),
        sa.Column("student_ids", sa.JSON(), nullable=True),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("note", sa.String(280), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_teacher_sequence_school_id", "teacher_sequence", ["school_id"])
    op.create_index("ix_teacher_sequence_classroom_id", "teacher_sequence", ["classroom_id"])
    op.create_table(
        "sequence_answer",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("sequence_id", sa.Uuid(), sa.ForeignKey("teacher_sequence.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_id", sa.Uuid(), sa.ForeignKey("student.id", ondelete="CASCADE"), nullable=False),
        sa.Column("item_id", sa.Uuid(), sa.ForeignKey("item.id", ondelete="CASCADE"), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("selected", sa.String(200), nullable=False),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("sequence_id", "student_id", "item_id", name="uq_sequence_answer"),
    )
    op.create_index("ix_sequence_answer_sequence_id", "sequence_answer", ["sequence_id"])
    op.create_index("ix_sequence_answer_student_id", "sequence_answer", ["student_id"])
    op.create_index("ix_sequence_answer_item_id", "sequence_answer", ["item_id"])


def downgrade() -> None:
    for ix in ("ix_sequence_answer_item_id", "ix_sequence_answer_student_id", "ix_sequence_answer_sequence_id"):
        op.drop_index(ix, table_name="sequence_answer")
    op.drop_table("sequence_answer")
    op.drop_index("ix_teacher_sequence_classroom_id", table_name="teacher_sequence")
    op.drop_index("ix_teacher_sequence_school_id", table_name="teacher_sequence")
    op.drop_table("teacher_sequence")
