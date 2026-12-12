"""item_origin « authored » et « ai_proposed » — exercices hors maths (refonte F6)

Une question d'une matière sans gabarit déterministe est écrite par le staff Atlas
(`authored`) ou proposée par l'IA pour une compétence existante (`ai_proposed`). Aucune
table ne change. Même patron que 0024/0043 : `ALTER TYPE … ADD VALUE` hors transaction sur
Postgres, rien sur SQLite ; downgrade sans effet (Postgres ne retire pas une valeur d'enum).

Revision ID: 0044_item_origin_f6
Revises: 0043_curriculum_import
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0044_item_origin_f6"
down_revision: Union[str, None] = "0043_curriculum_import"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_VALUES = ("authored", "ai_proposed")


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return
    from alembic import context
    if context.is_offline_mode():
        op.execute("COMMIT")
        for v in _VALUES:
            op.execute(f"ALTER TYPE item_origin ADD VALUE IF NOT EXISTS '{v}'")
        return
    missing = [
        v for v in _VALUES
        if bind.exec_driver_sql(
            "SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid "
            "WHERE t.typname = 'item_origin' AND e.enumlabel = %s", (v,)
        ).first() is None
    ]
    if not missing:
        return
    op.execute("COMMIT")
    for v in missing:
        bind.exec_driver_sql(f"ALTER TYPE item_origin ADD VALUE '{v}'")


def downgrade() -> None:
    # Postgres ne retire pas une valeur d'enum ; SQLite n'a rien ajouté. Les questions déjà
    # créées gardent leur origine (le code antérieur les traite comme des items quelconques).
    pass
