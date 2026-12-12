"""F2 · Espace super admin : sélecteur matière → école → classe → élève, bandeau de contexte
journalisé. Réservé au super admin ; tout autre rôle reçoit 403, même sur sa propre école."""
from sqlalchemy import select

from src.models.audit import AuditLog
from tests.phase_d_fixtures import auth, build, teardown


def _urls(ids):
    return [
        "/super/subjects",
        "/super/schools",
        f"/super/schools/{ids['a1']}/classrooms",
        f"/super/context?classroom_id={ids['c4a']}",
    ]


def test_super_admin_space_is_super_only():
    client, ids, s = build()
    try:
        for who in ("ped", "t4a", "it", "ga", "lead", "parent"):
            for url in _urls(ids):
                assert client.get(url, headers=auth(ids[who])).status_code == 403, (who, url)
        for url in _urls(ids):
            assert client.get(url, headers=auth(ids["sup"])).status_code == 200, url
    finally:
        teardown()


def test_super_admin_picks_subject_school_class_across_tenants():
    client, ids, s = build()
    try:
        subjects = client.get("/super/subjects", headers=auth(ids["sup"])).json()["subjects"]
        assert [x["code"] for x in subjects] == ["MATH"] and subjects[0]["name_ar"]
        schools = {x["id"]: x for x in client.get("/super/schools", headers=auth(ids["sup"])).json()["schools"]}
        # toutes les organisations clientes, pas seulement une
        assert {str(ids["a1"]), str(ids["a2"]), str(ids["b1"])} <= set(schools)
        assert schools[str(ids["a1"])]["organization"]["id"] == str(ids["org_a"])
        assert client.get("/super/schools?subject=HISTORY", headers=auth(ids["sup"])).status_code == 404
        classes = client.get(f"/super/schools/{ids['a1']}/classrooms", headers=auth(ids["sup"])).json()["classrooms"]
        c4a = next(c for c in classes if c["id"] == str(ids["c4a"]))
        assert c4a["n_students"] > 0 and c4a["grade"] == 4
        # pas de résultat d'élève dans le sélecteur : des effectifs seulement
        assert set(c4a) == {"id", "name", "grade", "subject", "n_students", "last_checkin_at"}
    finally:
        teardown()


def test_opening_a_class_or_a_student_is_audited():
    client, ids, s = build()
    try:
        r = client.get(f"/super/context?classroom_id={ids['c4a']}", headers=auth(ids["sup"]))
        assert r.status_code == 200 and r.json()["school"]["id"] == str(ids["a1"]) and r.json()["student"] is None
        r = client.get(f"/super/context?classroom_id={ids['c4a']}&student_id={ids['child']}", headers=auth(ids["sup"]))
        assert r.status_code == 200 and r.json()["student"]["id"] == str(ids["child"])
        actions = [(a.action, a.user_id, a.school_id) for a in s.execute(select(AuditLog)).scalars()
                   if a.action.startswith("super.")]
        assert ("super.open_classroom", ids["sup"], ids["a1"]) in actions
        assert ("super.open_student", ids["sup"], ids["a1"]) in actions
        # un élève d'une autre classe ne s'ouvre pas sous cette classe
        assert client.get(f"/super/context?classroom_id={ids['c4a']}&student_id={ids['st4z']}",
                          headers=auth(ids["sup"])).status_code == 404
    finally:
        teardown()
