"""Phase K, K7 : AI Pass. Paiement hébergé (prestataire simulé, messages signés), confirmation
rejouable, reçu numéroté, quatre retours."""
import json
import time
import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import ai_pass_service as svc
from src.api import app as appmod
from src.api import credits_service
from src.imports import ai
from src.models.audit import AuditLog
from src.models.credits import CreditEntry
from src.models.payments import AIPassOrder
from src.notify.email import FakeEmailSender
from src.payments import provider as pay
from tests.test_credits import REPLY, ask, thread
from tests.test_identity_sessions import SUPER, TEACHER, world  # noqa: F401  (fixture `world`)
from tests.test_individual_signup import seed_subjects
from tests.test_student_cards import teacher


@pytest.fixture()
def shop(world, monkeypatch):
    client, engine, ids = world
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET", raising=False)
    seed_subjects(engine)
    h, _ = teacher(client, "maya@gmail.com")
    outbox = FakeEmailSender()
    appmod.app.dependency_overrides[appmod.get_email_sender] = lambda: outbox
    ai.set_client(ai.FakeImportClient(REPLY))
    yield client, engine, h, outbox, ids
    ai.set_client(None)


def buy(client, h, **over):
    body = {"product": "teacher_100", "country": "AE", "waiver": True, "lang": "en", **over}
    return client.post("/me/ai-pass/checkout", json=body, headers=h)


def play(client, order_id, outcome, times=1):
    ref = f"sim_{order_id.replace('-', '')}"
    return client.post("/dev/payments/simulate", json={"ref": ref, "outcome": outcome, "times": times})


def test_the_pass_is_offered_to_an_individual_teacher_with_its_price(shop):
    client, _engine, h, _outbox, _ids = shop
    c = client.get("/me/ai-pass", headers=h).json()
    assert c == {"eligible": True, "open": True, "provider": "simulated", "countries": ["AE"], "country": None,
                 "vat_included": False,
                 "products": [{"code": "teacher_100", "credits": 100, "amount_minor": 5500, "currency": "AED", "months": 12}]}
    assert client.get("/me/credits", headers=h).json()["pass_available"] is True


def test_a_paid_pass_adds_100_credits_once_with_a_numbered_receipt(shop):
    client, engine, h, outbox, _ids = shop
    r = buy(client, h)
    assert r.status_code == 201, r.text
    order_id, url = r.json()["order_id"], r.json()["url"]
    assert url.startswith("http://localhost:3000/pay/simulated?ref=sim_")       # page du prestataire, pas d'Atlas
    assert client.get(f"/me/ai-pass/orders/{order_id}", headers=h).json()["status"] == "pending"
    assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 0     # rien avant la confirmation
    assert play(client, order_id, "paid", times=3).json() == {"status": "paid"} # le même message, trois fois
    assert play(client, order_id, "failed").json() == {"status": "paid"}        # un message tardif ne défait rien
    o = client.get(f"/me/ai-pass/orders/{order_id}", headers=h).json()
    year = datetime.now(timezone.utc).year
    assert (o["status"], o["receipt_no"], o["credits"], o["amount_minor"], o["vat_included"]) == (
        "paid", f"AP-{year}-000001", 100, 5500, False)
    assert o["valid_until"][:4] == str(year + 1) and o["buyer_email"] == "maya@gmail.com"
    c = client.get("/me/credits", headers=h).json()
    assert (c["total"], c["monthly"]["left"], c["pass"]["left"]) == (115, 15, 100) and c["pass"]["next_expiry"] == o["valid_until"]
    with Session(bind=engine) as s:
        lots = s.execute(select(CreditEntry).where(CreditEntry.kind == "purchase")).scalars().all()
        assert [(x.amount, x.reserve, x.key) for x in lots] == [(100, "pass", f"pass:{order_id}")]   # un seul lot
        assert len(s.execute(select(AuditLog).where(AuditLog.action == "ai_pass.paid")).all()) == 1
    assert len(outbox.sent) == 1                               # un seul reçu, malgré les rejeux
    mail = outbox.sent[0]
    assert mail["to"] == "maya@gmail.com" and f"AP-{year}-000001" in mail["subject"] and "AED 55.00" in mail["text"]
    assert "VAT" not in mail["text"] and f"/teacher/credits/receipt/{order_id}" in mail["text"]
    hist = client.get("/me/credits/history", headers=h).json()
    (bought,) = [e for e in hist["entries"] if e["kind"] == "purchase"]
    assert (bought["credits"], bought["order_id"], bought["label"]) == (100, order_id, f"AP-{year}-000001")
    # deuxième achat : le numéro suivant ; les deux lots s'ajoutent
    second = buy(client, h).json()["order_id"]
    play(client, second, "paid")
    assert client.get(f"/me/ai-pass/orders/{second}", headers=h).json()["receipt_no"] == f"AP-{year}-000002"
    assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 200


