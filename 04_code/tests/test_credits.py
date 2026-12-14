"""Phase K, K6 : registre des crédits IA (forfait du mois, débit, crédits rendus, historique).

Montage de K1 (base en fichier, une session par requête) et aides de K2 et K4."""
import base64
import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import credits_service as svc
from src.imports import ai
from src.models.ai_usage import AICall
from src.models.credits import CreditEntry
from src.models.org import AppUser
from tests.test_identity_sessions import SUPER, TEACHER, world  # noqa: F401  (fixture `world`)
from tests.test_individual_signup import seed_subjects
from tests.test_student_cards import teacher

EX = {"stem_en": "What is 3/4 of 8?", "stem_ar": "ما 3/4 العدد 8؟", "options": ["6", "4", "2"],
      "options_ar": ["6", "4", "2"], "answer": "6", "answer_format": "MCQ", "competency_code": "M4", "figure": "",
      "figure_box": [], "figure_alt_en": "", "figure_alt_ar": ""}
REPLY = json.dumps({"reply": "Here is one question.", "exercises": [EX]})
DOC = json.dumps({"exercises": [dict(EX, source_language="en", page=1)]})


class Fails(ai.FakeImportClient):
    def __init__(self, kind=None):
        super().__init__("{}")
        self.kind = kind

    def structured(self, **kwargs):
        raise ai.ImportAIError("réponse vide" if self.kind == "empty" else "panne", kind=self.kind) if self.kind \
            else ai.ImportAIError("panne")


@pytest.fixture()
def acct(world, monkeypatch):
    client, engine, ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    seed_subjects(engine)
    h, classes = teacher(client, "maya@gmail.com")
    me = client.get("/me", headers=h).json()
    ai.set_client(ai.FakeImportClient(REPLY))
    yield client, engine, h, me["schools"][0]["id"], uuid.UUID(me["user_id"]), ids
    ai.set_client(None)


def thread(client, h, school):
    r = client.post("/assistant/threads", json={"school_id": school, "subject": "MATH"}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def ask(client, h, tid, text="Three questions on fractions", **extra):
    return client.post(f"/assistant/threads/{tid}/messages", json={"text": text, **extra}, headers=h)


def left(client, h):
    c = client.get("/me/credits", headers=h).json()
    return c["total"], c["monthly"]["left"], c["pass"]["left"]


def test_a_new_teacher_has_the_monthly_allowance_and_nothing_bought(acct):
    client, engine, h, _school, uid, _ = acct
    c = client.get("/me/credits", headers=h).json()
    assert c["applies"] is True and c["total"] == 15 and c["low"] is False and c["pass_available"] is False
    assert c["monthly"]["left"] == 15 and c["monthly"]["of"] == 15 and c["pass"] == {"left": 0, "next_expiry": None}
    assert c["prices"] == {"assistant": 1, "assistant_file": 3, "document": 3}
    assert c["monthly"]["renews_on"][8:] == "01"
    client.get("/me/credits", headers=h)
    with Session(bind=engine) as s:                           # lu deux fois : un seul forfait écrit
        rows = s.execute(select(CreditEntry).where(CreditEntry.user_id == uid)).scalars().all()
        assert [(r.kind, r.reserve, r.amount, r.period) for r in rows] == [("grant", "monthly", 15, svc.period_of())]


def test_a_request_costs_one_credit_and_an_attached_page_three(acct):
    client, _engine, h, school, _uid, _ = acct
    tid = thread(client, h, school)
    assert ask(client, h, tid).status_code == 200
    assert left(client, h) == (14, 14, 0)
    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 64).decode()
    r = ask(client, h, tid, "From this page", attachment_name="page.png", attachment_base64=png)
    assert r.status_code == 200, r.text
    assert left(client, h) == (11, 11, 0)
    hist = client.get("/me/credits/history", headers=h).json()
    uses = [e for e in hist["entries"] if e["kind"] == "use"]
    assert sorted((e["credits"], e["label"], e["failed"]) for e in uses) == [
        (-3, "From this page", False), (-1, "Three questions on fractions", False)]
    assert (hist["used"], hist["requests"], hist["documents"]) == (4, 2, 0)
    assert [e["credits"] for e in hist["entries"] if e["kind"] == "grant"] == [15]


