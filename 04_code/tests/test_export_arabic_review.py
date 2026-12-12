"""Tests bêta — la feuille de relecture de l'arabe recense tout le texte arabe visible.

Garde-fou : si une nouvelle source de texte arabe apparaît (ou si i18n.ts change de forme et que
l'analyse ne lit plus les clés), l'export doit le refléter au lieu de passer silencieusement.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts import export_arabic_review as ex

ROOT = Path(__file__).resolve().parents[1]


def test_every_i18n_key_is_exported_with_arabic():
    text = (ROOT / "web" / "lib" / "i18n.ts").read_text(encoding="utf-8")
    keys = re.findall(r'^\s*"([a-z0-9_.]+)":\s*\{', text, re.M)
    parsed = ex.parse_i18n(text)
    assert set(parsed) == set(keys) and len(keys) > 800
    assert all(ar.strip() for _, ar in parsed.values())


def test_export_covers_all_sources_and_writes_csv(tmp_path):
    rows = ex.collect()
    cats = {r["catégorie"] for r in rows}
    for c in ("Interface", "Gabarit d'énoncé", "Libellé de compétence", "E-mail (corps)",
              "Libellé d'alignement (vu par l'école)", "Glossaire (écran linguiste)",
              "Phrase générée (tuteur élève)", "Phrase générée (plan « parce que »)", "Nom de curriculum"):
        assert c in cats, c
    assert len({r["id"] for r in rows}) == len(rows)
    # toute ligne sans arabe est expliquée
    assert all(r["arabe"].strip() or r.get("commentaire") for r in rows)
    out = tmp_path / "r.csv"
    assert ex.write_csv(rows, out) == len(rows)
    assert out.read_bytes().startswith(b"\xef\xbb\xbf")          # BOM : Excel lit l'arabe correctement
