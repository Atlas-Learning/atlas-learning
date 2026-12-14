"""Retours du test des 11 rôles (2026-12) — lot E : fonctions absentes.

Chaque nouvel endpoint a son test d'accès croisé entre écoles (invariant 7)."""
from datetime import date, timedelta

from src.models.base import AnswerFormat, ItemOrigin, ItemStatus
from src.models.homework import Homework
from src.models.item import Item
from src.models.measurement import School
from src.models.requests import LessonRequest
from tests.phase_d_fixtures import auth, build, teardown


def test_lesson_request_is_idempotent_and_tenant_scoped():
    client, ids, s = build()
    try:
        url = f"/classrooms/{ids['c4a']}/lesson-requests"
        body = {"competency_id": str(ids["R4"])}
        assert client.post(url, json=body, headers=auth(ids["t4b"])).status_code == 403   # autre classe
        assert client.post(url, json=body, headers=auth(ids["t4x"])).status_code == 403   # autre école
        r1 = client.post(url, json=body, headers=auth(ids["t4a"]))
        r2 = client.post(url, json=body, headers=auth(ids["t4a"]))
        assert r1.status_code == r2.status_code == 200
        assert s.query(LessonRequest).count() == 1
        got = client.get(url, headers=auth(ids["t4a"])).json()["requested"]
        assert str(ids["R4"]) in got
        assert client.get(url, headers=auth(ids["t4x"])).status_code == 403
        # équipe Atlas : agrégé par compétence, sans classe ni école nommée
        assert client.get("/lesson-requests", headers=auth(ids["t4a"])).status_code == 403
        agg = client.get("/lesson-requests", headers=auth(ids["sup"])).json()["requests"][str(ids["R4"])]
        assert (agg["n_classes"], agg["n_schools"], agg["code"]) == (1, 1, "M.G4.EQ")
        assert "classroom_id" not in agg and "school_id" not in agg
    finally:
        teardown()


def test_support_requests_reach_the_console_and_stay_in_their_school():
    client, ids, s = build()
    try:
        url = f"/schools/{ids['a1']}/support-requests"
        body = {"kind": "seats", "message": "We need 20 more seats for Grade 5."}
        assert client.post(url, json=body, headers=auth(ids["t4a"])).status_code == 403      # enseignant
        assert client.post(url, json=body, headers=auth(ids["lead_b"])).status_code == 403   # autre org
        assert client.post(url, json={"kind": "nope", "message": "x"}, headers=auth(ids["ped"])).status_code == 400
        r = client.post(url, json=body, headers=auth(ids["ped"]))
        assert r.status_code == 201 and r.json()["status"] == "open"
        assert client.post(url, json={"kind": "document", "message": "DPA please"},
                           headers=auth(ids["it"])).status_code == 201   # admin IT de l'organisation
        assert len(client.get(url, headers=auth(ids["ped"])).json()["requests"]) == 2
        assert client.get(f"/schools/{ids['b1']}/support-requests", headers=auth(ids["ped"])).status_code == 403
        assert client.get("/console/support-requests", headers=auth(ids["ped"])).status_code == 403
        rows = client.get("/console/support-requests", headers=auth(ids["sup"])).json()["requests"]
        assert {x["school_name"] for x in rows} == {"A1"} and len(rows) == 2
        done = client.post(f"/console/support-requests/{rows[0]['id']}/resolve", json={"note": "Done"},
                           headers=auth(ids["sup"])).json()
        assert done["status"] == "done"
        assert len(client.get("/console/support-requests", headers=auth(ids["sup"])).json()["requests"]) == 1
    finally:
        teardown()


def test_it_people_lists_the_school_only():
    client, ids, s = build()
    try:
        out = client.get(f"/it/schools/{ids['a1']}/people", headers=auth(ids["it"])).json()
        assert len(out["students"]) == 18 and {"4A", "4B", "4C", "5A"} >= {c for r in out["students"] for c in r["classes"]}
        assert {t["email"] for t in out["teachers"]} == {"t4a@a1.io", "t4b@a1.io"}
        assert client.get(f"/it/schools/{ids['b1']}/people", headers=auth(ids["it"])).status_code == 403
        assert client.get(f"/it/schools/{ids['a1']}/people", headers=auth(ids["t4a"])).status_code == 403
    finally:
        teardown()


def test_family_status_for_teacher():
    client, ids, s = build()
    try:
        url = f"/classrooms/{ids['c4a']}/family-status"
        off = client.get(url, headers=auth(ids["t4a"])).json()
        assert off["enabled"] is False and off["next_send_on"] is None and off["students"] >= off["families_linked"] >= 0
        s.get(School, ids["a1"]).family_mail_enabled = True; s.commit()
        out = client.get(url, headers=auth(ids["t4a"])).json()
        assert out["enabled"] and date.fromisoformat(out["next_send_on"]).day <= 7
        assert client.get(url, headers=auth(ids["t4x"])).status_code == 403
    finally:
        teardown()


def test_homework_can_be_extended_and_reminded_by_its_teacher_only():
    client, ids, s = build()
    try:
        due = date.today() + timedelta(days=3)
        hw = client.post(f"/classrooms/{ids['c4a']}/homework", headers=auth(ids["t4a"]),
                         json={"competency_ids": [str(ids["R4"])], "n_questions": 5, "due_on": due.isoformat()}).json()
        url = f"/homework/{hw['id']}"
        later = (due + timedelta(days=7)).isoformat()
        assert client.patch(url, json={"due_on": later}, headers=auth(ids["t4x"])).status_code == 403
        assert client.patch(url, json={"due_on": "2020-01-01"}, headers=auth(ids["t4a"])).status_code == 400
        out = client.patch(url, json={"due_on": later, "note": "Show your working"}, headers=auth(ids["t4a"])).json()
        assert out["due_on"] == later and out["note"] == "Show your working"
        assert client.post(url + "/remind", headers=auth(ids["t4b"])).status_code == 403
        r = client.post(url + "/remind", headers=auth(ids["t4a"])).json()
        assert r["reminded"] == 6 and s.get(Homework, __import__("uuid").UUID(hw["id"])).reminded_at is not None
    finally:
        teardown()


def test_school_item_duplicate_gives_an_editable_private_copy():
    client, ids, s = build()
    try:
        it = Item(competency_id=ids["R4"], content_en={"stem": "What is 1/2 + 1/4?", "answer": "3/4"},
                  answer_format=AnswerFormat.SHORT, difficulty_prior=1500.0, status=ItemStatus.CLASS_USE,
                  origin=ItemOrigin.SCHOOL, owner_school_id=ids["a1"], owner_user_id=ids["t4a"],
                  share_scope="department", n_responses=4)
        s.add(it); s.commit()
        got = client.get(f"/school-items/{it.id}", headers=auth(ids["t4b"])).json()
        assert got["author_email"] == "t4a@a1.io" and got["content_editable"] is False
        assert client.post(f"/school-items/{it.id}/duplicate", headers=auth(ids["t4x"])).status_code in (403, 404)
        copy = client.post(f"/school-items/{it.id}/duplicate", headers=auth(ids["t4b"])).json()
        assert copy["mine"] and copy["share_scope"] == "private" and copy["content_editable"]
        assert copy["content_en"]["stem"] == "What is 1/2 + 1/4?"
    finally:
        teardown()
