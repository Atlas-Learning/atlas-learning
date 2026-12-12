"""Refonte G0 (Q26) : prénom de l'élève venu de l'IdP de l'école.

Couvre l'extraction (annuaire, claims OIDC), la synchro roster, l'exposition limitée aux
comptes de l'école (accès croisé refusé), l'absence dans la projection d'un check-in
(invariant 5), l'export, et le repli sur le code élève."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from src.models.measurement import Student
from src.models.org import AppUser
from src.rbac.oidc import extract_first_name
from src.rostering.directory import DirectorySnapshot, DirUser, first_name_of
from src.rostering.sync import sync_directory
from tests.phase_d_fixtures import auth, build, teardown
from tests.test_rostering import NOW, _base_snapshot, _classifier, _setup as roster_setup


def test_first_name_of_keeps_only_the_first_word():
    assert first_name_of("Layla Al Mansoori") == "Layla"
    assert first_name_of("  Omar  ") == "Omar"
    assert first_name_of("") is None and first_name_of(None) is None and first_name_of("   ") is None
    assert len(first_name_of("A" * 200)) == 40


def test_extract_first_name_prefers_given_name():
    assert extract_first_name({"given_name": "Hind", "name": "Hind Saeed"}) == "Hind"
    assert extract_first_name({"name": "Zayed Al Nahyan"}) == "Zayed"
    assert extract_first_name({"email": "x@y.z"}) is None
    assert extract_first_name({"given_name": "  ", "name": None}) is None


def test_roster_sync_sets_then_follows_the_directory_name():
    s, org = roster_setup()
    sync_directory(s, org, _base_snapshot(), classifier=_classifier, now=NOW); s.commit()
    alice = s.execute(select(AppUser).where(AppUser.email == "alice@school.edu")).scalar_one()
    st = s.execute(select(Student).where(Student.user_id == alice.id)).scalar_one()
    assert st.first_name == "Alice"
    # l'annuaire de l'IdP change le prénom → la synchro suit ; nom de famille jamais gardé
    base = _base_snapshot()
    users = [DirUser(u.external_id, u.email, "Alicia Martin" if u.external_id == "u_alice" else u.full_name,
                     u.org_unit_external_id, is_admin=u.is_admin) for u in base.users]
    sync_directory(s, org, DirectorySnapshot(base.org_units, users, base.groups, base.memberships),
                   classifier=_classifier, now=NOW); s.commit()
    s.refresh(st)
    assert st.first_name == "Alicia"
    # un annuaire sans nom n'efface pas un prénom connu
    users = [DirUser(u.external_id, u.email, "" if u.external_id == "u_alice" else u.full_name,
                     u.org_unit_external_id, is_admin=u.is_admin) for u in base.users]
    sync_directory(s, org, DirectorySnapshot(base.org_units, users, base.groups, base.memberships),
                   classifier=_classifier, now=NOW); s.commit()
    s.refresh(st)
    assert st.first_name == "Alicia"


def test_first_name_visible_to_the_school_only_with_code_fallback():
    client, ids, s = build()
    try:
        child = s.get(Student, ids["child"])
        child.first_name = "Amira"
        s.commit()
        rows = client.get(f"/classrooms/{ids['c4a']}/students", headers=auth(ids["t4a"])).json()["students"]
        by_id = {r["student_id"]: r for r in rows}
        assert by_id[str(ids["child"])]["display_name"] == "Amira"
        others = [r for sid, r in by_id.items() if sid != str(ids["child"])]
        assert others and all(r["display_name"] == r["external_ref"] for r in others)   # repli sur le code
        prof = client.get(f"/students/{ids['child']}/profile", headers=auth(ids["t4a"])).json()
        assert prof["display_name"] == "Amira"
        # accès croisé : un compte d'une autre organisation ne voit ni la classe ni l'élève
        assert client.get(f"/classrooms/{ids['c4a']}/students", headers=auth(ids["lead_b"])).status_code == 403
        assert client.get(f"/students/{ids['child']}/profile", headers=auth(ids["lead_b"])).status_code == 403
        # le parent voit le prénom de son enfant
        kids = client.get("/parent/children", headers=auth(ids["parent"])).json()["children"]
        assert any(k["label"] == "Amira" for k in kids)
        # l'export d'un élève (portabilité) contient le prénom
        exp = client.get(f"/admin/students/{ids['child']}/export", headers=auth(ids["it"])).json()
        assert exp["student"]["first_name"] == "Amira"
    finally:
        teardown()


def test_checkin_projection_never_carries_first_names():
    from tests.test_checkins import _auth, _setup as checkin_setup
    client, ids, s = checkin_setup()
    try:
        for i, sid in enumerate(ids["students"]):
            st = s.get(Student, sid)
            st.first_name = f"Prenom{i:02d}"
        s.commit()
        ci = client.post(f"/classrooms/{ids['cls']}/checkins", json={"kind": "full"},
                         headers=_auth(ids["teacher"])).json()
        for u in ids["student_users"][:3]:
            client.post("/checkins/join", json={"code": ci["code"]}, headers=_auth(u))
        body = client.get(f"/checkins/{ci['id']}/progress", headers=_auth(ids["teacher"])).text
        assert "Prenom" not in body
    finally:
        from src.api.app import app
        app.dependency_overrides.clear()
