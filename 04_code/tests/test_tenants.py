"""Refonte D6 — écoles et pilotes (écran O1).

« Fait quand » : étape commerciale par école (démo, onboarding, pilote semaine N, licence), classes
en boucle hebdo, critères de succès du pilote avec leur état (Q8), brouillon de rapport de pilote.
Super admin seulement. Le brouillon ne promet aucun gain (invariant 10) et ne nomme aucun enseignant.
"""
from datetime import date, datetime, timezone

from src.api import tenants_service as tenants
from src.models.org import Organization
from tests.phase_d_fixtures import auth, build, teardown


def test_tenant_rows_and_pilot_week():
    client, ids, s = build()
    try:
        org = s.get(Organization, ids["org_a"])
        org.stage, org.pilot_start, org.pilot_end = "pilot", date(2026, 10, 19), date(2026, 12, 14)
        s.commit()
        rows = {r["name"]: r for r in tenants.tenant_rows(s, now=datetime(2026, 11, 10, tzinfo=timezone.utc))}
        a = rows["Groupe A"]
        assert a["stage"] == "pilot" and a["pilot"] == {"week": 4, "of": 8, "ended": False}
        assert [x["name"] for x in a["schools"]] == ["A1", "A2"] and a["n_students"] == 22
        u = a["usage"]                                                     # Q18 : MAU / QAU au 10 novembre
        assert u["classes"] == {"mau": 1, "qau": 1, "total": 5}           # 4A : check-in le 6 novembre
        assert u["teachers"] == {"mau": 1, "qau": 1, "total": 3}
        assert rows["Groupe B"]["pilot"] is None
    finally:
        teardown()


def test_pilot_criteria_patch_validation_and_report_draft():
    client, ids, s = build()
    try:
        h = auth(ids["sup"])
        url = f"/ops/tenants/{ids['org_a']}/pilot"
        r = client.patch(url, headers=h, json={
            "stage": "pilot", "plan_label": "Pilot · Grade 4", "pilot_start": "2026-10-01", "pilot_end": "2026-12-15",
            "pilot_criteria": [{"label": "Weekly loop in most classes", "status": "on_track"},
                               {"label": "Head of Maths feedback", "status": "not_started"}]})
        assert r.status_code == 200
        body = r.json()
        assert [c["status"] for c in body["criteria"]] == ["on_track", "not_started"]
        ind = body["indicators"]
        assert ind["loops_closed"] == 1 and ind["unlocks"] == 2 and ind["rechecked"] == 2
        draft = body["report_draft"]
        assert "Pilot report (draft) — Groupe A" in draft and "2 of 2" in draft
        assert "this month" in draft and "MAU" not in draft and "No efficacy gain is claimed" in draft and "Weekly loop in most classes: on track" in draft
        assert "t4a@" not in draft and "@" not in draft
        for bad in ({"stage": "won"}, {"pilot_criteria": [{"label": "", "status": "met"}]},
                    {"pilot_criteria": [{"label": "x", "status": "great"}]},
                    {"pilot_start": "2026-12-01", "pilot_end": "2026-11-01"}):
            assert client.patch(url, headers=h, json=bad).status_code == 400, bad
        assert client.get(url, headers=h).json()["stage"] == "pilot"           # rien d'écrit par les refus
    finally:
        teardown()


def test_rbac_ops_tenants_super_admin_only():
    client, ids, _ = build()
    try:
        assert client.get("/ops/tenants", headers=auth(ids["sup"])).status_code == 200
        for who in ("it", "ga", "ped", "t4a", "lead"):
            assert client.get("/ops/tenants", headers=auth(ids[who])).status_code == 403, who
            assert client.get(f"/ops/tenants/{ids['org_a']}/pilot", headers=auth(ids[who])).status_code == 403, who
            assert client.patch(f"/ops/tenants/{ids['org_a']}/pilot", json={"stage": "pilot"},
                                headers=auth(ids[who])).status_code == 403, who
    finally:
        teardown()
