"""item_status : valeur class_use — item d'école en usage de classe (refonte E1)

Même patron que 0024_role_content_reviewer : sur Postgres `item_status` est un TYPE ENUM natif →
`ALTER TYPE ... ADD VALUE` hors transaction, protégé par un garde d'existence. SQLite : no-op.
Downgrade no-op documenté (Postgres ne retire pas une valeur d'enum) ; 0036 supprime les items
d'école au downgrade, donc aucune ligne ne garde cette valeur.

Revision ID: 0035_item_status_class_use
Revises: 0034_school_family_mail
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0035_item_status_class_use"
down_revision: Union[str, None] = "0034_school_family_mail"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_VALUES = ("class_use",)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return
    from alembic import context
    if context.is_offline_mode():
        op.execute("COMMIT")
        for v in _VALUES:
            op.execute(f"ALTER TYPE item_status ADD VALUE IF NOT EXISTS '{v}'")
        return
    missing = [
        v for v in _VALUES
        if bind.exec_driver_sql(
            "SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid "
            "WHERE t.typname = 'item_status' AND e.enumlabel = %s", (v,)
        ).first() is None
    ]
    if not missing:
        return
    op.execute("COMMIT")
    for v in missing:
        bind.exec_driver_sql(f"ALTER TYPE item_status ADD VALUE '{v}'")


def downgrade() -> None:
    # Postgres ne permet pas de retirer une valeur d'enum : no-op assumé (cf. 0024).
    pass
