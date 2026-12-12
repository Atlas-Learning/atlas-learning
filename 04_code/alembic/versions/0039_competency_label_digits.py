"""competency.label_ar — chiffres occidentaux dans deux libellés du référentiel

Deux libellés arabes du référentiel des fractions s'écrivaient en chiffres arabes orientaux
(« ١/ب », « ١٠٠ »), contre la convention du produit : chiffres occidentaux 0-9 partout, comme en
classe dans le Golfe (docs/refonte/relecture-arabe.md). `scripts/seed_referentiel.py` ne
réécrit pas une compétence déjà présente : cette migration corrige les bases existantes,
`data/referentiel_fractions.json` corrige les bases neuves. Ne touche une ligne que si elle
porte encore l'ancien libellé (un libellé relu entre-temps n'est pas écrasé).

Revision ID: 0039_competency_label_digits
Revises: 0038_school_ai_import
Create Date: 2026-12-12
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0039_competency_label_digits"
down_revision: Union[str, None] = "0038_school_ai_import"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (code, ancien libellé, nouveau libellé)
_LABELS = (
    ("MATH.G3.NF.UNIT_FRACTION", "فهم الكسر الوحدوي ١/ب", "فهم الكسر الوحدوي 1/ب"),
    ("MATH.G3.NS.MULT_FACTS", "استرجاع حقائق الضرب حتى ١٠٠", "استرجاع حقائق الضرب حتى 100"),
)

_competency = sa.table(
    "competency",
    sa.column("code", sa.String),
    sa.column("label_ar", sa.String),
)


def _swap(old_index: int, new_index: int) -> None:
    for row in _LABELS:
        op.execute(
            _competency.update()
            .where(_competency.c.code == row[0])
            .where(_competency.c.label_ar == row[old_index])
            .values(label_ar=row[new_index])
        )


def upgrade() -> None:
    _swap(1, 2)


def downgrade() -> None:
    _swap(2, 1)
