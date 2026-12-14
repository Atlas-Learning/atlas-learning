"""Phase K, K11 : un enseignant individuel rattache sa classe à son école devenue cliente."""
import uuid

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api import app as appmod
from src.imports import ai
from src.models.assistant import AssistantThread
from src.models.audit import AuditLog
from src.models.checkin import CheckIn
from src.models.identity import StudentCard
from src.models.measurement import Response, School, Student
from src.models.org import AppUser, Classroom, Membership, Organization
from src.notify.email import FakeEmailSender
from src.onboarding import school_link
from tests.test_account import lived_in
from tests.test_credits import REPLY
from tests.test_identity_sessions import SUPER, TEACHER, world  # noqa: F401  (fixture `world`)
from tests.test_individual_signup import seed_subjects
from tests.test_student_cards import card_of, enter, teacher


@pytest.fixture()
def joined(world, monkeypatch):
    """Rana s'inscrit seule avec l'adresse de son école ; plus tard, l'école devient cliente."""
    client, engine, ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET", raising=False)
    seed_subjects(engine)
    h, classes = teacher(client, "rana@newschool.example")
    outbox = FakeEmailSender()
    appmod.app.dependency_overrides[appmod.get_email_sender] = lambda: outbox
    ai.set_client(ai.FakeImportClient(REPLY))
    me, order, hs = lived_in(client, engine, h, classes)
    with Session(bind=engine) as s:
        org = Organization(name="New School Group", domain="newschool.example")
        s.add(org)
        s.flush()
        primary, secondary = School(name="New School Primary", organization_id=org.id), School(name="New School Secondary", organization_id=org.id)
        s.add_all([primary, secondary])
        s.commit()
        school_ids = (str(primary.id), str(secondary.id))
        org_id = org.id
    yield client, engine, h, classes, me, order, hs, school_ids, org_id, outbox
    ai.set_client(None)


def test_the_offer_appears_when_the_school_becomes_a_client_and_later_keeps_everything(joined):
    client, engine, h, classes, me, _order, _hs, school_ids, _org, _outbox = joined
    o = client.get("/me/school-offer", headers=h).json()
    assert (o["available"], o["organization"], o["group"], o["students"], o["seen"]) == (True, "New School Group", "4B", 2, False)
    assert [x["name"] for x in o["schools"]] == ["New School Primary", "New School Secondary"]
    assert client.get("/me", headers=h).json()["school_offer"] == {"organization": "New School Group", "seen": False}
    assert client.post("/me/school-offer/later", headers=h).json() == {"seen": True}
    assert client.get("/me", headers=h).json()["school_offer"]["seen"] is True          # l'offre reste, sans s'imposer
    again = client.get("/me", headers=h).json()
    assert again["individual"] is True and [c["id"] for c in again["classrooms"]] == classes
    assert client.get("/me/students", headers=h).json()["count"] == 2 and client.get("/me/credits", headers=h).json()["monthly"]["of"] == 15
    # sans le geste explicite, rien ne bouge
    assert client.post("/me/school-link", json={"school_id": school_ids[0]}, headers=h).status_code == 400
    assert client.get("/me", headers=h).json()["individual"] is True


