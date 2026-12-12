"""F6 · Exercices hors maths : le staff Atlas écrit ou fait proposer des questions pour une
matière sans gabarit ; elles suivent la machine à états (relecture par une autre personne,
arabe validé, activation) puis sont servies en session de cette matière. Les maths gardent
leurs gabarits."""
import json
import uuid

from sqlalchemy import select

from src.imports import ai as ai_mod
from src.models.audit import AuditLog
from src.models.base import CompetencyStatus, ItemOrigin, ItemStatus, Role
from src.models.competency import Competency
from src.models.item import Item
from src.models.measurement import Student
from src.models.org import AppUser, Membership
from src.models.subject import SubjectArea
from tests.phase_d_fixtures import auth, build, teardown


def _setup(s):
    s.add(SubjectArea(code="SCIENCE", name_en="Science", name_ar="العلوم")); s.flush()
    c = Competency(code="SCI.G4.MAT.STATES", label_en="Name the states of matter", label_ar="تسمية حالات المادة",
                   subject="SCIENCE", grade=4, difficulty_prior=1500.0, status=CompetencyStatus.ACTIVE)
    s.add(c)
    rev = AppUser(email="relecteur@atlas.io"); s.add(rev); s.flush()
    s.add(Membership(user_id=rev.id, role=Role.CONTENT_REVIEWER)); s.commit()
    return c, rev


MCQ = {"answer_format": "MCQ", "stem_en": "Which of these is a gas?", "stem_ar": "أيٌّ مما يلي غاز؟",
       "options": ["Ice", "Juice", "Steam", "Sand"], "options_ar": ["الجليد", "العصير", "البخار", "الرمل"],
       "answer": "Steam"}


def test_staff_only_and_maths_keeps_its_templates():
    client, ids, s = build()
    try:
        c, rev = _setup(s)
        body = {"competency_id": str(c.id), **MCQ}
        for who in ("t4a", "ped", "lead", "it", "ga", "parent"):
            assert client.post("/atlas/questions", json=body, headers=auth(ids[who])).status_code == 403, who
            assert client.get("/atlas/questions?subject=SCIENCE", headers=auth(ids[who])).status_code == 403, who
        # maths : ni écriture, ni couverture, ni liste
        h = auth(rev.id)
        assert client.post("/atlas/questions", json={**body, "competency_id": str(ids["R4"])}, headers=h).status_code == 400
        assert client.get("/atlas/questions?subject=MATH", headers=h).status_code == 400
        assert [x["code"] for x in client.get("/atlas/questions/subjects", headers=h).json()["subjects"]] == ["SCIENCE"]
        # validations héritées de l'import
        bad = client.post("/atlas/questions", json={**body, "answer": "Water"}, headers=h)
        assert bad.status_code == 400 and "options" in bad.json()["detail"]
        assert client.post("/atlas/questions", json={**body, "competency_id": str(uuid.uuid4())}, headers=h).status_code == 400
    finally:
        teardown()


def test_written_question_goes_through_four_eyes_review_then_is_served():
    client, ids, s = build()
    try:
        c, rev = _setup(s)
        sup, h_rev = auth(ids["sup"]), auth(rev.id)
        # le relecteur écrit une question sans arabe, puis une avec
        r = client.post("/atlas/questions", json={"competency_id": str(c.id), **MCQ}, headers=h_rev)
        assert r.status_code == 200 and r.json()["status"] == "ai_generated"
        iid = r.json()["item_id"]
        it = s.get(Item, uuid.UUID(iid))
        assert it.origin == ItemOrigin.AUTHORED and it.provenance["author_id"] == str(rev.id)
        cov = client.get("/atlas/questions?subject=SCIENCE", headers=h_rev).json()["skills"][0]
        assert cov["in_review"] == 1 and cov["active"] == 0
        # file de revue : source « new » ; l'auteur ne voit pas « approve » et ne peut pas approuver
        q = client.get("/ops/review?source=new", headers=h_rev).json()
        assert q["counts"]["new"] == 1
        entry = q["groups"][0]["items"][0]
        assert "approve" not in entry["actions"]
        url = f"/items/{iid}/transition"
        assert client.post(url, json={"target": "human_reviewed"}, headers=h_rev).status_code == 403
        assert client.post(url, json={"target": "human_reviewed"}, headers=sup).status_code == 200
        # le linguiste (ici le super admin) valide l'arabe, puis activation
        assert client.post(f"/linguist/items/{iid}/validate", headers=sup).status_code == 200
        assert client.post(url, json={"target": "active"}, headers=sup).status_code == 200
        s.expire_all()
        assert s.get(Item, uuid.UUID(iid)).status == ItemStatus.ACTIVE
        # un élève fait une session de sciences : la question est servie, la session se termine
        st = s.get(Student, ids["child"])
        u = AppUser(email="child@a1.io"); s.add(u); s.flush()
        s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id)); st.user_id = u.id; s.commit()
        hs = auth(u.id)
        sid = client.post("/sessions", json={"student_id": str(st.id), "subject": "SCIENCE", "locale": "ar"},
                          headers=hs).json()["session_id"]
        nxt = client.get(f"/sessions/{sid}/next-item", headers=hs).json()
        assert nxt["item_id"] == iid
        done = client.post(f"/sessions/{sid}/responses", json={"item_id": iid, "selected": "البخار"}, headers=hs)
        assert done.status_code == 200
        assert client.get(f"/sessions/{sid}/next-item", headers=hs).json()["done"]
        actions = {a for (a,) in s.execute(select(AuditLog.action).where(AuditLog.action.like("atlas.%"))).all()}
        assert "atlas.question_create" in actions
    finally:
        teardown()


