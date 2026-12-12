"""F3 · Devoirs maison : l'enseignant assigne, l'élève répond sans code, les réponses comptent
dans la mesure avec la source `home` (Q23), l'enseignant suit ; isolation entre écoles."""
from datetime import date, timedelta

from sqlalchemy import select

from src.models.base import AnswerFormat, ItemStatus, Role
from src.models.item import Item
from src.models.homework import Homework
from src.models.measurement import Response, Student, StudentCompetencyAbility
from src.models.org import AppUser, Membership
from tests.phase_d_fixtures import auth, build, teardown

DUE = (date.today() + timedelta(days=3)).isoformat()


def _student_account(s, ids, key="child", email="child@a1.io"):
    st = s.get(Student, ids[key])
    u = AppUser(email=email); s.add(u); s.flush()
    s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id)); st.user_id = u.id
    s.commit()
    return u, st


def _assign(client, ids, who="t4a", **kw):
    body = {"competency_ids": [str(ids["R4"])], "n_questions": 3, "due_on": DUE, **kw}
    return client.post(f"/classrooms/{ids['c4a']}/homework", json=body, headers=auth(ids[who]))


def test_assign_rules_and_cross_school_isolation():
    client, ids, s = build()
    try:
        assert _assign(client, ids).status_code == 200
        # seuls l'enseignant de la classe et le super admin assignent
        for who in ("t4b", "t4x", "ped", "lead", "it", "parent"):
            assert _assign(client, ids, who=who).status_code == 403, who
        assert _assign(client, ids, who="sup").status_code == 200
        # validations
        assert _assign(client, ids, n_questions=50).status_code == 400
        assert _assign(client, ids, due_on=(date.today() - timedelta(days=1)).isoformat()).status_code == 400
        assert _assign(client, ids, student_ids=[str(ids["st4z"])]).status_code == 400   # élève d'une autre classe
        # lecture : la classe et sa direction ; jamais une autre école
        url = f"/classrooms/{ids['c4a']}/homework"
        assert client.get(url, headers=auth(ids["t4a"])).status_code == 200
        assert client.get(url, headers=auth(ids["ped"])).status_code == 200
        assert client.get(url, headers=auth(ids["t4x"])).status_code == 403
        assert client.get(url, headers=auth(ids["lead_b"])).status_code == 403
        hid = client.get(url, headers=auth(ids["t4a"])).json()["homework"][0]["id"]
        assert client.get(f"/homework/{hid}", headers=auth(ids["t4x"])).status_code == 403
        assert client.delete(f"/homework/{hid}", headers=auth(ids["ped"])).status_code == 403
    finally:
        teardown()


def test_student_does_homework_without_code_and_it_counts_with_home_source():
    client, ids, s = build()
    try:
        for k in range(4):   # la fixture n'a qu'une question sur R4 : de quoi tenir 3 questions
            s.add(Item(competency_id=ids["R4"], content_en={"stem": f"q{k}", "options": ["1", "2"], "answer": "1"},
                       answer_format=AnswerFormat.MCQ, difficulty_prior=1500.0, status=ItemStatus.ACTIVE, ar_validated=True))
        s.commit()
        hid = _assign(client, ids).json()["id"]
        u, st = _student_account(s, ids)
        h = auth(u.id)
        mine = client.get("/me/homework", headers=h).json()["homework"]
        assert [x["id"] for x in mine] == [hid] and mine[0]["status"] == "not_started"
        r = client.post(f"/homework/{hid}/start", json={"locale": "en"}, headers=h)
        assert r.status_code == 200
        sid = r.json()["session_id"]
        # reprendre renvoie la même session
        assert client.post(f"/homework/{hid}/start", json={"locale": "en"}, headers=h).json()["session_id"] == sid
        before = {a.competency_id: a.n_direct for a in s.execute(select(StudentCompetencyAbility).where(
            StudentCompetencyAbility.student_id == st.id)).scalars()}
        nxt = client.get(f"/sessions/{sid}/next-item", headers=h).json()
        n = 0
        while not nxt.get("done") and n < 10:
            opts = (nxt["content_en"] or {}).get("options") or ["1"]
            nxt = client.post(f"/sessions/{sid}/responses", json={"item_id": nxt["item_id"], "selected": opts[0]}, headers=h).json()
            n += 1
        assert nxt["done"] and n == 3                                   # s'arrête au nombre demandé
        rows = s.execute(select(Response).where(Response.session_id.is_not(None), Response.student_id == st.id)).scalars().all()
        homework_rows = [x for x in rows if str(x.session_id) == sid]
        assert len(homework_rows) == 3 and all(x.source == "home" for x in homework_rows)
        # Q23 : les réponses comptent dans la mesure comme en classe
        after = {a.competency_id: a.n_direct for a in s.execute(select(StudentCompetencyAbility).where(
            StudentCompetencyAbility.student_id == st.id)).scalars()}
        assert after.get(ids["R4"], 0) > before.get(ids["R4"], 0)
        # suivi enseignant
        d = client.get(f"/homework/{hid}", headers=auth(ids["t4a"])).json()
        me = next(x for x in d["students"] if x["student_id"] == str(st.id))
        assert me["status"] == "done" and me["answered"] == 3 and d["n_done"] == 1
        assert client.get("/me/homework", headers=h).json()["homework"][0]["status"] == "done"
    finally:
        teardown()


def test_targeted_homework_and_cancellation():
    client, ids, s = build()
    try:
        u, st = _student_account(s, ids)
        others = [x for x in s.execute(select(Student).where(Student.classroom_id == ids["c4a"])).scalars() if x.id != st.id]
        hid = _assign(client, ids, student_ids=[str(others[0].id)]).json()["id"]
        h = auth(u.id)
        assert client.get("/me/homework", headers=h).json()["homework"] == []
        assert client.post(f"/homework/{hid}/start", json={}, headers=h).status_code == 403
        # un devoir annulé disparaît
        hid2 = _assign(client, ids).json()["id"]
        assert [x["id"] for x in client.get("/me/homework", headers=h).json()["homework"]] == [hid2]
        assert client.delete(f"/homework/{hid2}", headers=auth(ids["t4a"])).status_code == 200
        assert client.get("/me/homework", headers=h).json()["homework"] == []
        assert client.post(f"/homework/{hid2}/start", json={}, headers=h).status_code == 409
        assert s.get(Homework, __import__("uuid").UUID(hid2)).cancelled_at is not None
    finally:
        teardown()