def test_a_document_read_by_ai_costs_three_and_a_structured_file_nothing(acct):
    client, _engine, h, school, _uid, _ = acct
    ai.set_client(ai.FakeImportClient(DOC))
    body = {"school_id": school, "subject": "MATH", "filename": "Fractions worksheet.txt",
            "data_base64": base64.b64encode(b"1. What is 3/4 of 8?").decode()}
    r = client.post("/doc-imports", json=body, headers=h)
    assert r.status_code == 201, r.text
    assert left(client, h) == (12, 12, 0)
    csv = "stem_en,options,answer,competency_code\nWhat is 1/2 of 8?,4|2|6,4,M4\n"
    r = client.post("/doc-imports", json=dict(body, filename="list.csv", data_base64=base64.b64encode(csv.encode()).decode()), headers=h)
    assert r.status_code in (201, 422), r.text                # lu sans IA : gratuit, quel que soit le résultat
    assert left(client, h) == (12, 12, 0)
    hist = client.get("/me/credits/history", headers=h).json()
    assert [(e["credits"], e["label"], e["action"]) for e in hist["entries"] if e["kind"] == "use"] == [
        (-3, "Fractions worksheet.txt", "doc_read")]
    assert hist["documents"] == 1


@pytest.mark.parametrize("kind", [None, "empty", "refused"])
def test_a_call_that_gives_nothing_is_not_charged_and_shows_at_zero(acct, kind):
    client, engine, h, school, uid, _ = acct
    tid = thread(client, h, school)
    ai.set_client(Fails(kind))
    assert ask(client, h, tid).status_code == 422
    assert left(client, h) == (15, 15, 0)
    hist = client.get("/me/credits/history", headers=h).json()
    (use,) = [e for e in hist["entries"] if e["kind"] == "use"]
    assert (use["credits"], use["failed"], use["action"]) == (0, True, "assistant_request")
    assert (hist["used"], hist["requests"]) == (0, 0)
    with Session(bind=engine) as s:                           # registre en ajout seul : un débit, puis sa remise
        kinds = [r.kind for r in s.execute(select(CreditEntry).where(CreditEntry.user_id == uid)
                                           .order_by(CreditEntry.created_at)).scalars()]
        assert sorted(kinds) == ["debit", "grant", "release"]
        assert s.execute(select(AICall).where(AICall.user_id == uid)).scalars().one().status != "ok"   # mesuré (K0) quand même


def test_at_zero_nothing_leaves_for_the_ai_and_the_draft_is_kept(acct):
    client, engine, h, school, uid, _ = acct
    tid = thread(client, h, school)
    assert ask(client, h, tid, "First").status_code == 200
    with Session(bind=engine) as s:                           # il reste 1 crédit
        lot = s.execute(select(CreditEntry).where(CreditEntry.user_id == uid, CreditEntry.kind == "grant")).scalar_one()
        s.add(CreditEntry(user_id=uid, kind="debit", reserve="monthly", amount=-13, lot_id=lot.id, hold_id=uuid.uuid4()))
        s.commit()
    assert client.get("/me/credits", headers=h).json()["low"] is True        # 1 sur 15 : sous les 20 %
    fake = ai.FakeImportClient(REPLY)
    ai.set_client(fake)
    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 64).decode()
    r = ask(client, h, tid, "With a page", attachment_name="p.png", attachment_base64=png)
    assert r.status_code == 402 and r.json()["detail"] | {"renews_on": ""} == {
        "reason": "credits", "need": 3, "have": 1, "renews_on": "", "monthly": 15}
    assert fake.calls == []                                   # rien n'est parti
    assert ask(client, h, tid, "Second").status_code == 200   # le dernier crédit sert
    assert left(client, h) == (0, 0, 0) and client.get("/me/credits", headers=h).json()["low"] is False
    r = ask(client, h, tid, "Third")
    assert r.status_code == 402 and r.json()["detail"]["have"] == 0 and len(fake.calls) == 1
    th = client.get(f"/assistant/threads/{tid}", headers=h).json()
    assert [m["text"] for m in th["messages"] if m["role"] == "teacher"] == ["First", "Second"]   # conversation gardée
    body = {"school_id": school, "subject": "MATH", "filename": "w.txt", "data_base64": base64.b64encode(b"x").decode()}
    assert client.post("/doc-imports", json=body, headers=h).status_code == 402


