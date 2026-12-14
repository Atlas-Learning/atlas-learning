"""Phase K, K8 : compte d'un enseignant individuel (aperçu, export, nouvelle année, suppression,
« Atlas pour mon école », invitation d'un collègue)."""
import json
import uuid

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api import app as appmod
from src.imports import ai
from src.models.audit import AuditLog
from src.models.checkin import CheckIn
from src.models.credits import CreditEntry
from src.models.identity import AuthSession, StudentCard, UserIdentity
from src.models.measurement import Response, School, Student
from src.models.org import AppUser, Classroom, Membership, Organization
from src.models.payments import AIPassOrder
from src.models.requests import SupportRequest
from src.models.assistant import AssistantThread
from src.notify.email import FakeEmailSender
from tests.test_ai_pass import buy, play
from tests.test_credits import REPLY, ask, thread
from tests.test_identity_sessions import SUPER, TEACHER, world  # noqa: F401  (fixture `world`)
from tests.test_individual_signup import seed_subjects
from tests.test_student_cards import as_student, card_of, enter, teacher


@pytest.fixture()
def home(world, monkeypatch):
    client, engine, ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET", raising=False)
    seed_subjects(engine)
    h, classes = teacher(client, "maya@gmail.com")
    outbox = FakeEmailSender()
    appmod.app.dependency_overrides[appmod.get_email_sender] = lambda: outbox
    ai.set_client(ai.FakeImportClient(REPLY))
    yield client, engine, h, classes, outbox
    ai.set_client(None)


def lived_in(client, engine, h, classes):
    """Un espace qui a servi : deux élèves, une réponse, une conversation, un achat."""
    client.post("/me/students", json={"names": ["Amira", "Omar"]}, headers=h)
    me = client.get("/me", headers=h).json()
    ask(client, h, thread(client, h, me["schools"][0]["id"]))
    order = buy(client, h).json()["order_id"]
    play(client, order, "paid")
    hs = as_student(enter(client, token=card_of(client, h, "Amira")["qr_url"].split("#k=")[1]))
    ci = client.post(f"/classrooms/{classes[0]}/checkins", json={}, headers=h).json()
    sess = client.post(f"/checkins/{ci['id']}/enter", json={}, headers=hs).json()
    nxt = client.get(f"/sessions/{sess['session_id']}/next", headers=hs)
    if nxt.status_code == 200 and nxt.json().get("item"):
        item = nxt.json()["item"]
        client.post(f"/sessions/{sess['session_id']}/answer", json={"item_id": item["id"], "answer": "1"}, headers=hs)
    return me, order, hs


def test_my_account_shows_sign_in_plan_and_group(home):
    client, engine, h, _classes, _outbox = home
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    a = client.get("/me/account", headers=h).json()
    assert a["email"] == "maya@gmail.com" and a["group"] == "4B" and (a["subjects"], a["students"]) == (1, 1)
    assert a["providers"] == [{"key": "google", "linked": False}, {"key": "microsoft", "linked": False}]
    assert a["plan"] == {"name": "Atlas One", "max_groups": 1, "max_students": 100, "ai_credits_month": 15}
    with Session(bind=engine) as s:
        uid = s.execute(select(AppUser.id).where(AppUser.email == "maya@gmail.com")).scalar_one()
        s.add(UserIdentity(user_id=uid, provider="google", issuer="https://accounts.google.com", subject="g-1", email="maya@gmail.com"))
        s.commit()
    assert client.get("/me/account", headers=h).json()["providers"][0] == {"key": "google", "linked": True}
    assert client.patch("/me/account", json={"lang": "ar"}, headers=h).json()["lang"] == "ar"
    assert client.get("/me", headers=h).json()["lang"] == "ar"
    assert client.patch("/me/account", json={"lang": "fr"}, headers=h).status_code == 400


def test_export_holds_what_atlas_keeps_and_no_secret(home):
    client, engine, h, classes, _outbox = home
    me, order, _hs = lived_in(client, engine, h, classes)
    card = card_of(client, h, "Amira")
    ex = client.get("/me/export", headers=h).json()
    assert ex["account"]["email"] == "maya@gmail.com" and {t["document"] for t in ex["account"]["terms"]} == {
        "terms", "privacy", "teacher_attestation"}
    assert ex["group"]["name"] == "4B" and [c["subject"] for c in ex["group"]["classes"]] == ["MATH"]
    assert sorted(st["student"]["name"] for st in ex["students"]) == ["Amira", "Omar"]
    for st in ex["students"]:                                 # invariant 3 : mesuré et confiance à côté de toute mesure
        assert all({"measured", "confidence"} <= set(a) for a in st["abilities"])
    kinds = [c["kind"] for c in ex["credits"]]
    assert kinds.count("grant") == 1 and kinds.count("purchase") == 1 and "debit" in kinds
    (bought,) = ex["ai_pass"]
    assert bought["status"] == "paid" and bought["receipt_no"].startswith("AP-") and bought["amount_minor"] == 5500
    blob = json.dumps(ex)
    assert card["code"] not in blob and card["qr_url"].split("#k=")[1] not in blob            # aucun secret de carte
    with Session(bind=engine) as s:
        assert s.execute(select(AuditLog).where(AuditLog.action == "account.exported")).first() is not None


