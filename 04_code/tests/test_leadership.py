"""Refonte D2 — preuves par niveau (écran D1) et classes / licences (écran D2).

« Fait quand » : enseignants actifs (total école), boucles bouclées, déblocages mesurés, tableau
par niveau, pack de preuves exportable ; sièges, statut d'usage par classe, dernier check-in.
Invariant 4 vérifié explicitement : aucun endpoint lisible par la direction ou le groupe ne
renvoie de résultat par enseignant ni par classe.
"""
import json
from datetime import datetime, timezone

from src.models.org import Organization
from tests.phase_d_fixtures import auth, build, teardown

WIN = "since=2026-10-01&until=2026-11-30"

# Clés qui trahiraient un résultat par classe ou par enseignant dans un agrégat de direction.
FORBIDDEN_KEYS = {"teacher", "teacher_id", "teacher_name", "created_by", "classroom_id", "classroom_name",
                  "mean_ability", "email"}


def _keys(obj, acc=None):
    acc = set() if acc is None else acc
    if isinstance(obj, dict):
        for k, v in obj.items():
            acc.add(k)
            _keys(v, acc)
    elif isinstance(obj, list):
        for v in obj:
            _keys(v, acc)
    return acc


def test_evidence_by_grade_counts_loops_unlocks_and_active_teachers():
    client, ids, s = build()
    try:
        # t4a ouvre un check-in full en novembre (actif) ; le re-check clos fixture est ouvert par t4a aussi.
        r = client.get(f"/schools/{ids['a1']}/evidence?{WIN}", headers=auth(ids["ped"]))
        assert r.status_code == 200
        body = r.json()
        # Q18 : MAU / QAU mesurés à la fin de la fenêtre (30 novembre) — t4a a ouvert un check-in le 6
        assert body["teachers"] == {"mau": 1, "qau": 1, "total": 2}
        assert body["students"]["mau"] == 2 and body["students"]["total"] == 18   # réponses de novembre
        assert body["loops_closed"] == 1 and body["unlocks"] == 2 and body["rechecked"] == 2
        g4, g5 = body["grades"]
        assert g4["grade"] == 4 and g4["classes_total"] == 3 and g4["classes_active"] == 1
        assert g4["classes_active_quarter"] == 1
        assert g4["unlocks"] == 2 and g4["skills_total"] == 3 and g4["skills_measured"] == 3   # R4, B4 (nov), F4 (oct)
        assert g4["common_cause"]["code"] == "M.G4.EQ"                 # 3 classes sur 3
        assert g5["grade"] == 5 and g5["common_cause"] is None and g5["unlocks"] == 0
    finally:
        teardown()


def test_evidence_pack_is_by_grade_never_by_class_or_teacher():
    client, ids, s = build()
    try:
        client.post(f"/schools/{ids['a1']}/department-decisions", headers=auth(ids["lead"]),
                    json={"grade": 4, "month": "2026-11", "text": "Equivalence first.",
                          "root_cause_competency_id": str(ids["R4"])})
        pack = client.get(f"/schools/{ids['a1']}/evidence-pack?{WIN}", headers=auth(ids["ped"])).json()
        assert pack["school_name"] == "A1" and "inspection" in pack["notice"]
        lessons = {(l["grade"], l["root_cause"]["code"]): l for l in pack["lessons"]}
        assert lessons[(4, "M.G4.EQ")]["taught"] == 1 and lessons[(4, "M.G4.EQ")]["unlocked"] == 2
        assert lessons[(4, "M.G3.R")]["rechecked"] == 0
        assert [d["text"] for d in pack["decisions"]] == ["Equivalence first."]
        growth = {g["competency"]["code"]: g for g in pack["growth"]}
        assert growth["M.G4.EQ"]["n_measured"] == 2 and growth["M.G4.EQ"]["mastery_rate"] == 1.0
        lo, hi = growth["M.G4.EQ"]["range"]
        assert lo < 1.0 <= hi                                         # fourchette exposée
        cov4 = next(c for c in pack["coverage"] if c["grade"] == 4)
        assert cov4["measured"] == 2 and cov4["not_measured"] == 1
        # invariant 4 : aucune clé par classe / enseignant ; aucun id d'enseignant ni de classe
        for path in ("evidence", "evidence-pack"):
            body = client.get(f"/schools/{ids['a1']}/{path}?{WIN}", headers=auth(ids["ga"])).json()
            assert not (_keys(body) & FORBIDDEN_KEYS), path
            raw = json.dumps(body)
            for k in ("t4a", "t4b", "c4a", "c4b", "c4c"):
                assert str(ids[k]) not in raw, (path, k)
    finally:
        teardown()


