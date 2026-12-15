"""Phase K, K2 : inscription libre d'un enseignant individuel, espace personnel, offre Atlas One.

Reprend le montage de K1 (Google et Microsoft sans réseau, jetons signés localement)."""
import uuid
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.base import CompetencyStatus, ItemStatus, AnswerFormat, Role
from src.models.competency import Competency
from src.models.identity import TermsAcceptance, UserIdentity
from src.models.item import Item
from src.models.measurement import School
from src.models.org import AppUser, Classroom, Membership, Organization, TeacherClassroom
from src.models.subject import SubjectArea
from src.onboarding import individual as ind
from src.rbac import oidc
from src.rbac.auth import parse_token
from tests.test_identity_sessions import (  # noqa: F401  (fixture `world`)
    GOOGLE, SUPER, TEACHER, _token, google, microsoft, opened, world,
)

V = ind.TERMS_VERSION
NEW = "maya@gmail.com"


def signup(client, monkeypatch, provider, claims, *, accept=V, lang="ar", intent="signup"):
    client.cookies.clear()
    q = f"?intent={intent}" + (f"&accept={accept}" if accept else "") + (f"&lang={lang}" if lang else "")
    r = client.get(f"/oauth/{provider}/start{q}", follow_redirects=False)
    if "state=" not in r.headers.get("location", ""):
        return r
    state = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
    nonce = parse_token(state, purpose="oidc_state").split("|")[1]
    monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": _token(provider, nonce, claims)})
    return client.get(f"/oauth/{provider}/callback?code=abc&state={state}", follow_redirects=False)


def to(r):
    return r.headers["location"].replace("http://localhost:3000", "")


def bearer(r):
    return {"authorization": f"Bearer {parse_qs(r.headers['location'].split('#', 1)[1])['token'][0]}"}


def seed_subjects(engine):
    """Deux matières au Grade 4 (maths en mesure, éducation islamique sans question), physique au Grade 10."""
    with Session(bind=engine) as s:
        s.add_all([SubjectArea(code="ISL", name_en="Islamic education", name_ar="التربية الإسلامية"),
                   SubjectArea(code="PHY", name_en="Physics", name_ar="الفيزياء")])
        comps = {}
        for code, subj, grade in (("M4", "MATH", 4), ("I4", "ISL", 4), ("P10", "PHY", 10)):
            c = Competency(code=code, label_en=code, label_ar=code, subject=subj, grade=grade,
                           difficulty_prior=1500.0, status=CompetencyStatus.ACTIVE)
            s.add(c)
            s.flush()
            comps[code] = c.id
        s.add(Item(competency_id=comps["M4"], content_en={"stem": "q", "options": ["1", "2"], "answer": "1"},
                   answer_format=AnswerFormat.MCQ, difficulty_prior=1500.0, status=ItemStatus.ACTIVE, ar_validated=True))
        s.commit()


def test_sign_up_creates_a_personal_space_with_the_terms_recorded(world, monkeypatch):
    client, engine, _ids = world
    r = signup(client, monkeypatch, "google", google("g-maya", NEW, given_name="Maya"))
    user_id, _sid, _rt, _cookie = opened(r)
    with Session(bind=engine) as s:
        user = s.get(AppUser, user_id)
        assert (user.email, user.first_name, user.lang) == (NEW, "Maya", "ar")
        (m,) = s.execute(select(Membership).where(Membership.user_id == user_id)).scalars().all()
        school = s.get(School, m.school_id)
        org = s.get(Organization, school.organization_id)
        assert m.role == Role.TEACHER and (org.org_type, org.plan_label, org.domain) == ("individual", "Atlas One", None)
        assert school.ai_import_enabled is True              # sans admin IT : activé d'office, borné par les crédits
        docs = {(a.document, a.version) for a in s.execute(select(TermsAcceptance)).scalars()}
        assert docs == {("terms", V), ("privacy", V), ("teacher_attestation", V)}
        assert s.execute(select(UserIdentity).where(UserIdentity.user_id == user_id)).scalar_one().subject == "g-maya"
        assert s.execute(select(AuditLog).where(AuditLog.action == "signup.teacher_created")).scalar_one().user_id == user_id
    me = client.get("/me", headers=bearer(r)).json()
    assert me["individual"] is True and me["needs_setup"] is True and me["first_name"] == "Maya" and me["lang"] == "ar"
    assert me["plan"] == {"code": "atlas_one", "name": "Atlas One", "max_groups": 1, "max_students": 100,
                          "ai_credits_month": 15, "ai_pass_buyer": "teacher"}
    assert len(me["schools"]) == 1 and me["classrooms"] == []
    # revenir : simple connexion, aucun second espace
    again = signup(client, monkeypatch, "google", google("g-maya", NEW), intent="login", accept=None)
    assert opened(again)[0] == user_id
    with Session(bind=engine) as s:
        assert len(s.execute(select(Organization).where(Organization.org_type == "individual")).scalars().all()) == 1