def test_a_new_year_removes_the_students_and_keeps_classes_and_exercises(home):
    client, engine, h, classes, _outbox = home
    lived_in(client, engine, h, classes)
    client.post("/me/start/cards-handed", headers=h)
    assert client.post("/me/students/clear", json={"confirm": "delete"}, headers=h).status_code == 400    # mot exact
    assert client.get("/me/students", headers=h).json()["count"] == 2
    assert client.post("/me/students/clear", json={"confirm": "DELETE"}, headers=h).json() == {"removed": 2}
    assert client.get("/me/students", headers=h).json()["count"] == 0
    start = client.get("/me/start", headers=h).json()
    assert (start["students"], start["cards_handed"]) == (0, False)                         # les cartes sont à redistribuer
    assert [c["id"] for c in client.get("/me", headers=h).json()["classrooms"]] == classes   # classes gardées
    with Session(bind=engine) as s:
        assert s.execute(select(func.count()).select_from(Student)).scalar_one() == 0
        assert s.execute(select(func.count()).select_from(StudentCard)).scalar_one() == 0
        assert s.execute(select(func.count()).select_from(Response)).scalar_one() == 0
        assert s.execute(select(AppUser).where(AppUser.email.like("card-%"))).first() is None
        assert s.execute(select(func.count()).select_from(AssistantThread)).scalar_one() == 1  # son travail reste
    assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 100                 # ses crédits aussi
    assert client.post("/me/students", json={"names": ["Layla"]}, headers=h).status_code == 201


def test_deleting_the_account_erases_the_space_and_keeps_the_receipts(home):
    client, engine, h, classes, _outbox = home
    me, order, hs = lived_in(client, engine, h, classes)
    b, classes_b = teacher(client, "noor@gmail.com", name="5C")
    client.post("/me/students", json={"names": ["Zayed"]}, headers=b)
    card = card_of(client, h, "Omar")
    assert client.post("/me/account/delete", json={"confirm": ""}, headers=h).status_code == 400
    assert client.post("/me/account/delete", json={"confirm": "Delete"}, headers=h).status_code == 400
    assert client.get("/me/account", headers=h).status_code == 200                           # rien n'a bougé
    r = client.post("/me/account/delete", json={"confirm": "DELETE"}, headers=h)
    assert r.status_code == 200 and r.json() == {"deleted": True, "students": 2, "receipts_kept": 1}
    # plus rien ne s'ouvre : ni l'enseignant, ni son élève, ni la carte
    assert client.get("/me", headers=h).status_code == 401 and client.get("/me", headers=hs).status_code == 401
    assert enter(client, login_id=card["login_id"], code=card["code"]).status_code == 401
    uid, school_id = uuid.UUID(me["user_id"]), uuid.UUID(me["schools"][0]["id"])
    with Session(bind=engine) as s:
        assert s.get(AppUser, uid) is None and s.get(School, school_id) is None
        assert s.execute(select(AppUser).where(AppUser.email == "maya@gmail.com")).first() is None
        for model, col in ((Classroom, Classroom.school_id), (Student, Student.school_id), (StudentCard, StudentCard.school_id),
                           (Response, Response.school_id), (CheckIn, CheckIn.school_id), (AssistantThread, AssistantThread.school_id),
                           (Membership, Membership.school_id)):
            assert s.execute(select(func.count()).select_from(model).where(col == school_id)).scalar_one() == 0, model.__name__
        assert s.execute(select(func.count()).select_from(CreditEntry).where(CreditEntry.user_id == uid)).scalar_one() == 0
        assert s.execute(select(func.count()).select_from(AuthSession).where(AuthSession.user_id == uid)).scalar_one() == 0
        assert s.execute(select(AppUser).where(AppUser.email.like("card-%"))).scalars().all().__len__() == 1   # l'élève de B
        o = s.get(AIPassOrder, uuid.UUID(order))                # le reçu reste, détaché du compte
        assert o is not None and o.user_id is None and o.status == "paid" and o.receipt_no and o.buyer_email == "maya@gmail.com"
        log = s.execute(select(AuditLog).where(AuditLog.action == "account.deleted")).scalar_one()
        assert log.user_id is None and "maya" not in json.dumps(log.details)
        assert s.execute(select(func.count()).select_from(Organization).where(Organization.org_type == "individual")).scalar_one() == 1
    # l'autre espace est intact
    assert client.get("/me/students", headers=b).json()["count"] == 1
    assert [c["id"] for c in client.get("/me", headers=b).json()["classrooms"]] == classes_b
    # la même adresse peut repartir de zéro
    again, _ = teacher(client, "maya@gmail.com")
    assert client.get("/me/credits", headers=again).json()["pass"]["left"] == 0


