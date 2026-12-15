"""Matières (refonte F4) — registre des matières, libellés EN/AR.

Avant F4, la matière était un enum Postgres à une valeur (`MATH`). Elle devient une table : le
super admin ajoute une matière (code, libellés), puis F5 y importe un programme. Le moteur ne
change pas (invariant 1) : il ne voit que des compétences ; la matière sert à choisir quelles
compétences une session, une classe, un check-in ou un devoir concernent.

Les colonnes `subject` des autres tables portent le CODE de la matière, sans clé étrangère
(beaucoup de tests et de scripts créent des compétences sans passer par ce registre) : l'API
valide le code à l'écriture.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, false
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, utcnow

DEFAULT_SUBJECT = "MATH"


class SubjectArea(Base):
    __tablename__ = "subject"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name_en: Mapped[str] = mapped_column(String)
    name_ar: Mapped[str] = mapped_column(String)
    # Décision du 2026-12-15 : matière masquée aux écoles (aucune classe, pas proposée aux enseignants
    # individuels) ; l'équipe Atlas la voit toujours. Éducation islamique au lancement.
    hidden: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


DEFAULT_NAMES = {"name_en": "Maths", "name_ar": "الرياضيات"}


def subject_names(s, code: str):
    """Libellés EN/AR d'une matière ; les maths existent toujours (bases de test sans registre)."""
    row = s.get(SubjectArea, code)
    if row is not None:
        return {"name_en": row.name_en, "name_ar": row.name_ar}
    if code == DEFAULT_SUBJECT:
        return dict(DEFAULT_NAMES)
    return None


def is_hidden(s, code: str) -> bool:
    row = s.get(SubjectArea, (code or "").upper())
    return bool(row is not None and row.hidden)


def all_subjects(s):
    """Matières connues, maths en tête : [(code, name_en, name_ar)]."""
    from sqlalchemy import select
    rows = {r.code: r for r in s.execute(select(SubjectArea)).scalars()}
    out = [(DEFAULT_SUBJECT, *(subject_names(s, DEFAULT_SUBJECT).values()))]
    for code in sorted(rows):
        if code != DEFAULT_SUBJECT:
            out.append((code, rows[code].name_en, rows[code].name_ar))
    return out
