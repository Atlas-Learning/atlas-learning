"""Banques de matières (décision du 2026-12-13) : génération déterministe, chargement
idempotent, voie rapide de revue avec arabe provisoire, évaluateur IA, accès réservé."""
import json

import pytest

from src.imports import ai
from src.items import review, subject_bank
from src.items.subject_seed import seed_subject
from src.models.base import AnswerFormat, ItemStatus
from src.models.competency import Competency
from src.models.item import Item
from tests.phase_d_fixtures import auth, build, teardown


def test_science_bank_is_valid_and_deterministic():
    bank = subject_bank.load_bank("SCI")
    a, b = subject_bank.generate(bank), subject_bank.generate(bank)
    assert [x.content_en for x in a] == [x.content_en for x in b]
    assert len(bank["competencies"]) >= 40 and len(a) >= 250
    keys = [x.template_key for x in a]
    assert len(keys) == len(set(keys))
    covered = {x.competency_code for x in a}
    assert covered == {c["code"] for c in bank["competencies"]}
    for x in a:
        assert x.answer_format == AnswerFormat.MCQ
        assert x.content_en["options"].count(x.content_en["answer"]) == 1
        assert x.content_ar["options"].index(x.content_ar["answer"]) == x.content_en["options"].index(x.content_en["answer"])


def test_bank_validation_rejects_cycles_and_missing_arabic():
    bank = subject_bank.load_bank("SCI")
    bad = json.loads(json.dumps(bank))
    bad["prerequisites"].append({"source": "SCI.G6.PHYS.LEVERS", "target": "SCI.G3.PHYS.FORCES_MOTION", "type": "HARD"})
    with pytest.raises(subject_bank.BankError, match="cycle"):
        subject_bank.validate_bank(bad)
    bad = json.loads(json.dumps(bank))
    bad["templates"]["SCI.G3.LIFE.SENSES"][0]["pairs"][0]["a"] = ["The nose", ""]
    with pytest.raises(subject_bank.BankError):
        subject_bank.validate_bank(bad)


def test_seed_is_idempotent_and_fast_lane_goes_through_the_state_machine():
    client, ids, s = build()
    try:
        r1 = seed_subject(s, "SCI")
        assert r1.competencies_created >= 40 and r1.items_created >= 250
        r2 = seed_subject(s, "SCI")
        assert r2.items_created == 0 and r2.items_unchanged == r1.items_created
        url = "/ops/banks/SCI"
        assert client.get(url, headers=auth(ids["t4a"])).status_code == 403          # enseignant
        assert client.get(url, headers=auth(ids["ped"])).status_code == 403          # direction
        assert client.post(url + "/seed", headers=auth(ids["t4a"])).status_code == 403
        # Sans relecture IA, rien n'est approuvé par défaut ; on peut l'inclure explicitement.
        out = client.post(url + "/approve", json={"competency_codes": ["SCI.G3.MAT.STATES"]}, headers=auth(ids["sup"])).json()
        assert out["approved"] == 0 and out["skipped"] > 0
        out = client.post(url + "/approve", json={"competency_codes": ["SCI.G3.MAT.STATES"], "include_unchecked": True},
                          headers=auth(ids["sup"])).json()
        n = out["approved"]
        assert n > 0
        act = client.post(url + "/activate", json={"competency_codes": ["SCI.G3.MAT.STATES"]}, headers=auth(ids["sup"])).json()
        assert act["activated"] == n
        comp = s.query(Competency).filter_by(code="SCI.G3.MAT.STATES").one()
        live = s.query(Item).filter_by(competency_id=comp.id, status=ItemStatus.ACTIVE).all()
        assert len(live) == n and all(it.ar_provisional and not it.ar_validated for it in live)
        # le linguiste valide ensuite : l'arabe n'est plus provisoire, l'item reste en mesure
        it = live[0]
        review.validate_arabic(s, it, linguist="ling")
        assert it.status == ItemStatus.ACTIVE and it.ar_validated and not it.ar_provisional
    finally:
        teardown()


def test_provisional_shortcut_is_refused_outside_subject_banks():
    client, ids, s = build()
    try:
        it = s.query(Item).first()            # item de maths de la fixture
        it.status = ItemStatus.HUMAN_REVIEWED
        s.commit()
        with pytest.raises(review.InvalidTransition):
            review.activate_with_provisional_arabic(s, it, reviewer="x")
        with pytest.raises(review.InvalidTransition):
            review.promote(s, it, ItemStatus.ACTIVE, reviewer="x")
    finally:
        teardown()


