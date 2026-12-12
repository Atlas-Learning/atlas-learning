"""curriculum_import + item_origin « import » — import de programmes (refonte F5)

Un brouillon par import (fichier structuré ou document lu par l'IA) ; rien n'entre dans le
graphe ni dans la banque avant publication. Les questions publiées portent l'origine `import`.

`item_origin` est un TYPE ENUM natif sur Postgres → `ALTER TYPE … ADD VALUE` hors transaction
(même patron que 0024). Sur SQLite, la colonne est un VARCHAR sans contrainte : rien à faire.
Le downgrade supprime la table ; Postgres ne sait pas retirer une valeur d'enum : elle reste,
inerte (le code antérieur ne crée jamais d'item `import`). Les items déjà importés restent
dans la banque.

Revision ID: 0043_curriculum_import
Revises: 0042_subject_table
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0043_curriculum_import"
down_revision: Union[str, None] = "0042_subject_table"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_enum_value() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return
    from alembic import context
    if context.is_offline_mode():
        op.execute("COMMIT")
        op.execute("ALTER TYPE item_origin ADD VALUE IF NOT EXISTS 'import'")
        return
    exists = bind.exec_driver_sql(
        "SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid "
        "WHERE t.typname = 'item_origin' AND e.enumlabel = 'import'"
    ).first()
    if exists is None:
        op.execute("COMMIT")
        bind.exec_driver_sql("ALTER TYPE item_origin ADD VALUE 'import'")


def upgrade() -> None:
    op.create_table(
        "curriculum_import",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject", sa.String(32), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("filename", sa.String(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="draft"),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("ai_model", sa.String(), nullable=True),
        sa.Column("summary", sa.JSON(), nullable=True),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_curriculum_import_subject", "curriculum_import", ["subject"])
    op.create_index("ix_curriculum_import_status", "curriculum_import", ["status"])
    _add_enum_value()


def downgrade() -> None:
    op.drop_index("ix_curriculum_import_status", table_name="curriculum_import")
    op.drop_index("ix_curriculum_import_subject", table_name="curriculum_import")
    op.drop_table("curriculum_import")