def test_bought_credits_are_spent_after_the_monthly_allowance(shop):
    client, engine, h, _outbox, _ids = shop
    me = client.get("/me", headers=h).json()
    play(client, buy(client, h).json()["order_id"], "paid")
    tid = thread(client, h, me["schools"][0]["id"])
    assert ask(client, h, tid).status_code == 200
    c = client.get("/me/credits", headers=h).json()
    assert (c["monthly"]["left"], c["pass"]["left"]) == (14, 100)              # le forfait d'abord
    with Session(bind=engine) as s:
        uid = uuid.UUID(me["user_id"])
        lot = s.execute(select(CreditEntry).where(CreditEntry.user_id == uid, CreditEntry.kind == "grant")).scalar_one()
        s.add(CreditEntry(user_id=uid, kind="debit", reserve="monthly", amount=-14, lot_id=lot.id, hold_id=uuid.uuid4()))
        s.commit()
    assert ask(client, h, tid).status_code == 200                               # forfait à zéro : le pass prend le relais
    c = client.get("/me/credits", headers=h).json()
    assert (c["monthly"]["left"], c["pass"]["left"], c["total"]) == (0, 99, 99)


@pytest.mark.parametrize("outcome,left,status", [("failed", False, "failed"), ("canceled", False, "canceled"),
                                                 ("pending", False, "pending"), (None, True, "canceled")])
def test_the_three_other_returns_add_nothing(shop, outcome, left, status):
    client, engine, h, outbox, _ids = shop
    order_id = buy(client, h).json()["order_id"]
    if outcome:
        play(client, order_id, outcome)
    o = client.get(f"/me/ai-pass/orders/{order_id}{'?left=1' if left else ''}", headers=h).json()
    assert (o["status"], o["receipt_no"], o["paid_at"]) == (status, None, None)
    assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 0 and outbox.sent == []
    with Session(bind=engine) as s:
        assert s.execute(select(CreditEntry).where(CreditEntry.kind == "purchase")).first() is None
    if status == "pending":                                    # en attente : le paiement peut encore aboutir
        assert play(client, order_id, "paid").json() == {"status": "paid"}
        assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 100


def test_checkout_needs_the_waiver_an_open_country_and_a_known_product(shop, monkeypatch):
    client, engine, h, _outbox, _ids = shop
    for over, reason in (({"waiver": False}, "waiver"), ({"country": "SA"}, "country"), ({"country": "FR"}, "country"),
                         ({"product": "school_1000"}, "product")):
        r = buy(client, h, **over)
        assert r.status_code == 400 and r.json()["detail"] == {"reason": reason}, over
    monkeypatch.setenv("ATLAS_PASS_COUNTRIES", "AE, sa, FR")   # la France reste fermée : Union européenne
    assert svc.countries() == ["AE", "SA"]
    assert buy(client, h, country="SA").status_code == 201
    monkeypatch.setenv("ATLAS_VAT_REGISTERED", "1")
    assert client.get("/me/ai-pass", headers=h).json()["vat_included"] is True
    with Session(bind=engine) as s:
        o = s.execute(select(AIPassOrder)).scalar_one()
        assert o.country == "SA" and o.waiver_at is not None and o.vat_included is False        # figé à la commande


def test_only_signed_messages_change_an_order(shop, monkeypatch):
    client, engine, h, _outbox, _ids = shop
    order_id = buy(client, h).json()["order_id"]
    ref = f"sim_{order_id.replace('-', '')}"
    # sans clés Stripe, le point d'entrée Stripe n'existe pas
    assert client.post("/payments/stripe/webhook", content=b"{}").status_code == 404
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_x")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", "whsec_test")
    with Session(bind=engine) as s:                             # une commande passée par Stripe
        o = s.execute(select(AIPassOrder)).scalar_one()
        o.provider, o.provider_ref = "stripe", "cs_test_1"
        s.commit()
    body = json.dumps({"id": "evt_1", "type": "checkout.session.completed",
                       "data": {"object": {"id": "cs_test_1", "payment_status": "paid", "status": "complete"}}}).encode()
    post = lambda sig, b=body: client.post("/payments/stripe/webhook", content=b, headers={"stripe-signature": sig})  # noqa: E731
    assert post("").status_code == 400 and post("t=1,v1=00").status_code == 400
    assert post(pay.sign("wrong-secret", body)).status_code == 400
    assert post(pay.sign("whsec_test", body, t=int(time.time()) - 3600)).status_code == 400      # trop vieux : rejeu refusé
    assert post(pay.sign("whsec_test", body), body + b" ").status_code == 400                     # corps modifié
    assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 0
    assert post(pay.sign("whsec_test", body)).json() == {"received": True}
    assert post(pay.sign("whsec_test", body)).json() == {"received": True}                        # rejoué : un seul lot
    assert client.get("/me/credits", headers=h).json()["pass"]["left"] == 100
    other = json.dumps({"id": "evt_2", "type": "invoice.paid", "data": {"object": {"id": "in_1"}}}).encode()
    assert post(pay.sign("whsec_test", other), other).json() == {"received": True}                # ne nous concerne pas
    unknown = body.replace(b"cs_test_1", b"cs_unknown")
    assert post(pay.sign("whsec_test", unknown), unknown).json() == {"received": True}            # commande inconnue : rien
    # avec de vraies clés, le simulateur est fermé
    assert client.post("/dev/payments/simulate", json={"ref": ref, "outcome": "paid"}).status_code == 404


