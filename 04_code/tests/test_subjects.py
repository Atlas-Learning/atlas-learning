"""F4 · Multi-matières : registre des matières, matière d'une classe, et chaque session, check-in,
devoir ou vue de classe ne voit que les compétences de sa matière. Le moteur ne change pas."""
import uuid
from datetime import date, timedelta

from sqlalchemy import select

from src.models.audit import AuditLog
from src.models.base import AnswerFormat, CompetencyStatus, ItemStatus, Role
from src.models.competency import Competency
from src.models.item import Item
from src.models.measurement import Student
from src.models.org import AppUser, Classroom, Membership
from src.models.session import AssessmentSession
from src.models.subject import SubjectArea
from tests.phase_d_fixtures import auth, build, teardown

DUE = (date.today() + timedelta(days=3)).isoformat()


def _science(s):
    """Une matière SCIENCE avec une compétence et des questions actives."""
    s.add(SubjectArea(code="SCIENCE", name_en="Science", name_ar="العلوم")); s.flush()
    c = Competency(code="SCI.G4.MATTER.1", label_en="States of matter", label_ar="حالات المادة",
                   subject="SCIENCE", grade=4, difficulty_prior=1500.0, status=CompetencyStatus.ACTIVE)
    s.add(c); s.flush()
    for k in range(4):
        s.add(Item(competency_id=c.id, content_en={"stem": f"sci{k}", "options": ["a", "b"], "answer": "a"},
                   answer_format=AnswerFormat.MCQ, difficulty_prior=1500.0, status=ItemStatus.ACTIVE,
                   ar_validated=True))
    s.commit()
    return c


def test_only_super_admin_adds_a_subject():
    client, ids, s = build()
    try:
        body = {"code": "science", "name_en": "Science", "name_ar": "العلوم"}
        for who in ("t4a", "ped", "lead", "it", "ga"):
            assert client.post("/super/subjects", json=body, headers=auth(ids[who])).status_code == 403, who
        r = client.post("/super/subjects", json=body, headers=auth(ids["sup"]))
        assert r.status_code == 200 and r.json()["code"] == "SCIENCE"
        assert client.post("/super/subjects", json=body, headers=auth(ids["sup"])).status_code == 409
        assert client.post("/super/subjects", json={**body, "code": "MATH"}, headers=auth(ids["sup"])).status_code == 409
        assert client.post("/super/subjects", json={**body, "code": "x y"}, headers=auth(ids["sup"])).status_code == 400
        assert client.post("/super/subjects", json={**body, "code": "ART", "name_ar": " "},
                           headers=auth(ids["sup"])).status_code == 400
        codes = [x["code"] for x in client.get("/super/subjects", headers=auth(ids["sup"])).json()["subjects"]]
        assert codes == ["MATH", "SCIENCE"]
        assert s.execute(select(AuditLog).where(AuditLog.action == "super.subject_create")).scalar_one()
    finally:
        teardown()


def test_class_subject_scopes_schools_classes_and_competency_list():
    client, ids, s = build()
    try:
        sci = _science(s)
        h = auth(ids["sup"])
        # aucune classe de sciences : aucune école proposée
        assert client.get("/super/schools?subject=SCIENCE", headers=h).json()["schools"] == []
        # la console passe 4C en sciences (super admin seul), c'est journalisé
        url = f"/console/classrooms/{ids['c4c']}"
        assert client.patch(url, json={"subject": "SCIENCE"}, headers=auth(ids["it"])).status_code == 403
        assert client.patch(url, json={"subject": "NOPE"}, headers=h).status_code == 400
        r = client.patch(url, json={"subject": "SCIENCE"}, headers=h)
        assert r.status_code == 200
        assert {c["id"]: c["subject"] for c in r.json()["classes"]}[str(ids["c4c"])] == "SCIENCE"
        assert s.execute(select(AuditLog).where(AuditLog.action == "console.classroom_subject")).scalar_one()
        schools = client.get("/super/schools?subject=SCIENCE", headers=h).json()["schools"]
        assert [x["id"] for x in schools] == [str(ids["a1"])] and schools[0]["n_classes"] == 1
        cls = client.get(f"/super/schools/{ids['a1']}/classrooms?subject=SCIENCE", headers=h).json()["classrooms"]
        assert [c["id"] for c in cls] == [str(ids["c4c"])]
        assert client.get(f"/super/context?classroom_id={ids['c4c']}", headers=h).json()["subject"]["code"] == "SCIENCE"
        # le formulaire de devoirs ne liste que les compétences de la matière de la classe
        nodes = client.get(f"/competencies?classroom_id={ids['c4c']}", headers=h).json()["nodes"]
        assert [n["id"] for n in nodes] == [str(sci.id)]
        math_nodes = client.get(f"/competencies?classroom_id={ids['c4a']}", headers=h).json()["nodes"]
        assert str(sci.id) not in {n["id"] for n in math_nodes} and len(math_nodes) >= 3
    finally:
        teardown()


def test_homework_refuses_a_skill_from_another_subject_and_serves_only_its_subject():
    client, ids, s = build()
    try:
        sci = _science(s)
        s.get(Classroom, ids["c4a"]).subject = "SCIENCE"; s.commit()
        t = auth(ids["t4a"])
        url = f"/classrooms/{ids['c4a']}/homework"
        bad = client.post(url, json={"competency_ids": [str(ids["R4"])], "n_questions": 3, "due_on": DUE}, headers=t)
        assert bad.status_code == 400
        ok = client.post(url, json={"competency_ids": [str(sci.id)], "n_questions": 3, "due_on": DUE}, headers=t)
        assert ok.status_code == 200
        st = s.get(Student, ids["child"])
        u = AppUser(email="child@a1.io"); s.add(u); s.flush()
        s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id)); st.user_id = u.id; s.commit()
        h = auth(u.id)
        sid = client.post(f"/homework/{ok.json()['id']}/start", json={"locale": "en"}, headers=h).json()["session_id"]
        sci_items = {str(i) for i in s.execute(select(Item.id).where(Item.competency_id == sci.id)).scalars()}
        nxt = client.get(f"/sessions/{sid}/next-item", headers=h).json()
        n = 0
        while not nxt.get("done") and n < 10:
            assert nxt["item_id"] in sci_items           # jamais une question de maths
            nxt = client.post(f"/sessions/{sid}/responses", json={"item_id": nxt["item_id"], "selected": "a"},
                              headers=h).json()
            n += 1
        assert n == 3
    finally:
        teardown()


def test_free_session_defaults_to_maths_and_rejects_unknown_subject():
    client, ids, s = build()
    try:
        _science(s)
        st = s.get(Student, ids["child"])
        u = AppUser(email="child@a1.io"); s.add(u); s.flush()
        s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id)); st.user_id = u.id; s.commit()
        h = auth(u.id)
        assert client.post("/sessions", json={"student_id": str(st.id), "subject": "NOPE"}, headers=h).status_code == 400
        sid = client.post("/sessions", json={"student_id": str(st.id)}, headers=h).json()["session_id"]
        assert s.get(AssessmentSession, uuid.UUID(sid)).subject == "MATH"
        nxt = client.get(f"/sessions/{sid}/next-item", headers=h).json()
        if not nxt.get("done"):                       # la fixture peut déjà être « confiante »
            comp = s.execute(select(Competency.subject).join(Item, Item.competency_id == Competency.id)
                             .where(Item.id == uuid.UUID(nxt["item_id"]))).scalar_one()
            assert comp == "MATH"
    finally:
        teardown()