def test_atlas_for_my_school_reaches_the_console_and_an_invitation_keeps_no_address(home):
    client, engine, h, _classes, outbox = home
    bad = [{"school_name": "", "role": "teacher", "email": "m@x.com"}, {"school_name": "Al Noor", "role": "boss", "email": "m@x.com"},
           {"school_name": "Al Noor", "role": "teacher", "email": "nope"}]
    for body in bad:
        assert client.post("/me/school-interest", json=body, headers=h).status_code == 400, body
    r = client.post("/me/school-interest", json={"school_name": " Al Noor  Academy ", "role": "teacher", "email": "maya@alnoor.example",
                                                 "note": "Talk to the head of primary"}, headers=h)
    assert r.status_code == 201 and r.json() == {"sent": True}
    client.cookies.clear()
    ops = {"authorization": f"Bearer {client.post('/dev/login', json={'email': SUPER}).json()['token']}"}
    seen = client.get("/console/support-requests", headers=ops).json()["requests"]
    (req,) = [x for x in seen if x["kind"] == "school"]
    assert "Al Noor Academy" in req["message"] and "maya@alnoor.example" in req["message"] and "head of primary" in req["message"]
    # invitation : un e-mail, le lien d'inscription, aucune adresse gardée
    for email in ("nope", "maya@gmail.com", "a@b"):
        assert client.post("/me/invite", json={"email": email}, headers=h).status_code == 400, email
    assert client.post("/me/invite", json={"email": "Sara@School.example"}, headers=h).status_code == 201
    (mail,) = outbox.sent
    assert mail["to"] == "sara@school.example" and "http://localhost:3000/signup" in mail["text"]
    with Session(bind=engine) as s:
        log = s.execute(select(AuditLog).where(AuditLog.action == "account.colleague_invited")).scalar_one()
        assert "sara" not in json.dumps(log.details or {}).lower()
        assert s.execute(select(AppUser).where(AppUser.email == "sara@school.example")).first() is None
    for _ in range(4):
        client.post("/me/invite", json={"email": "x@school.example"}, headers=h)
    assert client.post("/me/invite", json={"email": "y@school.example"}, headers=h).status_code == 429   # pas un outil d'envoi en masse


def test_the_account_screens_are_closed_to_everyone_else(home):
    """Invariant 7 : un enseignant d'école, le staff, un élève et un visiteur n'ont pas ces actions."""
    client, engine, h, _classes, _outbox = home
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    hs = as_student(enter(client, token=card_of(client, h, "Amira")["qr_url"].split("#k=")[1]))
    client.cookies.clear()
    others = [hs] + [{"authorization": f"Bearer {client.post('/dev/login', json={'email': e}).json()['token']}"} for e in (TEACHER, SUPER)]
    calls = [("get", "/me/account", None), ("patch", "/me/account", {"lang": "ar"}), ("get", "/me/export", None),
             ("post", "/me/students/clear", {"confirm": "DELETE"}), ("post", "/me/account/delete", {"confirm": "DELETE"}),
             ("post", "/me/school-interest", {"school_name": "X", "role": "teacher", "email": "a@b.co"}),
             ("post", "/me/invite", {"email": "a@b.co"})]
    for who in others:
        for method, path, body in calls:
            r = getattr(client, method)(path, headers=who, **({"json": body} if body else {}))
            assert r.status_code == 403 and r.json()["detail"] == {"reason": "not_individual"}, (path, r.status_code)
    for method, path, body in calls:
        assert getattr(client, method)(path, **({"json": body} if body else {})).status_code == 401, path
    assert client.get("/me/students", headers=h).json()["count"] == 1                         # rien n'a été touché
    with Session(bind=engine) as s:
        assert s.execute(select(func.count()).select_from(AppUser).where(AppUser.email.in_([TEACHER, SUPER]))).scalar_one() == 2
