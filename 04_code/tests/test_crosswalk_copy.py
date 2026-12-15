"""La copie du pivot de correspondances dans data/ (embarquée par l'image de production) reste
identique à la source de vérité de 03_referentiel/. Après une modification de la source :
cp ../03_referentiel/crosswalk_fractions_draft.json data/"""
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / "03_referentiel" / "crosswalk_fractions_draft.json"
COPY = ROOT / "data" / "crosswalk_fractions_draft.json"


@pytest.mark.skipif(not SOURCE.exists(), reason="dépôt partiel : 03_referentiel/ absent")
def test_crosswalk_copy_matches_source():
    assert COPY.read_bytes() == SOURCE.read_bytes(), (
        "data/crosswalk_fractions_draft.json a divergé : cp ../03_referentiel/crosswalk_fractions_draft.json data/")
