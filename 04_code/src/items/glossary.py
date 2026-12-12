"""Glossaire EN → AR des termes mathématiques de la banque (refonte O4, écran linguiste).

Liste FERMÉE, extraite des gabarits arabes déjà proposés et validés par le linguiste
(`src/items/arabic_deterministic.py`, `_STEMS`) : aucun terme n'est inventé ici. Chaque entrée
donne les formes arabes admises (l'arabe fléchit : « عدد كسري » / « عددًا كسريًّا »).

`glossary_gaps` est un contrôle d'AIDE pour le linguiste (« termes du glossaire employés de
façon cohérente ») : il signale un terme anglais présent dans l'énoncé source dont aucune forme
arabe admise n'apparaît dans l'énoncé arabe. Ce n'est PAS un gate de validation (la fidélité
bloquante reste `arabic.ar_fidelity_errors`). [À CLARIFIER] relecture du glossaire par le linguiste.
"""
from __future__ import annotations

import re
from typing import Dict, List, Optional

# (motif anglais, terme EN affiché, formes arabes admises — la première est la forme de référence)
GLOSSARY = [
    (r"\bleast common denominator\b", "least common denominator", ["المقام المشترك الأصغر"]),
    (r"\bleast common multiple\b", "least common multiple", ["المضاعف المشترك الأصغر"]),
    (r"\bgreatest common divisor\b", "greatest common divisor", ["القاسم المشترك الأكبر"]),
    (r"\bnumerator\b", "numerator", ["البسط"]),
    (r"\bdenominator\b", "denominator", ["مقام", "المقام"]),
    (r"\bimproper fraction\b", "improper fraction", ["كسر غير فعلي"]),
    (r"\bmixed number\b", "mixed number", ["عدد كسري", "عددًا كسريًّا"]),
    (r"\b(simplest form|lowest terms|simplify)\b", "simplest form", ["أبسط صورة", "بسّط"]),
    (r"\bequivalent\b", "equivalent", ["يكافئ", "متكافئ"]),
    (r"\bfactor\b", "factor", ["عامل"]),
    (r"\bnumber line\b", "number line", ["خط أعداد"]),
    (r"\bhal(f|ves)\b", "half", ["نصف"]),
    (r"\bquarters?\b", "quarter", ["ربع"]),
]
_COMPILED = [(re.compile(p, re.IGNORECASE), en, forms) for p, en, forms in GLOSSARY]
# Les termes composés masquent leurs composants (« least common denominator » ⊃ « denominator »).
_SHADOWS = {"least common denominator": {"denominator"}}


def glossary_entries() -> List[Dict[str, object]]:
    return [{"en": en, "ar": forms[0], "ar_forms": forms} for _, en, forms in _COMPILED]


def glossary_gaps(content_en: dict, content_ar: Optional[dict]) -> List[Dict[str, str]]:
    """Termes du glossaire présents dans l'énoncé EN sans forme admise dans l'énoncé AR."""
    stem_en = (content_en or {}).get("stem") or ""
    stem_ar = (content_ar or {}).get("stem") or ""
    if not stem_en or not stem_ar:
        return []
    found = [(en, forms) for pat, en, forms in _COMPILED if pat.search(stem_en)]
    shadowed = set().union(*[_SHADOWS.get(en, set()) for en, _ in found]) if found else set()
    return [{"en": en, "expected_ar": forms[0]} for en, forms in found
            if en not in shadowed and not any(f in stem_ar for f in forms)]
