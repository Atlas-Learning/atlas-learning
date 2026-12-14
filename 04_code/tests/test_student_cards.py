"""Phase K, K4 : élèves à carte d'un enseignant individuel (écrans B2 à B4, C1 à C4).

Reprend le montage de K1 et les aides de K2."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.identity import AuthSession, StudentCard
from src.models.measurement import Student
from src.models.org import AppUser, Membership, StudentClassroom
from src.onboarding import individual as ind
from src.onboarding import student_cards as svc
from tests.test_identity_sessions import TEACHER, world  # noqa: F401  (fixture `world`)
from tests.test_individual_signup import seed_subjects

V = ind.TERMS_VERSION


def teacher(client, email, *, subjects=("MATH",), name="4B"):
    client.cookies.clear()
    r = client.post("/dev/signup", json={"email": email, "accepted_version": V})
    assert r.status_code == 201, r.text
    h = {"authorization": f"Bearer {r.json()['token']}"}
    r = client.post("/me/setup", json={"grade": 4, "subjects": list(subjects), "name": name}, headers=h)
    assert r.status_code == 201, r.text
    return h, [c["id"] for c in r.json()["classrooms"]]


@pytest.fixture()
def space(world, monkeypatch):
    client, engine, ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    seed_subjects(engine)
    h, classes = teacher(client, "maya@gmail.com", subjects=("MATH", "ISL"))
    return client, engine, h, classes


def card_of(client, h, name):
    cards = client.get("/me/students/cards", headers=h).json()["cards"]
    return next(c for c in cards if c["name"] == name)


def enter(client, **body):
    client.cookies.clear()
    return client.post("/auth/card", json=body)


def as_student(r):
    assert r.status_code == 200, r.text
    return {"authorization": f"Bearer {r.json()['token']}"}


def test_a_pasted_list_creates_one_account_and_one_card_per_first_name(space):
    client, engine, h, classes = space
    r = client.post("/me/students", json={"names": ["Amira", " Sara  A. ", "Sara M", "عمر", "Jean-Luc"],
                                          "group_name": " Grade 4 · 4B "}, headers=h)
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["created"], body["count"], body["cap"]) == (5, 5, 100)
    assert {c["name"] for c in client.get("/me", headers=h).json()["classrooms"]} == {"Grade 4 · 4B"}   # les deux matières
    assert (body["group"]["name"], body["group"]["grade"]) == ("Grade 4 · 4B", 4) and body["group"]["classroom_id"] in classes
    assert sorted(x["name"] for x in body["students"]) == sorted(["Amira", "Sara A.", "Sara M", "عمر", "Jean-Luc"])
    assert {x["state"] for x in body["students"]} == {"not_yet"}
    for x in body["students"]:
        lid = x["login_id"]                                  # « KXTP-23 » : sans 0, O, 1, I, L
        assert len(lid) == 7 and lid[4] == "-" and set(lid[:4]) <= set(svc.LETTERS) and set(lid[5:]) <= set(svc.ID_DIGITS)
    with Session(bind=engine) as s:
        students = s.execute(select(Student).where(Student.first_name == "Amira")).scalars().all()
        (st,) = students
        user = s.get(AppUser, st.user_id)
        assert user.email.endswith("@cards.atlas.invalid")   # compte technique, sans e-mail réel
        (m,) = s.execute(select(Membership).where(Membership.user_id == user.id)).scalars().all()
        assert m.role.value == "student" and m.school_id == st.school_id
        # le groupe suit deux matières : l'élève est inscrit dans les deux classes
        enrolled = set(s.execute(select(StudentClassroom.classroom_id).where(StudentClassroom.student_id == st.id)).scalars())
        assert {str(c) for c in enrolled} == set(classes)
        card = s.execute(select(StudentCard).where(StudentCard.student_id == st.id)).scalar_one()
        shown = card_of(client, h, "Amira")
        # rien de lisible en base : ni le code, ni le jeton du QR
        assert shown["code"] not in card.secret_enc and shown["code"] != card.code_hash
        assert shown["qr_url"].split("#k=")[1] not in (card.qr_hash, card.secret_enc)
        assert card.expires_at.month == 8 and card.expires_at.day == 15


@pytest.mark.parametrize("name", ["Amira Khalil", "Fatima Al Nuaimi", "Omar K. Rashed", "", "   ", "Sara 2", "a@b.c", "X" * 60])
def test_a_family_name_never_reaches_the_database(space, name):
    client, engine, h, _ = space
    r = client.post("/me/students", json={"names": ["Amira", name]}, headers=h)
    assert r.status_code == 422 and r.json()["detail"]["reason"] == "family_name", r.text
    with Session(bind=engine) as s:                           # tout ou rien : Amira n'est pas créée non plus
        assert s.execute(select(Student)).first() is None and s.execute(select(StudentCard)).first() is None


def test_duplicates_and_the_cap_are_refused(space, monkeypatch):
    client, engine, h, _ = space
    assert client.post("/me/students", json={"names": ["Omar", "omar"]}, headers=h).json()["detail"]["names"] == ["omar"]
    assert client.post("/me/students", json={"names": ["Omar"]}, headers=h).status_code == 201
    r = client.post("/me/students", json={"names": ["OMAR", "Layla"]}, headers=h)
    assert r.status_code == 409 and r.json()["detail"]["reason"] == "duplicate"
    assert client.post("/me/students", json={"names": []}, headers=h).status_code == 422
    monkeypatch.setattr(svc, "cap_of", lambda s, school: 3)
    r = client.post("/me/students", json={"names": ["A", "B", "C"]}, headers=h)
    assert r.status_code == 409 and r.json()["detail"] | {"message": ""} == {"reason": "cap", "cap": 3, "count": 1, "message": ""}
    assert client.post("/me/students", json={"names": ["A", "B"]}, headers=h).status_code == 201
    assert client.get("/me/students", headers=h).json()["count"] == 3


def test_the_card_opens_its_student_by_qr_or_by_id_and_code(space):
    client, engine, h, classes = space
    client.post("/me/students", json={"names": ["Amira", "Omar"]}, headers=h)
    amira = card_of(client, h, "Amira")
    token = amira["qr_url"].split("#k=")[1]
    r = enter(client, token=token)
    hs = as_student(r)
    assert (r.json()["name"], r.json()["group"], r.json()["grade"]) == ("Amira", "4B", 4)
    assert "atlas_rt_" in r.headers["set-cookie"] and "refresh" not in r.json()
    me = client.get("/me", headers=hs).json()
    assert me["roles"] == ["student"] and me["own_card"] is True and me["own_group"] == "4B" and me["display_name"] == "Amira"
    assert me["plan"] is None and me["individual"] is False
    # identifiant tapé en minuscules, sans tiret, code avec une espace : accepté
    r = enter(client, login_id=amira["login_id"].replace("-", "").lower(), code=f"{amira['code'][:3]} {amira['code'][3:]}")
    assert r.json()["name"] == "Amira"
    assert card_of(client, h, "Amira")["state"] == "signed_in" and card_of(client, h, "Omar")["state"] == "not_yet"
    with Session(bind=engine) as s:
        sess = s.execute(select(AuthSession).where(AuthSession.method == "card")).scalars().first()
        assert sess.idle_seconds == 3600                     # une heure d'inactivité
        assert s.execute(select(AuditLog).where(AuditLog.action == "auth.card_login")).first() is not None
    # un élève ne gère pas la classe
    assert client.get("/me/students", headers=hs).status_code == 403
    assert client.get("/me/students/cards", headers=hs).status_code == 403


def test_wrong_codes_say_nothing_then_block_the_card_until_a_new_one(space, monkeypatch):
    client, engine, h, _ = space
    monkeypatch.setenv("RATE_LIMIT_DISABLED", "1")
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    card = card_of(client, h, "Amira")
    wrong = "000000" if card["code"] != "000000" else "111111"
    unknown = enter(client, login_id="ZZZZ-99", code=wrong)
    bad = enter(client, login_id=card["login_id"], code=wrong)
    assert unknown.status_code == bad.status_code == 401
    assert unknown.json()["detail"]["reason"] == bad.json()["detail"]["reason"] == "unknown"   # même réponse
    assert enter(client, token="pas-un-jeton").status_code == 401
    assert enter(client).status_code == 401
    assert enter(client, login_id=card["login_id"], code=card["code"]).status_code == 200      # un succès remet à zéro
    for _ in range(svc.MAX_FAILED):
        r = enter(client, login_id=card["login_id"], code=wrong)
    assert r.status_code == 423 and r.json()["detail"]["reason"] == "blocked"
    assert enter(client, login_id=card["login_id"], code=card["code"]).status_code == 423      # même le bon code
    assert enter(client, token=card["qr_url"].split("#k=")[1]).status_code == 423
    assert card_of(client, h, "Amira")["state"] == "blocked"
    sid = client.get("/me/students", headers=h).json()["students"][0]["id"]
    new = client.post(f"/me/students/{sid}/card", headers=h).json()
    assert new["login_id"] == card["login_id"] and new["code"] != card["code"] and new["state"] == "not_yet"
    assert enter(client, login_id=new["login_id"], code=new["code"]).status_code == 200


def test_serial_attempts_on_one_id_are_rate_limited(space):
    client, _engine, h, _ = space
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    card = card_of(client, h, "Amira")
    codes = [enter(client, login_id=card["login_id"], code="999999" if card["code"] != "999999" else "888888").status_code
             for _ in range(10)]
    assert codes[:8] == [401] * 8 and codes[8:] == [429, 429]
    assert enter(client, login_id=card["login_id"], code=card["code"]).status_code == 429     # pendant la fenêtre
    assert enter(client, token=card["qr_url"].split("#k=")[1]).status_code == 200            # le QR reste ouvert


def test_a_new_card_kills_the_old_one_and_its_open_sessions(space):
    client, engine, h, _ = space
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    old = card_of(client, h, "Amira")
    r = enter(client, token=old["qr_url"].split("#k=")[1])
    sid_session, cookie = r.json()["sid"], client.cookies.get(f"atlas_rt_{uuid.UUID(r.json()['sid']).hex}")
    student_id = client.get("/me/students", headers=h).json()["students"][0]["id"]
    new = client.post(f"/me/students/{student_id}/card", headers=h)
    assert new.status_code == 200
    assert enter(client, token=old["qr_url"].split("#k=")[1]).status_code == 401
    assert enter(client, login_id=old["login_id"], code=old["code"]).status_code == 401
    client.cookies.clear()
    client.cookies.set(f"atlas_rt_{uuid.UUID(sid_session).hex}", cookie, path="/api/auth")
    assert client.post("/auth/refresh", json={"sid": sid_session}).status_code == 401         # session fermée
    assert enter(client, token=new.json()["qr_url"].split("#k=")[1]).status_code == 200


def test_cards_stop_working_after_the_end_of_the_school_year(space, monkeypatch):
    client, engine, h, _ = space
    assert svc.end_of_year(datetime(2026, 12, 14, tzinfo=timezone.utc)).date().isoformat() == "2027-08-15"
    assert svc.end_of_year(datetime(2027, 8, 16, tzinfo=timezone.utc)).date().isoformat() == "2028-08-15"
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    card = card_of(client, h, "Amira")
    with Session(bind=engine) as s:
        s.execute(select(StudentCard)).scalar_one().expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        s.commit()
    r = enter(client, login_id=card["login_id"], code=card["code"])
    assert r.status_code == 410 and r.json()["detail"]["reason"] == "expired"
    assert card_of(client, h, "Amira")["state"] == "expired"


def test_rename_export_and_removal(space):
    client, engine, h, _ = space
    client.post("/me/students", json={"names": ["Amira", "Omar"]}, headers=h)
    ids = {x["name"]: x["id"] for x in client.get("/me/students", headers=h).json()["students"]}
    assert client.patch(f"/me/students/{ids['Amira']}", json={"name": "Amira Khalil"}, headers=h).status_code == 422
    assert client.patch(f"/me/students/{ids['Amira']}", json={"name": "omar"}, headers=h).status_code == 409
    assert client.patch(f"/me/students/{ids['Amira']}", json={"name": "Amira K."}, headers=h).json()["name"] == "Amira K."
    ex = client.get(f"/me/students/{ids['Amira']}/export", headers=h).json()
    assert ex["student"]["name"] == "Amira K." and ex["abilities"] == [] and ex["responses"] == []
    assert len(ex["classrooms"]) == 2 and "code" not in ex["student"]
    card = card_of(client, h, "Amira K.")
    hs = as_student(enter(client, token=card["qr_url"].split("#k=")[1]))
    assert client.delete(f"/me/students/{ids['Amira']}", headers=h).status_code == 200
    with Session(bind=engine) as s:                           # effacement dur : élève, compte, carte
        assert s.get(Student, uuid.UUID(ids["Amira"])) is None
        assert s.execute(select(StudentCard).where(StudentCard.student_id == uuid.UUID(ids["Amira"]))).first() is None
        assert s.execute(select(AppUser).where(AppUser.first_name == "Amira K.")).first() is None
    assert client.get("/me", headers=hs).status_code == 401
    assert enter(client, login_id=card["login_id"], code=card["code"]).status_code == 401
    assert [x["name"] for x in client.get("/me/students", headers=h).json()["students"]] == ["Omar"]
    with Session(bind=engine) as s:
        actions = set(s.execute(select(AuditLog.action)).scalars())
    assert {"cards.students_added", "cards.shown", "cards.student_renamed", "cards.student_exported",
            "cards.student_removed"} <= actions


def test_an_open_check_in_shows_without_a_session_code(space):
    client, engine, h, classes = space
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    card = card_of(client, h, "Amira")
    hs = as_student(enter(client, token=card["qr_url"].split("#k=")[1]))
    assert client.get("/me/checkins/open", headers=hs).json() == {"checkins": []}
    ci = client.post(f"/classrooms/{classes[0]}/checkins", json={}, headers=h)
    assert ci.status_code in (200, 201), ci.text
    (shown,) = client.get("/me/checkins/open", headers=hs).json()["checkins"]
    assert shown == {"id": ci.json()["id"], "subject": "MATH", "kind": "full"}                # ni code, ni nom
    r = client.post(f"/checkins/{shown['id']}/enter", json={"locale": "ar"}, headers=hs)
    assert r.status_code == 200 and r.json()["checkin_id"] == shown["id"] and r.json()["locale"] == "ar"
    again = client.post(f"/checkins/{shown['id']}/enter", json={}, headers=hs)
    assert again.json()["session_id"] == r.json()["session_id"]                               # idempotent
    client.post(f"/checkins/{shown['id']}/close", headers=h)
    assert client.get("/me/checkins/open", headers=hs).json() == {"checkins": []}
    assert client.post(f"/checkins/{shown['id']}/enter", json={}, headers=hs).status_code == 404
    assert client.post(f"/checkins/{uuid.uuid4()}/enter", json={}, headers=hs).status_code == 404


def test_two_spaces_and_a_client_school_are_isolated(space):
    """Invariant 7 : accès croisé entre deux espaces individuels, et avec une école cliente."""
    client, engine, a, classes_a = space
    b, classes_b = teacher(client, "noor@gmail.com", name="5C")
    client.post("/me/students", json={"names": ["Amira"]}, headers=a)
    client.post("/me/students", json={"names": ["Amira", "Zayed"]}, headers=b)          # même prénom ailleurs : permis
    ida = client.get("/me/students", headers=a).json()["students"][0]["id"]
    assert [x["name"] for x in client.get("/me/students", headers=b).json()["students"]] == ["Amira", "Zayed"]
    for method, path, body in (("get", f"/me/students/{ida}/export", None), ("post", f"/me/students/{ida}/card", None),
                               ("patch", f"/me/students/{ida}", {"name": "X"}), ("delete", f"/me/students/{ida}", None),
                               ("get", f"/me/students/cards?student_id={ida}", None)):
        r = getattr(client, method)(path, headers=b, **({"json": body} if body else {}))
        assert r.status_code == 404, (path, r.status_code)
    assert client.get("/me/students", headers=a).json()["students"][0]["name"] == "Amira"
    # l'élève de A ne voit ni n'ouvre le check-in de B
    card = card_of(client, a, "Amira")
    hs = as_student(enter(client, token=card["qr_url"].split("#k=")[1]))
    ci = client.post(f"/classrooms/{classes_b[0]}/checkins", json={}, headers=b).json()
    assert client.get("/me/checkins/open", headers=hs).json() == {"checkins": []}
    assert client.post(f"/checkins/{ci['id']}/enter", json={}, headers=hs).status_code == 404
    assert client.post("/checkins/join", json={"code": ci["code"]}, headers=hs).status_code == 403
    # une école cliente garde la connexion de l'école : ni liste, ni cartes, ni check-in sans code
    client.cookies.clear()
    school_teacher = {"authorization": f"Bearer {client.post('/dev/login', json={'email': TEACHER}).json()['token']}"}
    for method, path in (("get", "/me/students"), ("get", "/me/students/cards")):
        r = getattr(client, method)(path, headers=school_teacher)
        assert r.status_code == 403 and r.json()["detail"]["reason"] == "not_individual"
    assert client.post("/me/students", json={"names": ["Amira"]}, headers=school_teacher).status_code == 403
    assert client.get("/me/checkins/open", headers=school_teacher).status_code == 403
    assert client.get("/me/students").status_code == 401
    # un enseignant qui n'a pas encore installé sa classe
    client.cookies.clear()
    r = client.post("/dev/signup", json={"email": "new@gmail.com", "accepted_version": V})
    fresh = {"authorization": f"Bearer {r.json()['token']}"}
    assert client.post("/me/students", json={"names": ["Amira"]}, headers=fresh).json()["detail"]["reason"] == "no_class"


# --- K5 : première semaine (B5) et matières du groupe (B6) ---

def test_first_week_steps_follow_what_the_teacher_did(space):
    client, engine, h, classes = space
    assert client.get("/me/start", headers=h).json() == {"group": "4B", "students": 0, "cards_handed": False, "first_checkin": False}
    client.post("/me/students", json={"names": ["Amira", "Omar"]}, headers=h)
    assert client.get("/me/start", headers=h).json()["students"] == 2
    assert client.post("/me/start/cards-handed", headers=h).json()["cards_handed"] is True
    assert client.post("/me/start/cards-handed", headers=h).status_code == 200                # sans effet la seconde fois
    client.post(f"/classrooms/{classes[0]}/checkins", json={}, headers=h)
    assert client.get("/me/start", headers=h).json() == {"group": "4B", "students": 2, "cards_handed": True, "first_checkin": True}


def test_a_student_signing_in_counts_as_cards_handed_out(space):
    client, _engine, h, _ = space
    client.post("/me/students", json={"names": ["Amira"]}, headers=h)
    assert client.get("/me/start", headers=h).json()["cards_handed"] is False
    enter(client, token=card_of(client, h, "Amira")["qr_url"].split("#k=")[1])
    assert client.get("/me/start", headers=h).json()["cards_handed"] is True


def test_adding_a_subject_puts_the_same_students_in_a_new_class(world, monkeypatch):
    client, engine, _ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    seed_subjects(engine)
    h, (math,) = teacher(client, "maya@gmail.com", subjects=("MATH",))
    client.post("/me/students", json={"names": ["Amira", "Omar"]}, headers=h)
    # au Grade 4 : maths (déjà suivie) et éducation islamique (sans question en mesure) ; la physique est au Grade 10
    assert client.get("/me/subjects/options", headers=h).json()["subjects"] == [
        {"code": "ISL", "name_en": "Islamic education", "name_ar": "التربية الإسلامية", "measurable": False}]
    for bad in (["PHY"], ["MATH"], [], ["NOPE"]):
        assert client.post("/me/subjects", json={"subjects": bad}, headers=h).status_code == 400, bad
    r = client.post("/me/subjects", json={"subjects": ["isl", "ISL"]}, headers=h)
    assert r.status_code == 201, r.text
    (new,) = r.json()["classrooms"]
    assert (new["subject"], new["name"], new["grade"]) == ("ISL", "4B", 4)
    assert client.get("/me/subjects/options", headers=h).json()["subjects"] == []
    me = client.get("/me", headers=h).json()
    assert {c["subject"] for c in me["classrooms"]} == {"MATH", "ISL"}
    with Session(bind=engine) as s:                           # les deux élèves sont dans la nouvelle classe
        enrolled = s.execute(select(StudentClassroom).where(StudentClassroom.classroom_id == uuid.UUID(new["id"]))).all()
        assert len(enrolled) == 2
    hs = as_student(enter(client, token=card_of(client, h, "Amira")["qr_url"].split("#k=")[1]))
    ci = client.post(f"/classrooms/{new['id']}/checkins", json={}, headers=h)
    if ci.status_code < 300:                                  # matière sans question : l'ouverture peut être refusée
        assert [c["subject"] for c in client.get("/me/checkins/open", headers=hs).json()["checkins"]] == ["ISL"]
    assert client.get("/me/students", headers=h).json()["count"] == 2                         # le plafond compte les élèves, pas les classes


def test_first_week_and_subjects_are_closed_to_other_accounts(space):
    """Invariant 7 : un autre espace, une école cliente, un élève, un visiteur."""
    client, _engine, a, classes_a = space
    b, _ = teacher(client, "noor@gmail.com", name="5C")
    client.post("/me/subjects", json={"subjects": ["ISL"]}, headers=b)
    assert {c["id"] for c in client.get("/me", headers=a).json()["classrooms"]} == set(classes_a)     # rien n'a bougé chez A
    assert client.get("/me/start", headers=b).json()["group"] == "5C"
    client.post("/me/students", json={"names": ["Amira"]}, headers=a)
    hs = as_student(enter(client, token=card_of(client, a, "Amira")["qr_url"].split("#k=")[1]))
    client.cookies.clear()
    school_teacher = {"authorization": f"Bearer {client.post('/dev/login', json={'email': TEACHER}).json()['token']}"}
    for who in (hs, school_teacher):
        assert client.get("/me/start", headers=who).status_code == 403
        assert client.post("/me/start/cards-handed", headers=who).status_code == 403
        assert client.get("/me/subjects/options", headers=who).status_code == 403
        assert client.post("/me/subjects", json={"subjects": ["ISL"]}, headers=who).status_code == 403
    assert client.get("/me/start").status_code == 401
