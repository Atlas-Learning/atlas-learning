"""items d'école : auteur, partage, réponses de sortie hors mesure (refonte E1, « 0030 » du spec)

- item.owner_user_id (FK app_user SET NULL), item.share_scope (`private` | `department`) ;
- table school_item_response : réponses d'élèves aux questions de sortie, HORS MESURE (jamais
  dans `response`), effacées avec l'élève.
Downgrade : supprime la table, les items d'école (origin = school) et les deux colonnes.

Revision ID: 0036_school_items
Revises: 0035_item_status_class_use
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0036_school_items"
down_revision: Union[str, None] = "0035_item_status_class_use"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("item") as batch:
        batch.add_column(sa.Column("owner_user_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("share_scope", sa.String(), nullable=True))
        batch.create_foreign_key("fk_item_owner_user", "app_user", ["owner_user_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_item_owner_user_id", "item", ["owner_user_id"])
    op.create_table(
        "school_item_response",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column("student_id", sa.Uuid(), nullable=False),
        sa.Column("school_id", sa.Uuid(), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=True),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("selected", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE", name="fk_sir_item"),
        sa.ForeignKeyConstraint(["student_id"], ["student.id"], ondelete="CASCADE", name="fk_sir_student"),
        sa.ForeignKeyConstraint(["school_id"], ["school.id"], ondelete="CASCADE", name="fk_sir_school"),
        sa.ForeignKeyConstraint(["session_id"], ["assessment_session.id"], ondelete="SET NULL", name="fk_sir_session"),
    )
    for col in ("item_id", "student_id", "school_id", "session_id"):
        op.create_index(f"ix_school_item_response_{col}", "school_item_response", [col])


def downgrade() -> None:
    for col in ("session_id", "school_id", "student_id", "item_id"):
        op.drop_index(f"ix_school_item_response_{col}", table_name="school_item_response")
    op.drop_table("school_item_response")
    # Les items d'école n'existent pas avant 0036 (et leur statut class_use non plus).
    op.execute("DELETE FROM item WHERE origin = 'school'")
    op.drop_index("ix_item_owner_user_id", table_name="item")
    with op.batch_alter_table("item") as batch:
        batch.drop_constraint("fk_item_owner_user", type_="foreignkey")
        batch.drop_column("share_scope")
        batch.drop_column("owner_user_id")
