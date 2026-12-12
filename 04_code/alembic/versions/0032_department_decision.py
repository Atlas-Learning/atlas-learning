"""department_decision — décision consignée en revue de département (refonte D1, « 0028 » du spec)

Revision ID: 0032_department_decision
Revises: 0031_curriculum_std_reviewed
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0032_department_decision"
down_revision: Union[str, None] = "0031_curriculum_std_reviewed"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "department_decision",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), nullable=False),
        sa.Column("grade", sa.Integer(), nullable=False),
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("root_cause_competency_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["school_id"], ["school.id"], ondelete="CASCADE", name="fk_dept_decision_school"),
        sa.ForeignKeyConstraint(["root_cause_competency_id"], ["competency.id"], ondelete="SET NULL",
                                name="fk_dept_decision_root"),
        sa.ForeignKeyConstraint(["created_by"], ["app_user.id"], ondelete="SET NULL", name="fk_dept_decision_user"),
    )
    op.create_index("ix_department_decision_school_id", "department_decision", ["school_id"])
    op.create_index("ix_department_decision_grade", "department_decision", ["grade"])
    op.create_index("ix_department_decision_month", "department_decision", ["month"])


def downgrade() -> None:
    for ix in ("ix_department_decision_month", "ix_department_decision_grade", "ix_department_decision_school_id"):
        op.drop_index(ix, table_name="department_decision")
    op.drop_table("department_decision")
