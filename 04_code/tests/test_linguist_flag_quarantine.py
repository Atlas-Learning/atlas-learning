"""Correctif Q10 (docs/architecture/04-open-questions.md) — item signalé par le linguiste.

Avant : `POST /linguist/items/{id}/flag` reposait `ar_validated=False` sans toucher au statut,
et `active_pool` ne filtre que le statut → l'item signalé restait SERVI aux élèves, y compris
en session arabe. Après : (1) un item `active` signalé sort du pool par la machine à états
(`active → quarantined`, réversible) ; (2) une session en arabe ne sert jamais un item dont
l'arabe n'est pas validé (défense en profondeur, indépendante du signalement).
"""
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from src.api.app import app, get_db
from src.items.quarantine import active_pool
from src.models import competency, curriculum, item, measurement, org, session as _se, audit  # noqa: F401
from src.models.audit import AuditLog
from src.models.base import (
    AnswerFormat, Base, CompetencyStatus, ItemStatus, Role, Subject,
)
from src.models.competency import Competency
from src.models.item import Item
from src.models.measurement import School, Student
from src.models.org import AppUser, Membership
from src.rbac.auth import make_token

ANSWER = "3/4"
EN = {"stem": "What is 1/4 + 2/4?", "options": ["1/4", "3/4"], "answer": ANSWER}
AR = {"stem": "ما هو 1/4 + 2/4؟", "options": ["1/4", "3/4"], "answer": ANSWER}


def _item(comp_id, *, status, ar_validated, content_ar=AR):
    it = Item(competency_id=comp_id, content_en=dict(EN), answer_format=AnswerFormat.MCQ,
              difficulty_prior=1500.0, difficulty_elo=1500.0, status=status)
    it.content_ar = dict(content_ar) if content_ar else None
    it.ar_validated = ar_validated
    return it


def _client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    event.listen(engine, "connect", lambda c, r: c.execute("PRAGMA foreign_keys=ON"))
    Base.metadata.create_all(engine)
    s = Session(bind=engine)
    school = School(name="S"); s.add(school); s.flush()
    student = Student(school_id=school.id); s.add(student)
    comp = Competency(code="X.A", label_en="a", label_ar="ا", subject=Subject.MATH, grade=4,
                      difficulty_prior=1500.0, status=CompetencyStatus.ACTIVE)
    s.add(comp); s.flush()
    ok = _item(comp.id, status=ItemStatus.ACTIVE, ar_validated=True)
    unvalidated = _item(comp.id, status=ItemStatus.ACTIVE, ar_validated=False)
    reviewed = _item(comp.id, status=ItemStatus.HUMAN_REVIEWED, ar_validated=False)
    s.add_all([ok, unvalidated, reviewed]); s.flush()
    ling = AppUser(email="ling@atlas.io"); s.add(ling); s.flush()
    s.add(Membership(user_id=ling.id, role=Role.LINGUIST))
    su = AppUser(email="su@atlas.io"); s.add(su); s.flush()
    s.add(Membership(user_id=su.id, role=Role.SUPER_ADMIN))
    s.commit()
    ids = dict(student=student.id, ok=ok.id, unvalidated=unvalidated.id, reviewed=reviewed.id,
               ling=make_token(str(ling.id)), su=make_token(str(su.id)))
    s.close()
    app.dependency_overrides[get_db] = lambda: Session(bind=engine)
    return TestClient(app), engine, ids


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def test_flag_quarantines_active_item():
    client, engine, ids = _client()
    try:
        r = client.post(f"/linguist/items/{ids['ok']}/flag", json={"reason": "stem arabe faux"},
                        headers=_h(ids["ling"]))
        assert r.status_code == 200
        with Session(bind=engine) as s:
            it = s.get(Item, ids["ok"])
            assert it.status == ItemStatus.QUARANTINED
            assert it.ar_validated is False
            assert it.provenance["quarantine_reason"].startswith("signalement linguiste")
            # Plus servable : hors du pool actif.
            assert ids["ok"] not in {i.id for i in active_pool(s)}
            entry = s.execute(select(AuditLog).where(AuditLog.action == "linguist.flag_ar")).scalar_one()
            assert entry.details["quarantined"] is True
    finally:
        app.dependency_overrides.clear()