def test_ai_proposals_send_only_the_skill_and_enter_review():
    client, ids, s = build()
    try:
        c, rev = _setup(s)
        h = auth(rev.id)
        body = {"competency_id": str(c.id), "n": 2}
        assert client.post("/atlas/questions/propose", json=body, headers=h).status_code == 503
        client.post("/atlas/questions", json={"competency_id": str(c.id), **MCQ}, headers=h)
        out = {"items": [
            {"competency": "WHATEVER", "answer_format": "MCQ", "stem_en": "Ice is a…", "stem_ar": "الجليد مادة…",
             "options": ["solid", "liquid", "gas"], "options_ar": ["صلبة", "سائلة", "غازية"], "answer": "solid"},
            {"competency": "WHATEVER", "answer_format": "SHORT", "stem_en": "Name the gas form of water.",
             "stem_ar": "ما اسم الحالة الغازية للماء؟", "options": [], "options_ar": [], "answer": "steam"},
            {"competency": "WHATEVER", "answer_format": "SHORT", "stem_en": "extra", "stem_ar": "", "options": [],
             "options_ar": [], "answer": "x"}]}
        fake = ai_mod.FakeImportClient(json.dumps(out))
        ai_mod.set_client(fake)
        assert client.post("/atlas/questions/propose", json=body, headers=auth(ids["it"])).status_code == 403
        r = client.post("/atlas/questions/propose", json=body, headers=h)
        assert r.status_code == 200 and r.json()["n"] == 2                      # limité au nombre demandé
        (call,) = fake.calls
        ins = call["instruction"]
        assert "SCI.G4.MAT.STATES" in ins and "Which of these is a gas?" in ins  # compétence + énoncés existants
        for secret in ("child", "@a1.io", str(ids["child"]), "Adam"):
            assert secret not in ins                                             # invariant 2
        items = s.execute(select(Item).where(Item.origin == ItemOrigin.AI_PROPOSED)).scalars().all()
        assert len(items) == 2 and all(i.status == ItemStatus.AI_GENERATED and i.competency_id == c.id for i in items)
        assert all(i.provenance["ai_model"] == "fake-import-model" for i in items)
        # proposée par l'IA : la personne qui l'a demandée peut la relire (pas l'autrice)
        q = client.get("/ops/review?source=new", headers=h).json()
        acts = {e["item_id"]: e["actions"] for g in q["groups"] for e in g["items"]}
        assert all("approve" in acts[str(i.id)] for i in items)
        # maths refusées, sortie invalide → 422 sans rien créer
        assert client.post("/atlas/questions/propose", json={"competency_id": str(ids["R4"])}, headers=h).status_code == 400
        ai_mod.set_client(ai_mod.FakeImportClient(json.dumps({"items": [{"answer_format": "MCQ", "stem_en": "x",
                                                                          "options": ["a"], "answer": "b"}]})))
        assert client.post("/atlas/questions/propose", json=body, headers=h).status_code == 422
        assert len(s.execute(select(Item).where(Item.origin == ItemOrigin.AI_PROPOSED)).scalars().all()) == 2
    finally:
        ai_mod.set_client(None)
        teardown()