def test_two_calls_cannot_spend_the_same_credit(acct):
    """Les crédits sont pris au départ de l'appel : le second voit le solde après le premier."""
    client, engine, _h, _school, uid, _ = acct
    with Session(bind=engine) as s:
        svc.ensure_month(s, uid, 1)
        s.commit()
    with Session(bind=engine) as a, Session(bind=engine) as b:
        first = svc.charge(a, uid, "assistant_request", label="a")             # l'appel A est en cours
        with pytest.raises(svc.Insufficient) as e:
            svc.charge(b, uid, "assistant_request", label="b")                 # B arrive pendant ce temps
        assert (e.value.need, e.value.have) == (1, 0)
        svc.release(a, first)                                                  # A échoue : le crédit revient
        svc.release(a, first)                                                  # rendu une seule fois
        assert svc.charge(b, uid, "assistant_request", label="b") is not None
    with Session(bind=engine) as s:
        assert svc.summary(s, uid)["total"] == 0
        keys = [r.key for r in s.execute(select(CreditEntry).where(CreditEntry.user_id == uid)).scalars()]
        assert len(keys) == len(set(keys)) == 4               # forfait, débit A, remise A, débit B


def test_the_allowance_does_not_carry_over_and_refills_on_the_first_uae_time(acct):
    client, engine, _h, _school, uid, _ = acct
    dec = datetime(2026, 12, 14, 9, 0, tzinfo=timezone.utc)
    assert svc.period_of(datetime(2026, 12, 31, 19, 59, tzinfo=timezone.utc)) == "2026-12"
    assert svc.period_of(datetime(2026, 12, 31, 20, 0, tzinfo=timezone.utc)) == "2027-01"      # minuit à Dubaï
    assert svc.month_end(dec) == datetime(2026, 12, 31, 20, 0, tzinfo=timezone.utc) and svc.renews_on(dec) == "2027-01-01"
    with Session(bind=engine) as s:
        s.query(CreditEntry).delete()
        svc.ensure_month(s, uid, 15, dec)
        s.flush()
        lot = s.execute(select(CreditEntry)).scalar_one()
        s.add(CreditEntry(user_id=uid, kind="debit", reserve="monthly", amount=-5, lot_id=lot.id, hold_id=uuid.uuid4(), created_at=dec))
        s.commit()
        assert svc.summary(s, uid, dec)["monthly"]["left"] == 10
        jan = datetime(2027, 1, 1, 0, 0, tzinfo=timezone.utc)
        out = svc.summary(s, uid, jan)
        assert out["total"] == 15 and out["monthly"]["left"] == 15             # 15, pas 25 : les 10 restants sont perdus
        assert out["monthly"]["renews_on"] == "2027-02-01"
        assert svc.ensure_month(s, uid, 15, jan) is False                      # déjà écrit


