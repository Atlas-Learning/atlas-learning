"""Décision du 2026-12-15 : l'éducation islamique est masquée aux écoles au lancement."""
import uuid

from src.items.subject_seed import seed_subject
from src.models.org import Classroom
from src.models.subject import SubjectArea, is_hidden
from src.onboarding.individual import subject_options
from tests.phase_d_fixtures import auth, build, teardown


def test_islamic_education_arrives_hidden_and_is_offered_nowhere():
    client, ids, s = build()
    try:
        seed_subject(s, "ISL")
        seed_subject(s, "SCI")
        s.commit()
        assert is_hidden(s, "ISL") and not is_hidden(s, "SCI")
        codes = {o["code"] for g in range(0, 13) for o in subject_options(s, g)}
        assert "ISL" not in codes and "SCI" in codes
        # aucune classe ne peut la prendre, même depuis la console
        r = client.patch(f"/console/classrooms/{ids['c4a']}", json={"subject": "ISL"}, headers=auth(ids["sup"]))
        assert r.status_code == 400 and "masquée" in r.text
        subs = {x["code"]: x for x in client.get("/super/subjects", headers=auth(ids["sup"])).json()["subjects"]}
        assert subs["ISL"]["hidden"] is True and subs["SCI"]["hidden"] is False
    finally:
        teardown()


def test_super_admin_toggles_visibility_with_guards():
    client, ids, s = build()
    try:
        seed_subject(s, "ISL")
        s.commit()
        url = "/super/subjects/ISL/visibility"
        for who in ("t4a", "ped", "it", "ga", "lead", "parent"):
            assert client.post(url, json={"hidden": False}, headers=auth(ids[who])).status_code == 403, who
        h = auth(ids["sup"])
        assert client.post(url, json={"hidden": False}, headers=h).json() == {"code": "ISL", "hidden": False}
        assert "ISL" in {o["code"] for o in subject_options(s, 4)}
        # une matière suivie par une classe ne se masque pas
        cls = s.get(Classroom, uuid.UUID(str(ids["c4a"])))
        cls.subject = "ISL"; s.commit()
        assert client.post(url, json={"hidden": True}, headers=h).status_code == 409
        cls.subject = "MATH"; s.commit()
        assert client.post(url, json={"hidden": True}, headers=h).json()["hidden"] is True
        assert client.post("/super/subjects/MATH/visibility", json={"hidden": True}, headers=h).status_code in (400, 404)
        assert client.post("/super/subjects/NOPE/visibility", json={"hidden": True}, headers=h).status_code == 404
        assert s.get(SubjectArea, "ISL").hidden is True
    finally:
        teardown()
