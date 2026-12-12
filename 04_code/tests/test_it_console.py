"""Refonte D5 — console IT : I1 SSO et roster, I2 données et conformité.

« Fait quand » : I1 — OIDC, source de roster, domaines, accès parents, avertissements de
synchronisation actionnables ; I2 — région, données collectées / non collectées, rétention,
export et effacement par élève, documents fournisseurs (à rédiger). Isolation tenant (invariant 7).
"""
from src.models.measurement import Student
from src.models.org import Classroom, Organization, RosterRun
from tests.phase_d_fixtures import auth, build, teardown


def test_roster_warnings_are_actionable():
    client, ids, s = build()
    try:
        org = s.get(Organization, ids["org_a"])
        org.domain = "a1.io"
        s.add(Classroom(school_id=ids["a1"], name="Club", grade=None))
        orphan = Student(school_id=ids["a2"], external_ref="ORPHAN")
        s.add(orphan)
        s.add(RosterRun(organization_id=org.id, status="blocked", pending_deactivations=7))
        s.commit()
        body = client.get("/admin/roster/warnings", headers=auth(ids["it"])).json()
        kinds = {w["kind"]: w for w in body["warnings"]}
        assert kinds["students_without_class"]["count"] == 1
        assert kinds["classes_without_grade"]["classes"][0]["name"] == "Club"
        assert kinds["teachers_outside_domain"]["count"] == 1               # t4x@a2.io hors a1.io
        assert kinds["sync_blocked"]["count"] == 7 and body["blocking"] is True
        assert body["allowed_domains"] == ["a1.io"]
    finally:
        teardown()


def test_sso_status_masks_issuer(monkeypatch):
    client, ids, _ = build()
    try:
        monkeypatch.setenv("OIDC_MICROSOFT_CLIENT_ID", "cid")
        monkeypatch.setenv("OIDC_MICROSOFT_CLIENT_SECRET", "sec")
        monkeypatch.setenv("OIDC_MICROSOFT_TENANT", "contoso-tenant-id")
        body = client.get("/admin/sso", headers=auth(ids["it"])).json()
        ms = next(p for p in body["providers"] if p["key"] == "microsoft")
        assert "contoso-tenant-id" not in ms["issuer"] and ms["issuer"].startswith("https://login.microsoftonline.com/")
        assert body["stores_passwords"] is False
    finally:
        teardown()


def test_data_governance_reports_real_retention_cap(monkeypatch):
    client, ids, s = build()
    try:
        monkeypatch.setenv("RETENTION_DAYS", "365")                        # configuration excessive
        from datetime import datetime, timezone
        s.get(Student, ids["child"]).legal_hold = datetime(2026, 11, 1, tzinfo=timezone.utc)
        s.commit()
        body = client.get("/admin/data-governance", headers=auth(ids["it"])).json()
        assert body["retention"]["days_after_leaving"] == 30 and body["retention"]["max_days"] == 30
        assert body["retention"]["legal_hold_students"] == 1
        assert body["ai_on_student_data"] == "none_at_runtime"
        assert body["hosting_region"]["en"] == "United Arab Emirates (Oracle Cloud)"
        assert "surname" in body["not_collected"] and "first_name" in body["collected"] and "answers" in body["collected"]
        assert {d["status"] for d in body["documents"]} == {"to_be_written"}
        assert [l["country"] for l in body["applicable_law"]] == ["AE", "SA"]
    finally:
        teardown()


def test_student_picker_and_export_then_erase():
    client, ids, _ = build()
    try:
        h = auth(ids["it"])
        found = client.get("/admin/students?q=4A-00", headers=h).json()["students"]
        assert [x["external_ref"] for x in found] == ["4A-00"] and found[0]["class"] == "4A"
        assert "ability_elo" not in str(found)                              # pas de résultat dans le sélecteur
        exp = client.get(f"/admin/students/{ids['child']}/export", headers=h).json()
        assert exp["student"]["external_ref"] == "4A-00"
        assert len(exp["skill_estimates"]) == 2 and len(exp["responses"]) == 1
        assert exp["proofs"][0]["outcome"] == "unlocked" and exp["plan_groups"]
        assert len(exp["guardians"]) == 1
        assert client.post(f"/admin/students/{ids['child']}/erase", headers=h).status_code == 200
        assert client.get(f"/admin/students/{ids['child']}/export", headers=h).status_code == 404
    finally:
        teardown()


def test_rbac_it_console_tenant_isolation():
    client, ids, _ = build()
    try:
        for path in ("/admin/sso", "/admin/roster/warnings", "/admin/data-governance", "/admin/students"):
            assert client.get(path, headers=auth(ids["it"])).status_code == 200, path
            for who in ("ped", "ga", "t4a", "lead", "parent"):
                assert client.get(path, headers=auth(ids[who])).status_code == 403, (path, who)
        # élève d'une autre organisation : introuvable pour cet admin IT
        assert client.get(f"/admin/students/{ids['st4z']}/export", headers=auth(ids["it"])).status_code == 404
        names = [x["external_ref"] for x in client.get("/admin/students?limit=200", headers=auth(ids["it"])).json()["students"]]
        assert "4Z-00" not in names and "4X-00" in names
    finally:
        teardown()