def test_bought_credits_are_used_after_the_allowance_soonest_expiry_first_and_end_after_12_months(acct):
    client, engine, _h, _school, uid, _ = acct
    now = datetime.now(timezone.utc)
    with Session(bind=engine) as s:
        svc.ensure_month(s, uid, 2)
        late = CreditEntry(user_id=uid, kind="purchase", reserve="pass", amount=5, expires_at=now + timedelta(days=300), key="p-late")
        soon = CreditEntry(user_id=uid, kind="purchase", reserve="pass", amount=2, expires_at=now + timedelta(days=20), key="p-soon")
        dead = CreditEntry(user_id=uid, kind="purchase", reserve="pass", amount=50, expires_at=now - timedelta(days=1), key="p-dead")
        s.add_all([late, soon, dead])
        s.commit()
        out = svc.summary(s, uid)
        assert (out["total"], out["monthly"]["left"], out["pass"]["left"]) == (9, 2, 7)        # le lot expiré ne compte plus
        assert out["pass"]["next_expiry"] == (now + timedelta(days=20)).date().isoformat()
        holds = [svc.charge(s, uid, "doc_read", label=f"d{i}") for i in range(2)]              # 3 + 3
        s.commit()
        assert [(r, n) for _lot, n, r in holds[0].lines] == [("monthly", 2), ("pass", 1)]      # le forfait d'abord
        assert [lot for lot, _n, _r in holds[0].lines][1] == soon.id                           # puis le lot qui expire le plus tôt
        assert [(lot, n) for lot, n, _r in holds[1].lines] == [(soon.id, 1), (late.id, 2)]
        out = svc.summary(s, uid)
        assert (out["total"], out["monthly"]["left"], out["pass"]["left"]) == (3, 0, 3)
        with pytest.raises(svc.Insufficient):
            for _ in range(2):
                svc.charge(s, uid, "doc_read")


def test_atlas_staff_and_students_are_measured_but_never_charged(acct):
    client, engine, h, school, _uid, ids = acct
    client.cookies.clear()
    ops = {"authorization": f"Bearer {client.post('/dev/login', json={'email': SUPER}).json()['token']}"}
    assert client.get("/me/credits", headers=ops).json() == {"applies": False}
    assert client.get("/me/credits/history", headers=ops).json() == {"applies": False, "entries": []}
    with Session(bind=engine) as s:
        assert svc.allowance(s, ids[SUPER]) is None and svc.charge(s, ids[SUPER], "assistant_request") is None
        assert svc.allowance(s, ids[TEACHER]) == 100          # enseignant d'une école : 100 par mois
        assert svc.allowance(s, None) is None
    assert client.get("/me/credits").status_code == 401


def test_each_account_reads_only_its_own_credits(acct):
    """Invariant 7 : aucun identifiant n'est accepté ; deux espaces ne voient que les leurs."""
    client, _engine, a, school, _uid, _ = acct
    b, _ = teacher(client, "noor@gmail.com", name="5C")
    ask(client, a, thread(client, a, school), "Mine")
    assert left(client, a) == (14, 14, 0) and left(client, b) == (15, 15, 0)
    hb = client.get("/me/credits/history?user_id=" + client.get("/me", headers=a).json()["user_id"], headers=b).json()
    assert [e for e in hb["entries"] if e["kind"] == "use"] == []
    assert client.get("/me/credits/history?month=nonsense", headers=a).json()["month"] == svc.period_of()


def test_refill_job_writes_each_teacher_once_and_credits_can_be_switched_off(acct, monkeypatch):
    client, engine, h, _school, uid, ids = acct
    with Session(bind=engine) as s:
        s.query(CreditEntry).delete()
        assert svc.refill_all(s) == 2                         # l'enseignant individuel et celui de l'école
        assert svc.refill_all(s) == 0
        s.commit()
        got = {r.user_id: r.amount for r in s.execute(select(CreditEntry)).scalars()}
        assert got == {uid: 15, ids[TEACHER]: 100}
    monkeypatch.setenv("ATLAS_CREDITS", "0")
    assert client.get("/me/credits", headers=h).json() == {"applies": False}
