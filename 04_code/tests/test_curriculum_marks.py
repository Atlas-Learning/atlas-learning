"""Repères de programme pour les enseignants : classe et trimestre dans le programme du pays de
l'école, indicatifs, jamais de titre de source tierce ; affichage seulement (invariant 1)."""
from datetime import date

from src.items import curriculum_marks as cm
from tests.phase_d_fixtures import auth, build, teardown


def test_marks_come_from_the_versioned_alignment_files():
    m = cm.mark("MATH.G4.NF.SIMPLIFY_FRACTION", "AE")
    assert m["grade"] == 4 and m["term"] in (1, 2, 3) and m["indicative"] and "title" not in m
    assert cm.mark("MATH.G4.NS.LCM", "AE") is None          # pas d'unité dans le dataset : pas de repère inventé
    assert cm.mark("MATH.G4.NF.SIMPLIFY_FRACTION", "FR") is None and cm.mark("MATH.G4.NF.SIMPLIFY_FRACTION", None) is None
    assert cm.mark("SCI.G4.LIFE.FOOD_CHAINS", "SA") is None or cm.mark("SCI.G4.LIFE.FOOD_CHAINS", "SA")["country"] == "SA"
    # tous les fichiers versionnés : jamais de titre d'une source tierce
    for v in cm._all().values():
        for refs in (v.get("countries") or {}).values():
            assert all(r.get("title") is None for r in refs if r.get("origin") != "official")


def test_current_term_and_this_term_flag():
    assert cm.current_term(date(2026, 10, 1)) == 1 and cm.current_term(date(2027, 2, 1)) == 2
    assert cm.current_term(date(2027, 5, 1)) == 3 and cm.current_term(date(2026, 8, 25)) == 1
    m = {"country": "AE", "grade": 4, "term": 2}
    assert cm.with_now(m, 4, date(2027, 2, 1))["this_term"] is True
    assert cm.with_now(m, 4, date(2026, 10, 1))["this_term"] is False
    assert cm.with_now(m, 5, date(2027, 2, 1))["this_term"] is False
    assert cm.with_now(None, 4) is None


def test_teacher_views_carry_the_mark_for_the_school_country(monkeypatch):
    client, ids, s = build()
    fake = {code: {"term": 1, "countries": {"AE": [{"grade": 4, "term": 1, "title": None, "origin": "third_party",
                                                     "ref": "x", "kind": "unit"}]}}
            for code in ("M.G4.EQ", "M.G4.ADD", "M.G3.R", "M.G4.FAC")}
    monkeypatch.setattr(cm, "_all", lambda: fake)
    try:
        gaps = client.get(f"/classrooms/{ids['c4a']}/gaps", headers=auth(ids["t4a"])).json()["gaps"]
        assert gaps and all(g["curriculum_mark"]["country"] == "AE" and g["curriculum_mark"]["grade"] == 4 for g in gaps)
        matrix = client.get(f"/classrooms/{ids['c4a']}/matrix", headers=auth(ids["t4a"])).json()
        assert all(c["curriculum_mark"] and c["curriculum_mark"]["programme_en"].startswith("UAE") for c in matrix["competencies"])
        plan = client.get(f"/classrooms/{ids['c4b']}/plan", headers=auth(ids["t4b"]))
        assert plan.status_code == 200 and plan.json()["actions"]
        assert plan.json()["actions"][0]["root_cause"]["curriculum_mark"]["grade"] == 4
        # école d'un autre pays (A2 : SA) : pas de repère des Émirats
        other = client.get(f"/classrooms/{ids['c4x']}/gaps", headers=auth(ids["t4x"])).json()["gaps"]
        assert all(g["curriculum_mark"] is None for g in other)
    finally:
        teardown()