def test_ai_review_marks_items_and_approve_keeps_only_ok():
    client, ids, s = build()
    try:
        seed_subject(s, "SCI")
        comp = s.query(Competency).filter_by(code="SCI.G3.LIFE.SENSES").one()
        items = s.query(Item).filter_by(competency_id=comp.id).all()
        reviews = [{"key": it.template_key, "verdict": "fix" if i == 0 else "ok",
                    "issues": ["two answers"] if i == 0 else [], "arabic_ok": True} for i, it in enumerate(items)]
        fake = ai.FakeImportClient(json.dumps({"reviews": reviews}))
        ai.set_client(fake)
        out = client.post("/ops/banks/SCI/ai-review", json={"competency_codes": ["SCI.G3.LIFE.SENSES"]},
                          headers=auth(ids["sup"])).json()
        assert out["ok"] == len(items) - 1 and out["fix"] == 1
        sent = fake.calls[0]["instruction"]
        assert "student" not in sent.lower() and "4A-" not in sent          # invariant 2 : aucune donnée d'élève
        det = client.get("/ops/banks/SCI", headers=auth(ids["sup"])).json()
        assert len(det["to_fix"]) == 1 and det["to_fix"][0]["issues"] == ["two answers"]
        ap = client.post("/ops/banks/SCI/approve", json={"competency_codes": ["SCI.G3.LIFE.SENSES"]},
                         headers=auth(ids["sup"])).json()
        assert ap == {"approved": len(items) - 1, "skipped": 1}
    finally:
        ai.set_client(None)
        teardown()


def test_arabic_session_serves_provisional_bank_items():
    from src.api import session_service
    client, ids, s = build()
    try:
        seed_subject(s, "SCI")
        client.post("/ops/banks/SCI/approve", json={"include_unchecked": True}, headers=auth(ids["sup"]))
        client.post("/ops/banks/SCI/activate", json={}, headers=auth(ids["sup"]))
        from src.models.measurement import Student
        st = s.get(Student, ids["child"])
        sess = session_service.start_session(s, student_id=st.id, school_id=st.school_id, locale="ar", subject="SCI")
        nxt = session_service.next_item(s, sess)
        assert nxt.get("item_id") and not nxt["done"]
        it = s.get(Item, __import__("uuid").UUID(nxt["item_id"]))
        assert review.is_bank_item(it) and it.ar_provisional and nxt["content_ar"]["stem"]   # arabe provisoire servi
    finally:
        teardown()


def test_math_k12_bank_covers_every_grade_and_links_to_fractions():
    bank = subject_bank.load_bank("MATH")
    grades = {c["grade"] for c in bank["competencies"]}
    assert grades == set(range(0, 13))                                  # maternelle à la 12e
    items = subject_bank.generate(bank)
    assert len(items) >= 700
    assert [x.content_en for x in items] == [x.content_en for x in subject_bank.generate(bank)]   # déterministe
    ext = set(bank["external_competencies"])
    assert any(e["source"] in ext or e["target"] in ext for e in bank["prerequisites"])
    aligned = [c for c in bank["competencies"] if (c.get("curriculum") or {}).get("AE")]
    assert len(aligned) >= 100                                          # programme du MoE émirien


def test_grade_band_keeps_a_grade_4_session_away_from_high_school():
    from src.api import session_service
    from src.models.measurement import Student
    client, ids, s = build()
    try:
        seed_subject(s, "MATH")
        client.post("/ops/banks/MATH/approve", json={"include_unchecked": True}, headers=auth(ids["sup"]))
        client.post("/ops/banks/MATH/activate", json={}, headers=auth(ids["sup"]))
        st = s.get(Student, ids["child"])                               # élève de 4A (grade 4)
        sess = session_service.start_session(s, student_id=st.id, school_id=st.school_id, locale="en", subject="MATH")
        seen = set()
        for _ in range(15):
            nxt = session_service.next_item(s, sess)
            if nxt["done"]:
                break
            it = s.get(Item, __import__("uuid").UUID(nxt["item_id"]))
            seen.add(s.get(Competency, it.competency_id).grade)
            session_service.submit_response(s, sess, item_id=it.id, is_correct=True, selected=it.content_en["answer"])
        assert seen and all(2 <= g <= 5 for g in seen), seen
    finally:
        teardown()


def test_diagnosis_stays_in_the_grade_band():
    """Un élève de 4e ne reçoit jamais une cause racine de maternelle ou de 1re sur la seule foi
    d'estimations (phase H, maths K-12)."""
    from src.api import views_service
    from src.models.measurement import StudentCompetencyAbility
    client, ids, s = build()
    try:
        seed_subject(s, "MATH")
        low = ["MATH.K.NUM.ADD5", "MATH.G1.NUM.ADDSUB20", "MATH.G2.NUM.ADD2", "MATH.G2.NUM.ADD3", "MATH.G3.NUM.ADDSUB1000"]
        for code in low:
            comp = s.query(Competency).filter_by(code=code).one()
            s.add(StudentCompetencyAbility(student_id=ids["child"], competency_id=comp.id, school_id=ids["a1"], ability_elo=900.0,
                                           confidence=0.6, n_direct=2))
        s.commit()
        prof = views_service.student_profile(s, ids["child"])
        grades = {c["grade"] for c in prof["competencies"]}
        assert grades and min(grades) >= 2, grades
        roots = {d["root_cause"] for d in prof["diagnoses"]}
        assert not roots & {"MATH.K.NUM.ADD5", "MATH.G1.NUM.ADDSUB20"}, roots
    finally:
        teardown()
