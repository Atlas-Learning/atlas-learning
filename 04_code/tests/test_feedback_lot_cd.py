"""Retours du test des 11 rôles (2026-12) — lots C et D : libellés, énoncés, navigation."""
from src.api import it_service, leadership_service
from src.items.deterministic import GENERATORS
from src.models.org import AppUser, Classroom, Membership, Organization, TenantIntegration
from src.models.base import Role
from src.models.measurement import Student
from tests.phase_d_fixtures import auth, build, teardown


def test_failed_sync_counts_as_an_it_warning():
    client, ids, s = build()
    try:
        org = s.get(Organization, ids["org_a"])
        s.add(TenantIntegration(organization_id=org.id, provider="google", status="error", last_error="unreachable"))
        s.commit()
        w = it_service.roster_warnings(s, org)
        assert any(x["kind"] == "sync_errors" for x in w["warnings"]) and w["blocking"]
    finally:
        teardown()


def test_me_has_student_first_name_and_report_names_the_school():
    client, ids, s = build()
    try:
        st = s.get(Student, ids["child"])
        st.first_name = "Adam"
        u = AppUser(email="child@a1.io"); s.add(u); s.flush()
        s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id)); st.user_id = u.id; s.commit()
        me = client.get("/me", headers=auth(u.id)).json()
        assert me["display_name"] == "Adam"
        # maquettes v3 : le niveau de sa classe principale, pour la variante d'écran de son âge
        cls = s.get(Classroom, st.classroom_id) if st.classroom_id else None
        assert me["own_grade"] == (cls.grade if cls is not None else None)
        # un enseignant n'a pas de niveau propre
        assert client.get("/me", headers=auth(ids["t4a"])).json()["own_grade"] is None
        ev = leadership_service.school_evidence(s, ids["a1"])
        assert ev["school_name"] and ev["organization_id"] == str(ids["org_a"])
    finally:
        teardown()


def test_compare_items_offer_only_the_two_fractions_and_no_picture_stems():
    assert GENERATORS
    for key, gen in GENERATORS.items():
        for it in gen():
            stem = it["stem"]
            assert not stem.startswith("A model shows"), stem
            if stem.startswith("Which is greater:"):
                a, b = stem[len("Which is greater: "):-1].split(" or ")
                assert set(it["options"]) <= {a, b, "They are equal"}, (stem, it["options"])
