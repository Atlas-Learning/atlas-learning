"""Étiquette affichable d'un élève (refonte G0, Q26).

Prénom venu de l'IdP de l'école quand il est connu, sinon le code élève (external_ref).
À n'utiliser que dans des réponses déjà limitées aux comptes de l'école : jamais dans les
endpoints de projection d'un check-in (invariant 5), jamais vers le moteur ni une IA."""
from typing import Optional

from src.models.measurement import Student


def student_display_name(st: Optional[Student]) -> Optional[str]:
    if st is None:
        return None
    return st.first_name or st.external_ref or None