def test_flag_on_item_in_review_keeps_status():
    client, engine, ids = _client()
    try:
        r = client.post(f"/linguist/items/{ids['reviewed']}/flag", json={"reason": "glyphe"},
                        headers=_h(ids["ling"]))
        assert r.status_code == 200
        with Session(bind=engine) as s:
            it = s.get(Item, ids["reviewed"])
            assert it.status == ItemStatus.HUMAN_REVIEWED   # pas encore publié : rien à retirer
            assert it.ar_validated is False
            entry = s.execute(select(AuditLog).where(AuditLog.action == "linguist.flag_ar")).scalar_one()
            assert entry.details["quarantined"] is False
    finally:
        app.dependency_overrides.clear()


def test_quarantine_is_reversible_by_state_machine():
    client, engine, ids = _client()
    try:
        client.post(f"/linguist/items/{ids['ok']}/flag", json={"reason": "x"}, headers=_h(ids["ling"]))
        with Session(bind=engine) as s:
            it = s.get(Item, ids["ok"])
            assert it.status == ItemStatus.QUARANTINED
            # Réhabilitation par la machine à états : quarantined → active est la seule
            # transition autorisée (review.promote), une fois l'arabe corrigé et revalidé.
            from src.items.review import promote
            promote(s, it, ItemStatus.ACTIVE, reviewer="ops")
            assert ids["ok"] in {i.id for i in active_pool(s)}
    finally:
        app.dependency_overrides.clear()


def _play(client, tok, student_id, locale):
    r = client.post("/sessions", json={"student_id": str(student_id), "locale": locale}, headers=_h(tok))
    sid = r.json()["session_id"]
    served = set()
    nxt = client.get(f"/sessions/{sid}/next-item", headers=_h(tok)).json()
    for _ in range(30):
        if nxt["done"]:
            break
        iid = uuid.UUID(nxt["item_id"])
        if iid in served:
            raise AssertionError(f"item resservi dans la même session : {iid}")
        served.add(iid)
        nxt = client.post(f"/sessions/{sid}/responses",
                          json={"item_id": nxt["item_id"], "selected": ANSWER, "lang": locale},
                          headers=_h(tok)).json()
    return served


def test_arabic_session_never_serves_unvalidated_arabic():
    client, engine, ids = _client()
    try:
        served_ar = _play(client, ids["su"], ids["student"], "ar")
        assert served_ar, "la session AR doit servir l'item validé"
        assert ids["unvalidated"] not in served_ar
        assert ids["ok"] in served_ar
    finally:
        app.dependency_overrides.clear()


def test_english_session_pool_is_unchanged():
    # Garde-fou de non-régression : la règle AR ne restreint pas la session anglaise.
    client, engine, ids = _client()
    try:
        served_en = _play(client, ids["su"], ids["student"], "en")
        assert {ids["ok"], ids["unvalidated"]} <= served_en
    finally:
        app.dependency_overrides.clear()


def test_small_pool_session_ends_instead_of_repeating_an_item():
    # Régression (refonte G1, démo) : quand tous les items d'une compétence ont été servis, la
    # session ne doit pas en resservir un (le submit le refuserait, 409) ; elle s'arrête.
    client, engine, ids = _client()
    try:
        r = client.post("/sessions", json={"student_id": str(ids["student"]), "locale": "en"}, headers=_h(ids["su"]))
        sid = r.json()["session_id"]
        served = []
        nxt = client.get(f"/sessions/{sid}/next-item", headers=_h(ids["su"])).json()
        for _ in range(30):
            if nxt["done"]:
                break
            served.append(nxt["item_id"])
            resp = client.post(f"/sessions/{sid}/responses",
                               json={"item_id": nxt["item_id"], "selected": ANSWER, "lang": "en"},
                               headers=_h(ids["su"]))
            assert resp.status_code == 200, resp.text
            nxt = resp.json()
        assert nxt["done"] is True
        assert len(served) == len(set(served))
    finally:
        app.dependency_overrides.clear()
