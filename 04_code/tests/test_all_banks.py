"""Toutes les matières des Émirats, de la maternelle à la 12e (décision du 2026-12-13) : chaque
banque est valide, couvre ses classes, donne assez de questions par compétence, est
déterministe ; l'éducation islamique passe par une relecture experte (pas de voie rapide)."""
import collections

import pytest
from sqlalchemy import select
from src.models.base import ItemStatus

from src.items import review, subject_bank
from src.models.item import Item
from src.items.subject_seed import seed_subject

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


def test_subject_without_measured_questions_offers_no_checkin_or_homework():
    """2026-12-13 : une matière sans question en mesure (éducation islamique, en attente de
    relecture qualifiée) ne propose ni check-in ni devoir ; `/me` le dit à l'écran."""
    import uuid
    from src.models.org import Classroom
    from tests.phase_d_fixtures import auth, build, teardown
    client, ids, s = build()
    try:
        seed_subject(s, "ISL")                       # chargée, mais jamais mise en mesure
        cls = s.get(Classroom, uuid.UUID(str(ids["c4a"])))
        cls.subject = "ISL"; s.commit()
        me = client.get("/me", headers=auth(ids["t4a"])).json()
        row = next(c for c in me["classrooms"] if c["id"] == str(cls.id))
        assert row["subject"] == "ISL" and row["measurable"] is False
        r = client.post(f"/classrooms/{cls.id}/checkins", json={"kind": "full"}, headers=auth(ids["t4a"]))
        assert r.status_code == 409
        hw = client.get(f"/classrooms/{cls.id}/homework", headers=auth(ids["t4a"])).json()
        assert hw["can_assign"] is False
        cls.subject = "MATH"; s.commit()             # retour aux maths : tout redevient possible
        me = client.get("/me", headers=auth(ids["t4a"])).json()
        assert next(c for c in me["classrooms"] if c["id"] == str(cls.id))["measurable"] is True
    finally:
        teardown()


def test_islamic_education_bank_refuses_batch_approval():
    """Retours test 2 : la case « approuver aussi les questions non relues par l'IA » ne doit
    jamais faire passer l'éducation islamique en lot."""
    from tests.phase_d_fixtures import auth, build, teardown
    client, ids, s = build()
    try:
        seed_subject(s, "ISL")
        r = client.post("/ops/banks/ISL/approve", json={"include_unchecked": True}, headers=auth(ids["sup"]))
        assert r.status_code == 409
        assert client.get("/ops/banks/ISL", headers=auth(ids["sup"])).json()["expert_review"] is True
        assert not any(it.status != ItemStatus.AI_GENERATED for it in s.execute(select(Item)).scalars()
                       if (it.provenance or {}).get("subject") == "ISL")
    finally:
        teardown()