def test_the_terms_must_be_accepted_in_their_current_version(world, monkeypatch):
    client, engine, _ids = world
    for accept in (None, "2020-01-01"):
        r = signup(client, monkeypatch, "google", google("g-maya", NEW), accept=accept)
        assert r.status_code == 302 and to(r) == "/signup?error=terms"
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == NEW)).first() is None


def test_an_email_of_a_client_school_cannot_open_an_individual_account(world, monkeypatch):
    client, engine, _ids = world
    with Session(bind=engine) as s:
        s.add(Organization(name="Al Noor Academy", domain="alnoor.example"))
        s.commit()
    r = signup(client, monkeypatch, "google", google("g-new", "newcomer@alnoor.example"))
    assert to(r) == "/signup?error=school&name=Al%20Noor%20Academy" and "set-cookie" not in r.headers
    # en simple connexion, un inconnu d'une école cliente n'est pas invité à s'inscrire
    r2 = signup(client, monkeypatch, "google", google("g-new", "newcomer@alnoor.example"), intent="login", accept=None)
    assert to(r2) == "/login?sso_error=unknown"
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == "newcomer@alnoor.example")).first() is None
    # une adresse personnelle crée un compte, même pour un enseignant de cette école (décision du 2026-12-14)
    assert opened(signup(client, monkeypatch, "google", google("g-perso", NEW)))


def test_sign_in_without_an_account_offers_to_sign_up_and_sign_up_with_an_account_signs_in(world, monkeypatch):
    client, engine, ids = world
    r = signup(client, monkeypatch, "google", google("g-maya", NEW), intent="login", accept=None)
    assert to(r) == "/signup?notice=no_account"
    # « Créer mon compte » avec un compte d'école existant : on le connecte, sans rien créer
    r2 = signup(client, monkeypatch, "google", google("g-rana", TEACHER))
    assert opened(r2)[0] == ids[TEACHER]
    with Session(bind=engine) as s:
        assert s.execute(select(Organization).where(Organization.org_type == "individual")).first() is None
        assert s.execute(select(TermsAcceptance)).first() is None


def test_an_unverified_email_never_creates_an_account(world, monkeypatch):
    client, engine, _ids = world
    r = signup(client, monkeypatch, "microsoft", microsoft("oid-x", NEW))                 # sans xms_edov
    assert to(r) == "/login?sso_error=unverified"
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == NEW)).first() is None
    assert opened(signup(client, monkeypatch, "microsoft", microsoft("oid-x", NEW, xms_edov=True)))


def test_sign_up_is_closed_unless_opened(world, monkeypatch):
    client, engine, _ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "0")
    assert client.get("/signup/config").json()["open"] is False
    assert client.get(f"/oauth/google/start?intent=signup&accept={V}", follow_redirects=False).status_code == 404
    r = signup(client, monkeypatch, "google", google("g-maya", NEW), intent="login", accept=None)
    assert to(r) == "/login?sso_error=unknown"                                            # pas d'invitation à s'inscrire
    assert client.post("/dev/signup", json={"email": NEW, "accepted_version": V}).status_code == 403
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    monkeypatch.setenv("ATLAS_ENV", "production")                                         # ouvert, mais pas de simulateur
    assert client.post("/dev/signup", json={"email": NEW, "accepted_version": V}).status_code == 404
    assert client.get("/signup/config").json() | {"providers": []} == {
        "open": True, "terms_version": V, "providers": [], "email_link": True, "dev": False,
        "plan": {"code": "atlas_one", "name": "Atlas One", "max_groups": 1, "max_students": 100,
                 "ai_credits_month": 15, "ai_pass_buyer": "teacher"}}


