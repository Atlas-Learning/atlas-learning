"""Refonte D1 — revue de département (écran C1).

« Fait quand » : causes racines communes × classes avec effectifs, actions menées et effet mesuré
par leçon et classe (sans nom d'enseignant), décision consignée, la revue suivante s'ouvre sur
l'effet de la décision. Tests RBAC obligatoires (invariant 7) et invariant 4.
"""
import json

from tests.phase_d_fixtures import NOV, auth, build, teardown


def _review(client, ids, who="lead", month="2026-11", school="a1", grade=4):
    return client.get(f"/schools/{ids[school]}/department-review?grade={grade}&month={month}", headers=auth(ids[who]))


def test_review_root_causes_by_class_with_patterns():
    client, ids, _ = build()
    try:
        r = _review(client, ids)
        assert r.status_code == 200
        body = r.json()
        assert [c["name"] for c in body["classes"]] == ["4A", "4B", "4C"]          # 5A (grade 5) exclue
        assert body["n_students"] == 15
        assert body["skills"] == {"measured": 2, "total": 3}                         # R4 et B4 en novembre
        rows = body["root_causes"]
        assert [r_["root_cause"]["code"] for r_ in rows] == ["M.G4.EQ", "M.G3.R"]    # tri par élèves bloqués
        eq, fac = rows
        by_name = {c["name"]: c["classroom_id"] for c in body["classes"]}
        assert eq["counts"] == {by_name["4A"]: 3, by_name["4B"]: 2, by_name["4C"]: 1} and eq["total"] == 6
        assert eq["pattern"] == "all_classes" and eq["blocked"]["code"] == "M.G4.ADD" and eq["measured"]
        assert eq["earlier_grade"] is None
        # R3 : action abandonnée en 4B ignorée → 3 élèves, tous en 4C ; racine de grade 3
        assert fac["counts"][by_name["4C"]] == 3 and fac["counts"][by_name["4B"]] == 0
        assert fac["pattern"] == "concentrated" and fac["concentrated_in"] == "4C"
        assert fac["earlier_grade"] == 3 and fac["measured"] is False               # action partiellement estimée
        assert "2026-11" in body["months"] and "2026-10" in body["months"]
    finally:
        teardown()


def test_actions_taken_and_measured_effect_without_teacher_names():
    client, ids, _ = build()
    try:
        body = _review(client, ids).json()
        acts = body["actions"]
        assert [a["classroom_name"] for a in acts] == ["4A", "4C"]                   # ordre des dates
        assert acts[0]["effect"] == {"state": "measured", "unlocked": 2, "rechecked": 2, "members": 3}
        assert acts[1]["effect"]["state"] == "recheck_scheduled"
        # invariant 4 : aucun enseignant dans la revue (ni id, ni e-mail)
        raw = json.dumps(body)
        for k in ("t4a", "t4b"):
            assert str(ids[k]) not in raw
        assert "@" not in raw and "teacher" not in raw
    finally:
        teardown()


def test_other_school_never_leaks_into_review():
    client, ids, _ = build()
    try:
        body = _review(client, ids).json()
        raw = json.dumps(body)
        assert str(ids["c4x"]) not in raw                                            # classe de A2
    finally:
        teardown()


def test_decision_recorded_then_next_month_opens_on_its_effect():
    client, ids, _ = build()
    try:
        h = auth(ids["lead"])
        r = client.post(f"/schools/{ids['a1']}/department-decisions", headers=h,
                        json={"grade": 4, "month": "2026-10", "text": "Teach equivalence before adding.",
                              "root_cause_competency_id": str(ids["R4"])})
        assert r.status_code == 201 and r.json()["month"] == "2026-10"
        assert _review(client, ids, month="2026-10").json()["decisions"][0]["text"] == "Teach equivalence before adding."
        prev = _review(client, ids, month="2026-11").json()["previous_decision"]
        assert prev["month"] == "2026-10" and prev["root_cause"]["code"] == "M.G4.EQ"
        # octobre : 5 bloqués par R4 ; novembre : 6 (3+2+1) ; 2 débloqués sur 2 re-mesurés
        assert prev["effect"] == {"blocked_then": 5, "blocked_now": 6, "unlocked": 2, "rechecked": 2}
        # validations
        assert client.post(f"/schools/{ids['a1']}/department-decisions", headers=h,
                           json={"grade": 4, "text": "   "}).status_code == 400
        assert client.post(f"/schools/{ids['a1']}/department-decisions", headers=h,
                           json={"grade": 4, "text": "x", "month": "nov"}).status_code == 400
    finally:
        teardown()


def test_rbac_review_and_decisions_cross_school_and_cross_role():
    client, ids, _ = build()
    try:
        assert _review(client, ids, who="lead").status_code == 200
        assert _review(client, ids, who="sup").status_code == 200
        assert _review(client, ids, who="lead", grade=5).status_code == 403          # niveau non couvert
        assert _review(client, ids, who="lead_b").status_code == 403                 # coordinateur d'une autre école
        assert _review(client, ids, who="lead", school="b1").status_code == 403      # école d'une autre org
        for who in ("ped", "ga", "it", "t4a", "parent"):                             # matrice : ni plans ni preuves
            assert _review(client, ids, who=who).status_code == 403, who
        body = {"grade": 4, "text": "Decision"}
        for who in ("ped", "ga", "t4a", "lead_b"):
            assert client.post(f"/schools/{ids['a1']}/department-decisions", json=body,
                               headers=auth(ids[who])).status_code == 403, who
        assert client.post(f"/schools/{ids['a1']}/department-decisions", json=body,
                           headers=auth(ids["lead"])).status_code == 201
        # lecture des décisions : enseignant du niveau, direction, coordinateur ; pas le groupe ni l'autre école
        url = f"/schools/{ids['a1']}/department-decisions?grade=4"
        for who in ("t4a", "ped", "lead", "sup"):
            r = client.get(url, headers=auth(ids[who]))
            assert r.status_code == 200 and len(r.json()["decisions"]) == 1, who
        for who in ("ga", "it", "lead_b", "t4x", "parent"):
            assert client.get(url, headers=auth(ids[who])).status_code == 403, who
        assert client.get(f"/schools/{ids['a1']}/department-decisions", headers=auth(ids["t4a"])).status_code == 403
        assert client.get(f"/schools/{ids['a1']}/department-decisions", headers=auth(ids["ped"])).status_code == 200
    finally:
        teardown()


def test_parse_month_helpers():
    from src.api import department_service as d
    assert d.parse_month("2026-11") == NOV and d.parse_month("2026-11-17") == NOV
    assert d.next_month(date_(2026, 12)) == date_(2027, 1) and d.prev_month(date_(2026, 1)) == date_(2025, 12)


def date_(y, m):
    from datetime import date
    return date(y, m, 1)
