"""Refonte O4 — glossaire EN → AR et contrôles automatiques détaillés de l'écran linguiste."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.items import arabic_deterministic as ad
from src.items.glossary import GLOSSARY, glossary_entries, glossary_gaps


def test_every_glossary_term_comes_from_validated_templates():
    """Aucun terme inventé : chaque forme de référence apparaît dans un gabarit arabe validé."""
    corpus = " ".join(ar for _, ar in ad._STEMS)
    for _, en, forms in GLOSSARY:
        assert any(f in corpus for f in forms), en


def test_templates_are_consistent_with_glossary():
    """Les gabarits eux-mêmes passent le contrôle (sinon le glossaire contredit la banque)."""
    for en, ar in ad._STEMS:
        sample_en, sample_ar = en.replace("{n}", "3/4"), ar.replace("{n}", "3/4")
        assert glossary_gaps({"stem": sample_en}, {"stem": sample_ar}) == [], en


def test_gap_detected_and_compound_terms_shadow_components():
    gaps = glossary_gaps({"stem": "Find the missing numerator: 1/2 = x/4"}, {"stem": "أوجد العدد الناقص: 1/2 = x/4"})
    assert gaps == [{"en": "numerator", "expected_ar": "البسط"}]
    ok = glossary_gaps({"stem": "What is the least common denominator for 1/2 and 1/3?"},
                       {"stem": "ما المقام المشترك الأصغر للكسرين 1/2 و 1/3؟"})
    assert ok == []
    assert glossary_gaps({"stem": "x"}, None) == []
    assert {e["en"] for e in glossary_entries()} >= {"numerator", "denominator", "mixed number"}