def test_linking_moves_the_class_and_its_history_and_closes_the_cards(joined):
    client, engine, h, classes, me, order, hs, school_ids, org_id, _outbox = joined
    card = card_of(client, h, "Amira")
    old_school = uuid.UUID(me["schools"][0]["id"])
    before = {}
    with Session(bind=engine) as s:
        for model in (Response, CheckIn, AssistantThread, Student, Classroom):
            before[model.__name__] = s.execute(select(func.count()).select_from(model).where(model.school_id == old_school)).scalar_one()
    assert before["Student"] == 2 and before["Classroom"] == 1 and before["CheckIn"] == 1 and before["AssistantThread"] == 1
    r = client.post("/me/school-link", json={"school_id": school_ids[0], "confirm": True}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json() == {"linked": True, "school": "New School Primary", "organization": "New School Group", "classes": 1, "students": 2}
    after = client.get("/me", headers=h).json()
    assert after["individual"] is False and after["school_offer"] is None and after["roles"] == ["teacher"]
    assert [c["id"] for c in after["classrooms"]] == classes and after["classrooms"][0]["school_id"] == school_ids[0]
    assert after["plan"]["code"] == "school"
    target = uuid.UUID(school_ids[0])
    with Session(bind=engine) as s:                           # tout l'historique est arrivé dans l'école, rien n'est resté derrière
        for model in (Response, CheckIn, AssistantThread, Student, Classroom):
            assert s.execute(select(func.count()).select_from(model).where(model.school_id == target)).scalar_one() == before[model.__name__], model.__name__
            assert s.execute(select(func.count()).select_from(model).where(model.school_id == old_school)).scalar_one() == 0
        assert s.get(School, old_school) is None
        assert s.execute(select(func.count()).select_from(Organization).where(Organization.org_type == "individual")).scalar_one() == 0
        assert s.execute(select(AssistantThread)).scalar_one().organization_id == org_id
        # les cartes cessent de marcher : plus de carte, plus de compte d'élève ; les élèves restent, sous leur prénom
        assert s.execute(select(func.count()).select_from(StudentCard)).scalar_one() == 0
        assert s.execute(select(AppUser).where(AppUser.email.like("card-%"))).first() is None
        assert sorted(st.first_name for st in s.execute(select(Student).where(Student.school_id == target)).scalars()) == ["Amira", "Omar"]
        (m,) = s.execute(select(Membership).where(Membership.user_id == uuid.UUID(me["user_id"]))).scalars().all()
        assert (m.role.value, m.school_id) == ("teacher", target)
        assert s.execute(select(AuditLog).where(AuditLog.action == "account.school_linked")).scalar_one().details == {"classes": 1, "students": 2}
    assert enter(client, login_id=card["login_id"], code=card["code"]).status_code == 401
    assert client.get("/me", headers=hs).status_code == 401
    # les crédits achetés restent les siens ; le forfait devient celui d'une école
    c = client.get("/me/credits", headers=h).json()
    assert (c["pass"]["left"], c["monthly"]["of"], c["school"], c["pass_available"]) == (100, 100, True, False)
    assert client.get(f"/me/ai-pass/orders/{order}", headers=h).json()["status"] == "paid"
    # sa classe marche comme avant ; les écrans de l'espace individuel se ferment
    assert client.get(f"/classrooms/{classes[0]}/students", headers=h).status_code == 200
    assert len(client.get(f"/classrooms/{classes[0]}/students", headers=h).json()["students"]) == 2
    for path in ("/me/students", "/me/account", "/me/start"):
        assert client.get(path, headers=h).status_code == 403, path
    assert client.post("/me/school-link", json={"school_id": school_ids[0], "confirm": True}, headers=h).status_code == 403


def test_linking_is_refused_without_an_offer_or_to_a_school_of_someone_else(joined):
    """Invariant 7 : on ne se rattache qu'à une école de l'organisation de SON domaine."""
    client, engine, h, _classes, me, _order, _hs, school_ids, _org, _outbox = joined
    with Session(bind=engine) as s:
        other = s.execute(select(School).where(School.name == "Al Noor")).scalar_one()
        other_id = str(other.id)
    for school in (other_id, str(uuid.uuid4()), "not-an-id"):
        r = client.post("/me/school-link", json={"school_id": school, "confirm": True}, headers=h)
        assert r.status_code == 404 and r.json()["detail"] == {"reason": "school"}, school
    assert client.get("/me", headers=h).json()["individual"] is True
    # un enseignant inscrit avec une adresse personnelle n'a pas de proposition
    g, _ = teacher(client, "maya@gmail.com", name="5C")
    assert client.get("/me/school-offer", headers=g).json() == {"available": False}
    assert client.get("/me", headers=g).json()["school_offer"] is None
    assert client.post("/me/school-offer/later", headers=g).status_code == 409
    assert client.post("/me/school-link", json={"school_id": school_ids[0], "confirm": True}, headers=g).json()["detail"] == {"reason": "no_offer"}
    # ni un enseignant d'école, ni le staff, ni un visiteur
    client.cookies.clear()
    for email in (TEACHER, SUPER):
        who = {"authorization": f"Bearer {client.post('/dev/login', json={'email': email}).json()['token']}"}
        assert client.get("/me/school-offer", headers=who).json() == {"available": False}
        assert client.post("/me/school-link", json={"school_id": school_ids[0], "confirm": True}, headers=who).status_code == 403
    assert client.get("/me/school-offer").status_code == 401


def test_teachers_of_the_domain_are_told_once(joined):
    client, engine, h, _classes, _me, _order, _hs, _school_ids, org_id, outbox = joined
    teacher(client, "maya@gmail.com", name="5C")              # autre domaine : pas concernée
    outbox.sent.clear()
    with Session(bind=engine) as s:
        org = s.get(Organization, org_id)
        assert school_link.notify(s, org, outbox, "http://localhost:3000") == 1
        assert school_link.notify(s, org, outbox, "http://localhost:3000") == 0     # jamais deux fois
    (mail,) = outbox.sent
    assert mail["to"] == "rana@newschool.example" and "New School Group has joined Atlas" in mail["subject"]
    assert "http://localhost:3000/account/link" in mail["text"] and "Nothing changes until you choose" in mail["text"]