def test_setup_creates_one_class_per_subject_over_the_same_group(world, monkeypatch):
    client, engine, _ids = world
    seed_subjects(engine)
    h = bearer(signup(client, monkeypatch, "google", google("g-maya", NEW, given_name="Maya")))
    opts = client.get("/signup/options?grade=4", headers=h).json()["subjects"]
    assert [(o["code"], o["measurable"]) for o in opts] == [("MATH", True), ("ISL", False)]     # pas la physique au Grade 4
    assert [o["code"] for o in client.get("/signup/options?grade=10", headers=h).json()["subjects"]] == ["PHY"]
    bad = [{"grade": 4, "subjects": [], "name": "4B"}, {"grade": 4, "subjects": ["PHY"], "name": "4B"},
           {"grade": 13, "subjects": ["MATH"], "name": "4B"}, {"grade": 4, "subjects": ["MATH"], "name": " "},
           {"grade": 4, "subjects": ["MATH"], "name": "4B", "country": "Emirates"}]
    for body in bad:
        assert client.post("/me/setup", json=body, headers=h).status_code == 400, body
    r = client.post("/me/setup", json={"country": "ae", "grade": 4, "subjects": ["MATH", "isl", "MATH"], "name": "4B",
                                       "lang": "en"}, headers=h)
    assert r.status_code == 201, r.text
    assert [(c["subject"], c["grade"], c["name"]) for c in r.json()["classrooms"]] == [("MATH", 4, "4B"), ("ISL", 4, "4B")]
    me = client.get("/me", headers=h).json()
    assert me["needs_setup"] is False and me["lang"] == "en" and len(me["classrooms"]) == 2
    assert {c["subject"]: c["measurable"] for c in me["classrooms"]} == {"MATH": True, "ISL": False}
    with Session(bind=engine) as s:
        assert s.get(School, uuid.UUID(me["schools"][0]["id"])).country == "AE"
        assert len(s.execute(select(TeacherClassroom)).all()) == 2
    # une seule installation : ajouter une matière est un autre geste (K5)
    assert client.post("/me/setup", json={"grade": 4, "subjects": ["MATH"], "name": "x"}, headers=h).status_code == 409


def test_two_personal_spaces_are_isolated_and_school_accounts_cannot_use_setup(world, monkeypatch):
    """Invariant 7 : accès croisé entre deux espaces individuels, et avec une école."""
    client, engine, ids = world
    seed_subjects(engine)
    a = bearer(signup(client, monkeypatch, "google", google("g-a", "a@gmail.com")))
    b = bearer(signup(client, monkeypatch, "google", google("g-b", "b@gmail.com")))
    ca = client.post("/me/setup", json={"grade": 4, "subjects": ["MATH"], "name": "A"}, headers=a).json()["classrooms"][0]["id"]
    cb = client.post("/me/setup", json={"grade": 4, "subjects": ["MATH"], "name": "B"}, headers=b).json()["classrooms"][0]["id"]
    me_a, me_b = client.get("/me", headers=a).json(), client.get("/me", headers=b).json()
    assert [c["id"] for c in me_a["classrooms"]] == [ca] and [c["id"] for c in me_b["classrooms"]] == [cb]
    assert me_a["schools"][0]["id"] != me_b["schools"][0]["id"]
    for path in (f"/classrooms/{cb}/homework", f"/classrooms/{cb}/sequences"):
        assert client.get(path, headers=a).status_code in (403, 404), path
    assert client.get(f"/doc-imports/capabilities?school_id={me_b['schools'][0]['id']}", headers=a).status_code in (403, 404)
    # un compte d'école n'a ni espace personnel ni droit à l'installation
    school_teacher = {"authorization": f"Bearer {client.post('/dev/login', json={'email': TEACHER}).json()['token']}"}
    me_t = client.get("/me", headers=school_teacher).json()
    assert me_t["individual"] is False and me_t["needs_setup"] is False
    assert client.post("/me/setup", json={"grade": 4, "subjects": ["MATH"], "name": "x"}, headers=school_teacher).status_code == 403
    assert client.get("/signup/options?grade=4", headers=school_teacher).status_code == 403
    assert client.get("/signup/options?grade=4").status_code == 401


def test_atlas_team_sees_individuals_apart_from_schools(world, monkeypatch):
    client, engine, _ids = world
    with Session(bind=engine) as s:
        s.add(Organization(name="Al Noor Academy", domain="alnoor.example"))
        s.commit()
    for i, email in enumerate(["x@sunrise.example", "y@sunrise.example", "z@gmail.com", "w@gmail.com"]):
        assert opened(signup(client, monkeypatch, "google", google(f"g-{i}", email)))
    sup = {"authorization": f"Bearer {client.post('/dev/login', json={'email': SUPER}).json()['token']}"}
    out = client.get("/ops/tenants", headers=sup).json()
    assert [t["name"] for t in out["tenants"]] == ["Al Noor Academy"]
    # deux inscrits du même domaine d'école : signal ; les messageries publiques ne comptent pas
    assert out["individuals"] == {"teachers": 4, "by_domain": [{"domain": "sunrise.example", "teachers": 2}]}
    assert [o["name"] for o in client.get("/console/search", headers=sup).json()["organizations"]] == ["Al Noor Academy"]
    found = client.get("/console/search?q=x@sunrise", headers=sup).json()
    assert [p["email"] for p in found["people"]] == ["x@sunrise.example"]