def test_stripe_checkout_sends_the_amount_and_never_a_card(shop, monkeypatch):
    client, _engine, h, _outbox, _ids = shop
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_x")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", "whsec_test")
    sent = {}

    def call(self, method, path, data=None):
        sent.update(method=method, path=path, data=data)
        return {"id": "cs_test_9", "url": "https://checkout.stripe.com/c/pay/cs_test_9", "payment_status": "unpaid", "status": "open"}
    monkeypatch.setattr(pay.StripeProvider, "_call", call)
    r = buy(client, h, lang="ar")
    assert r.status_code == 201 and r.json()["url"] == "https://checkout.stripe.com/c/pay/cs_test_9"
    d = sent["data"]
    assert (sent["method"], sent["path"], d["mode"]) == ("POST", "/checkout/sessions", "payment")
    assert (d["line_items[0][price_data][currency]"], d["line_items[0][price_data][unit_amount]"]) == ("aed", "5500")
    assert d["customer_email"] == "maya@gmail.com" and d["locale"] == "ar" and d["metadata[order_id]"] == r.json()["order_id"]
    assert "/teacher/credits/pass/return?order=" in d["success_url"] and d["cancel_url"].endswith("&left=1")
    assert not any("card" in k for k in d)
    # le prestataire ne répond pas : rien n'est créé, message clair
    monkeypatch.setattr(pay.StripeProvider, "_call", lambda *a, **k: (_ for _ in ()).throw(pay.PaymentError("down")))
    r = buy(client, h)
    assert r.status_code == 502 and r.json()["detail"] == {"reason": "provider"}


def test_the_pass_is_closed_to_school_teachers_staff_and_other_accounts(shop, monkeypatch):
    """Invariant 7, et qui achète : un enseignant d'école et le staff n'achètent pas ; chacun ne voit que SES commandes."""
    client, _engine, a, _outbox, _ids = shop
    b, _ = teacher(client, "noor@gmail.com", name="5C")
    order_a = buy(client, a).json()["order_id"]
    assert client.get(f"/me/ai-pass/orders/{order_a}", headers=b).status_code == 404
    assert client.get(f"/me/ai-pass/orders/{order_a}?left=1", headers=b).status_code == 404
    assert client.get(f"/me/ai-pass/orders/{order_a}", headers=a).json()["status"] == "pending"   # B n'a rien annulé
    play(client, order_a, "paid")
    assert client.get("/me/credits", headers=b).json()["pass"]["left"] == 0
    client.cookies.clear()
    for email in (TEACHER, SUPER):
        who = {"authorization": f"Bearer {client.post('/dev/login', json={'email': email}).json()['token']}"}
        assert client.get("/me/ai-pass", headers=who).json()["eligible"] is False
        assert buy(client, who).status_code == 403
        assert client.get(f"/me/ai-pass/orders/{order_a}", headers=who).status_code == 404
    assert client.get("/me/ai-pass").status_code == 401 and buy(client, {}).status_code == 401
    # production sans clés : l'achat est fermé, le simulateur aussi
    monkeypatch.setattr(pay, "_is_prod", lambda: True)
    assert client.get("/me/ai-pass", headers=a).json()["open"] is False
    assert buy(client, a).json()["detail"] == {"reason": "closed"}
    assert client.get("/me/credits", headers=a).json()["pass_available"] is False


def test_receipt_numbers_follow_each_other_and_valid_until_is_twelve_months(shop):
    assert svc._plus_months(datetime(2026, 12, 14, tzinfo=timezone.utc), 12).date().isoformat() == "2027-12-14"
    assert svc._plus_months(datetime(2028, 2, 29, tzinfo=timezone.utc), 12).date().isoformat() == "2029-02-28"
    assert svc._plus_months(datetime(2026, 3, 31, tzinfo=timezone.utc), 1).date().isoformat() == "2026-04-30"
    assert credits_service.PASS_MONTHS == 12 == svc.PRODUCTS["teacher_100"]["months"]