def test_school_overview_no_longer_exposes_per_class_results():
    client, ids, _ = build()
    try:
        body = client.get(f"/schools/{ids['a1']}/overview", headers=auth(ids["ped"])).json()
        assert all("mean_ability" not in c for c in body["classes"])
        assert {c["name"]: c["grade"] for c in body["classes"]}["5A"] == 5
    finally:
        teardown()


def test_classes_usage_statuses_and_licence():
    client, ids, s = build()
    try:
        org = s.get(Organization, ids["org_a"])
        org.stage, org.plan_label = "pilot", "Pilot, Grades 3-5, fractions"
        from datetime import date
        org.pilot_end = date(2026, 12, 18)
        s.commit()
        body = client.get(f"/schools/{ids['a1']}/classes-usage", headers=auth(ids["ped"])).json()
        lic = body["licence"]
        assert lic["seats"] == 60 and lic["used"] == 22                 # 18 élèves en A1 + 4 en A2 (org)
        assert lic["stage"] == "pilot" and lic["pilot_end"] == "2026-12-18" and lic["curriculum"] is None
        rows = {r["name"]: r for r in body["classes"]}
        # les check-ins de la fixture datent de novembre 2026 : « idle » si plus de 30 jours, selon l'horloge
        assert rows["4A"]["last_checkin_at"].startswith("2026-11-06")
        assert rows["4A"]["status"] in ("active_month", "active_quarter", "inactive")
        assert body["activity"]["teachers"]["total"] == 2 and body["windows"]["month_days"] == 30
        assert rows["4B"]["status"] == "teacher_invited"               # enseignant assigné, aucun check-in
        assert rows["5A"]["status"] == "not_started"                   # aucun enseignant
        assert rows["4A"]["roster"] == "manual" and rows["4A"]["n_students"] == 6
        assert not ({"mean_ability", "unlocks", "mastery_rate"} & _keys(body))   # usage seulement
    finally:
        teardown()


def test_classes_usage_status_with_fixed_clock():
    from src.api import leadership_service as lead
    client, ids, s = build()
    try:
        now = datetime(2026, 11, 20, tzinfo=timezone.utc)
        rows = {r["name"]: r for r in lead.classes_usage(s, ids["a1"], now=now)["classes"]}
        assert rows["4A"]["status"] == "active_month" and rows["4C"]["status"] == "not_started"
        mid = {r["name"]: r for r in lead.classes_usage(s, ids["a1"], now=datetime(2027, 1, 15, tzinfo=timezone.utc))["classes"]}
        assert mid["4A"]["status"] == "active_quarter"
        later = {r["name"]: r for r in lead.classes_usage(s, ids["a1"], now=datetime(2027, 3, 1, tzinfo=timezone.utc))["classes"]}
        assert later["4A"]["status"] == "inactive"
    finally:
        teardown()


def test_rbac_evidence_and_usage():
    client, ids, _ = build()
    try:
        ev = lambda who, school="a1": client.get(f"/schools/{ids[school]}/evidence", headers=auth(ids[who])).status_code
        us = lambda who, school="a1": client.get(f"/schools/{ids[school]}/classes-usage", headers=auth(ids[who])).status_code
        for who in ("ped", "ga", "sup"):
            assert ev(who) == 200, who
        for who in ("it", "t4a", "lead", "parent", "lead_b"):
            assert ev(who) == 403, who
        assert ev("ga", "a2") == 200 and ev("ga", "b1") == 403 and ev("ped", "a2") == 403
        assert client.get(f"/schools/{ids['b1']}/evidence-pack", headers=auth(ids["ped"])).status_code == 403
        for who in ("ped", "it", "sup"):
            assert us(who) == 200, who
        for who in ("ga", "t4a", "lead", "parent"):
            assert us(who) == 403, who
        assert us("it", "b1") == 403 and us("ped", "a2") == 403
    finally:
        teardown()


def test_q19_direction_keeps_class_plans_and_proofs_but_not_other_schools():
    """Q19 (tranché le 2026-12-12) : la direction de l'école lit les plans et les cartes de preuve
    de ses classes. Le groupe scolaire non (il lit par école), ni la direction d'une autre école."""
    client, ids, _ = build()
    try:
        h = auth(ids["ped"])
        assert client.get(f"/classrooms/{ids['c4a']}/plan", headers=h).status_code == 200
        assert client.get(f"/plan-actions/{ids['a_done']}/proof", headers=h).status_code == 200
        assert client.get(f"/classrooms/{ids['c4a']}/proofs", headers=h).status_code == 200
        assert client.get(f"/classrooms/{ids['c4a']}/plan", headers=auth(ids["ga"])).status_code == 403
        assert client.get(f"/classrooms/{ids['c4x']}/plan", headers=h).status_code == 403
    finally:
        teardown()
