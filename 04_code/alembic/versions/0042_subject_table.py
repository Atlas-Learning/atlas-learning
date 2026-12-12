"""subject : de l'enum à une table ; matière sur classe, check-in, devoir, session (refonte F4)

La colonne `competency.subject` passe du type enum Postgres `subject` (valeur unique MATH) à un
code texte. Le type enum doit DISPARAÎTRE avant de créer la table `subject` : sous Postgres, une
table crée un type composite du même nom (même piège qu'en 0030).

Revision ID: 0042_subject_table
Revises: 0041_competency_label_digits
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0042_subject_table"
down_revision: Union[str, None] = "0041_competency_label_digits"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("classroom", "checkin", "homework", "assessment_session")


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TABLE competency ALTER COLUMN subject TYPE VARCHAR(32) USING subject::text")
        op.execute("DROP TYPE IF EXISTS subject")
    else:
        with op.batch_alter_table("competency") as batch:
            batch.alter_column("subject", existing_type=sa.Enum("MATH", name="subject"), type_=sa.String(32),
                               existing_nullable=False)
    with op.batch_alter_table("competency") as batch:
        batch.alter_column("subject", existing_type=sa.String(32), server_default="MATH", existing_nullable=False)
        batch.create_index("ix_competency_subject", ["subject"])
    subject = op.create_table(
        "subject",
        sa.Column("code", sa.String(32), primary_key=True),
        sa.Column("name_en", sa.String(), nullable=False),
        sa.Column("name_ar", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.bulk_insert(subject, [{"code": "MATH", "name_en": "Maths", "name_ar": "الرياضيات"}])
    for t in TABLES:
        with op.batch_alter_table(t) as batch:
            batch.add_column(sa.Column("subject", sa.String(32), nullable=False, server_default="MATH"))


def downgrade() -> None:
    bind = op.get_bind()
    other = bind.execute(sa.text("SELECT COUNT(*) FROM competency WHERE subject <> 'MATH'")).scalar()
    if other:
        raise RuntimeError("downgrade impossible : des compétences d'une autre matière que MATH existent")
    for t in reversed(TABLES):
        with op.batch_alter_table(t) as batch:
            batch.drop_column("subject")
    op.drop_table("subject")
    with op.batch_alter_table("competency") as batch:
        batch.drop_index("ix_competency_subject")
        batch.alter_column("subject", existing_type=sa.String(32), server_default=None, existing_nullable=False)
    if bind.dialect.name == "postgresql":
        op.execute("CREATE TYPE subject AS ENUM ('MATH')")
        op.execute("ALTER TABLE competency ALTER COLUMN subject TYPE subject USING subject::subject")
    else:
        with op.batch_alter_table("competency") as batch:
            batch.alter_column("subject", existing_type=sa.String(32), type_=sa.Enum("MATH", name="subject"),
                               existing_nullable=False)
