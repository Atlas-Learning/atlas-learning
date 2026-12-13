"""Toutes les matières des Émirats, de la maternelle à la 12e (décision du 2026-12-13) : chaque
banque est valide, couvre ses classes, donne assez de questions par compétence, est
déterministe ; l'éducation islamique passe par une relecture experte (pas de voie rapide)."""
import collections

import pytest

from src.items import review, subject_bank
from src.models.item import Item

K12 = set(range(0, 13))
EXPECTED_GRADES = {
    "MATH": K12, "ENG": K12, "ARA": K12, "ISL": K12, "SOC": K12, "ICT": K12, "PE": K12, "ART": K12,
    "SCI": set(range(0, 9)), "PHY": set(range(9, 13)), "CHE": set(range(10, 13)), "BIO": set(range(9, 13)),
    "BUS": {9, 10}, "HSC": {11, 12},
}
MIN_PER_COMPETENCY = 5


def test_every_expected_subject_has_a_bank():
    missing = sorted(set(EXPECTED_GRADES) - set(subject_bank.available_banks()))
    assert not missing, f"banques manquantes : {missing}"


@pytest.mark.parametrize("code", sorted(EXPECTED_GRADES))
def test_bank_is_valid_covers_its_grades_and_is_deterministic(code):
    if code not in subject_bank.available_banks():
        pytest.skip(f"{code} absente")
    bank = subject_bank.load_bank(code)                      # valide : options, réponses, cycles…
    items = subject_bank.generate(bank)
    grades = {c["grade"] for c in bank["competencies"]}
    assert EXPECTED_GRADES[code] <= grades, f"{code} : classes sans compétence {sorted(EXPECTED_GRADES[code] - grades)}"
    per = collections.Counter(it.competency_code for it in items)
    thin = [c["code"] for c in bank["competencies"] if per[c["code"]] < MIN_PER_COMPETENCY]
    assert not thin, f"{code} : moins de {MIN_PER_COMPETENCY} questions pour {thin}"
    keys = [it.template_key for it in items]
    assert len(keys) == len(set(keys))
    again = subject_bank.generate(subject_bank.load_bank(code))
    assert [(i.template_key, i.content_en, i.content_ar) for i in again] == \
        [(i.template_key, i.content_en, i.content_ar) for i in items]
    assert all(c.get("label_ar") and c.get("keywords_ar") for c in bank["competencies"])


def test_islamic_education_has_no_fast_path():
    if "ISL" not in subject_bank.available_banks():
        pytest.skip("ISL absente")
    assert subject_bank.subject_header("ISL").get("expert_review") is True
    it = Item(provenance={"generator": "subject_bank", "subject": "ISL"})
    assert review.expert_review_required(it)
    with pytest.raises(review.InvalidTransition):
        review.activate_with_provisional_arabic(None, it, reviewer="x")
    assert not review.expert_review_required(Item(provenance={"generator": "subject_bank", "subject": "SCI"}))
