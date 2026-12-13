"""Repères de programme pour les enseignants (2026-12-13) : « dans le programme des Émirats, cette
compétence se travaille en classe 4, au 1er trimestre ».

Source : `data/subjects/<CODE>.curriculum.json` et `data/referentiel_fractions.curriculum.json`,
produits hors runtime par `scripts/align_bank_gcc.py` depuis le dataset GCC K-12. Couche
d'affichage seulement (invariant 1) : le moteur ne lit jamais ces repères.

Seuls la classe et le trimestre sont montrés, jamais les titres de leçons des sources tierces
(droits). Les repères sont INDICATIFS : alignement automatique par mots-clés, à vérifier sur le
manuel ; l'écran le dit.
"""
from __future__ import annotations

import json
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Dict, Optional

DATA = Path(__file__).resolve().parents[2] / "data"

PROGRAMMES = {
    "AE": ("UAE Ministry of Education curriculum", "منهج وزارة التربية والتعليم الإماراتية"),
    "SA": ("Saudi national curriculum", "المنهج الوطني السعودي"),
    "QA": ("Qatar national curriculum", "المنهج الوطني القطري"),
    "KW": ("Kuwait national curriculum", "المنهج الوطني الكويتي"),
    "OM": ("Oman national curriculum", "المنهج الوطني العُماني"),
    "BH": ("Bahrain national curriculum", "المنهج الوطني البحريني"),
}


@lru_cache(maxsize=1)
def _all() -> Dict[str, dict]:
    out: Dict[str, dict] = {}
    files = sorted((DATA / "subjects").glob("*.curriculum.json")) + [DATA / "referentiel_fractions.curriculum.json"]
    for p in files:
        if p.exists():
            out.update(json.loads(p.read_text(encoding="utf-8")).get("competencies") or {})
    return out


def mark(code: str, country: Optional[str]) -> Optional[dict]:
    """Repère d'une compétence dans le programme du pays de l'école, ou None."""
    if not country or country.upper() not in PROGRAMMES:
        return None
    refs = ((_all().get(code) or {}).get("countries") or {}).get(country.upper()) or []
    ref = next((r for r in refs if r.get("grade") is not None), None)
    if ref is None:
        return None
    en, ar = PROGRAMMES[country.upper()]
    return {"country": country.upper(), "programme_en": en, "programme_ar": ar,
            "grade": int(ref["grade"]), "term": ref.get("term"), "indicative": True}


def current_term(today: Optional[date] = None, country: Optional[str] = None) -> int:
    """Trimestre scolaire en cours. Calendrier par défaut des écoles du Golfe : septembre–décembre
    = 1, janvier–mars = 2, avril–juillet = 3 (août compte pour la rentrée).
    [À CLARIFIER] calendrier exact par pays et par école (dates de l'année scolaire)."""
    m = (today or date.today()).month
    return 1 if m >= 8 else (2 if m <= 3 else 3)


def with_now(m: Optional[dict], class_grade: Optional[int], today: Optional[date] = None) -> Optional[dict]:
    """Ajoute `this_term` : la compétence se travaille dans la classe ET au trimestre en cours."""
    if m is None:
        return None
    t = current_term(today, m["country"])
    return dict(m, this_term=bool(m.get("term") == t and class_grade is not None and m["grade"] == class_grade),
                current_term=t)
