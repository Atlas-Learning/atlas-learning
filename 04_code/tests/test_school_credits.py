"""Phase K, K9 : crédits IA d'une école cliente. Cagnotte, usage par enseignant, transferts,
AI Pass d'école (carte ou facture et virement). Invariant 4 : usage seulement."""
import json
import uuid

import pytest
from sqlalchemy import select

from src.api import app as appmod
from src.api import credits_service as cr
from src.api import school_credits_service as svc
from src.imports import ai
from src.models.audit import AuditLog
from src.models.credits import CreditEntry
from src.models.measurement import School
from src.models.payments import AIPassOrder
from src.notify.email import FakeEmailSender
from tests.phase_d_fixtures import auth, build, teardown
from tests.test_credits import REPLY


@pytest.fixture()
def school(monkeypatch):
    monkeypatch.setenv("OIDC_DEV_LOGIN", "1")
    monkeypatch.setenv("ATLAS_ENV", "dev")
    monkeypatch.setenv("RATE_LIMIT_DISABLED", "1")
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET", raising=False)
    client, ids, s = build()
    s.get(School, ids["a1"]).ai_import_enabled = True
    s.commit()
    outbox = FakeEmailSender()
    appmod.app.dependency_overrides[appmod.get_email_sender] = lambda: outbox
    ai.set_client(ai.FakeImportClient(REPLY.replace('"M4"', '"M.G4.EQ"')))
    yield client, ids, s, outbox
    ai.set_client(None)
    teardown()


def ask(client, ids, who, n=1):
    th = client.post("/assistant/threads", json={"school_id": str(ids["a1"]), "subject": "MATH"}, headers=auth(ids[who])).json()["id"]
    for i in range(n):
        r = client.post(f"/assistant/threads/{th}/messages", json={"text": f"Question {i}"}, headers=auth(ids[who]))
        assert r.status_code == 200, r.text


def base(ids):
    return f"/schools/{ids['a1']}"


def test_the_school_pool_is_100_per_teacher_and_follows_what_they_use(school):
    client, ids, s, _ = school
    ask(client, ids, "t4a", 3)
    o = client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()
    assert (o["applies"], o["school"], o["teachers"], o["per_teacher"]) == (True, "A1", 2, 100)
    assert o["month"] | {"renews_on": ""} == {"total": 200, "left": 197, "used": 3, "renews_on": ""}
    assert o["pass"] == {"left": 0, "next_expiry": None, "lots": []} and o["low_teachers"] == 0
    rows = client.get(f"{base(ids)}/ai-credits/teachers", headers=auth(ids["ped"])).json()["teachers"]
    assert [(r["email"], r["given"], r["used"], r["left"], r["low"]) for r in rows] == [
        ("t4a@a1.io", 100, 3, 97, False), ("t4b@a1.io", 100, 0, 100, False)]
    assert rows[0]["last_use"] and rows[1]["last_use"] is None
    # invariant 4 : usage seulement, rien qui vienne des résultats d'élèves
    assert set(rows[0]) == {"user_id", "email", "given", "used", "left", "last_use", "low"}
    assert not any(k in json.dumps(o) for k in ("mastery", "ability", "unlocked", "student"))
    # l'enseignant d'école voit ses crédits, sans achat possible
    c = client.get("/me/credits", headers=auth(ids["t4a"])).json()
    assert (c["total"], c["monthly"]["of"], c["school"], c["pass_available"]) == (97, 100, True, False)


def test_moving_credits_between_two_teachers_keeps_the_total_and_tells_both(school):
    client, ids, s, outbox = school
    ask(client, ids, "t4a", 2)
    r = client.post(f"{base(ids)}/ai-credits/move", json={"from_user": str(ids["t4b"]), "to_user": str(ids["t4a"]), "credits": 30},
                    headers=auth(ids["it"]))
    assert r.status_code == 200, r.text
    assert r.json() == {"from": {"email": "t4b@a1.io", "left": 70}, "to": {"email": "t4a@a1.io", "left": 128}, "credits": 30}
    rows = {x["email"]: x for x in client.get(f"{base(ids)}/ai-credits/teachers", headers=auth(ids["it"])).json()["teachers"]}
    assert (rows["t4a@a1.io"]["given"], rows["t4a@a1.io"]["left"]) == (130, 128)
    assert (rows["t4b@a1.io"]["given"], rows["t4b@a1.io"]["left"]) == (70, 70)
    assert client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()["month"]["left"] == 198        # rien n'est créé
    assert sorted((m["to"], m["subject"].split(" / ")[0]) for m in outbox.sent) == [
        ("t4a@a1.io", "Your school added 30 AI credits"), ("t4b@a1.io", "Your school moved 30 of your AI credits")]
    ha = client.get("/me/credits/history", headers=auth(ids["t4a"])).json()["entries"]
    hb = client.get("/me/credits/history", headers=auth(ids["t4b"])).json()["entries"]
    assert [(e["kind"], e["credits"], e["label"]) for e in ha if e["kind"].startswith("transfer")] == [("transfer_in", 30, "it@a.io")]
    assert [(e["kind"], e["credits"], e["label"]) for e in hb if e["kind"].startswith("transfer")] == [("transfer_out", -30, "it@a.io")]
    # les crédits déplacés restent ceux du mois : ils s'arrêtent avec lui
    lots = s.execute(select(CreditEntry).where(CreditEntry.user_id == ids["t4a"], CreditEntry.kind == "transfer_in")).scalars().all()
    assert [(x.reserve, cr.ensure_utc(x.expires_at) == cr.month_end()) for x in lots] == [("monthly", True)]
    log = s.execute(select(AuditLog).where(AuditLog.action == "credits.moved")).scalar_one()
    assert log.user_id == ids["it"] and log.details == {"from": str(ids["t4b"]), "to": str(ids["t4a"]), "credits": 30}
    # refus : plus que ce qu'il a, zéro, à soi-même, quelqu'un d'une autre école
    for body, status, reason in (({"from_user": str(ids["t4b"]), "to_user": str(ids["t4a"]), "credits": 71}, 409, "short"),
                                 ({"from_user": str(ids["t4b"]), "to_user": str(ids["t4a"]), "credits": 0}, 400, "amount"),
                                 ({"from_user": str(ids["t4a"]), "to_user": str(ids["t4a"]), "credits": 5}, 400, "teacher"),
                                 ({"from_user": str(ids["t4x"]), "to_user": str(ids["t4a"]), "credits": 5}, 404, "teacher"),
                                 ({"from_user": str(ids["t4a"]), "to_user": str(ids["ped"]), "credits": 5}, 404, "teacher")):
        r = client.post(f"{base(ids)}/ai-credits/move", json=body, headers=auth(ids["ped"]))
        assert (r.status_code, r.json()["detail"]["reason"]) == (status, reason), body
    assert client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()["month"]["left"] == 198


def buy(client, ids, who="it", **over):
    body = {"quantity": 1, "method": "card", "invoice_to": "A1 School LLC", **over}
    return client.post(f"{base(ids)}/ai-pass/checkout", json=body, headers=auth(ids[who]))


def test_a_school_pass_paid_by_card_fills_the_school_pool_then_goes_to_teachers(school):
    client, ids, s, outbox = school
    cat = client.get(f"{base(ids)}/ai-pass", headers=auth(ids["it"])).json()
    assert cat["product"] == {"code": "school_1000", "credits": 1000, "amount_minor": 55000, "currency": "AED", "months": 12}
    assert (cat["card"], cat["invoice_to"], cat["vat_included"]) == (True, "A1", False)
    r = buy(client, ids, quantity=2, tax_no="100123456700003")
    assert r.status_code == 201, r.text
    order_id = r.json()["order_id"]
    assert "/pay/simulated?ref=sim_" in r.json()["url"]
    assert client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()["pass"]["left"] == 0
    ref = f"sim_{order_id.replace('-', '')}"
    assert client.post("/dev/payments/simulate", json={"ref": ref, "outcome": "paid", "times": 3}).json() == {"status": "paid"}
    o = client.get(f"{base(ids)}/ai-pass/orders/{order_id}", headers=auth(ids["ped"])).json()
    assert (o["status"], o["quantity"], o["credits"], o["amount_minor"], o["tax_no"]) == ("paid", 2, 2000, 110000, "100123456700003")
    assert o["receipt_no"].startswith("AP-") and len(outbox.sent) == 1 and outbox.sent[0]["to"] == "it@a.io"
    pool = client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()["pass"]
    assert (pool["left"], len(pool["lots"]), pool["lots"][0]["by"], pool["lots"][0]["credits"]) == (2000, 1, "it@a.io", 2000)
    assert client.get("/me/credits", headers=auth(ids["t4a"])).json()["total"] == 100        # l'école décide qui en reçoit
    r = client.post(f"{base(ids)}/ai-credits/give", json={"to_user": str(ids["t4a"]), "credits": 50}, headers=auth(ids["ped"]))
    assert r.status_code == 200 and r.json() == {"to": {"email": "t4a@a1.io", "left": 150}, "pass_left": 1950, "credits": 50}
    c = client.get("/me/credits", headers=auth(ids["t4a"])).json()
    assert (c["total"], c["monthly"]["left"], c["pass"]["left"], c["pass"]["next_expiry"]) == (150, 100, 50, o["valid_until"])
    assert outbox.sent[-1]["to"] == "t4a@a1.io" and "added 50" in outbox.sent[-1]["subject"]
    for body, status in (({"to_user": str(ids["t4a"]), "credits": 1951}, 409), ({"to_user": str(ids["t4x"]), "credits": 5}, 404)):
        assert client.post(f"{base(ids)}/ai-credits/give", json=body, headers=auth(ids["it"])).status_code == status
    assert s.execute(select(AuditLog).where(AuditLog.action == "credits.given")).scalar_one().details == {
        "to": str(ids["t4a"]), "credits": 50}
    # le forfait du mois part d'abord, les crédits de l'école ensuite
    ask(client, ids, "t4a", 1)
    c = client.get("/me/credits", headers=auth(ids["t4a"])).json()
    assert (c["monthly"]["left"], c["pass"]["left"]) == (99, 50)


def test_a_school_pass_on_invoice_waits_for_the_transfer(school):
    client, ids, s, outbox = school
    r = buy(client, ids, who="ped", method="invoice", quantity=3)
    assert r.status_code == 201 and r.json()["url"] is None and r.json()["invoice_no"].endswith("-000001")
    order_id = r.json()["order_id"]
    (mail,) = outbox.sent
    assert mail["to"] == "ped@a1.io" and r.json()["invoice_no"] in mail["subject"] and "AED 1650.00" in mail["text"]
    assert client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()["pass"]["left"] == 0
    assert [(x["status"], x["method"]) for x in client.get(f"{base(ids)}/ai-pass/orders", headers=auth(ids["it"])).json()["orders"]] == [
        ("pending", "invoice")]
    # seule l'équipe Atlas constate le virement
    for who in ("it", "ped", "t4a"):
        assert client.get("/console/ai-pass/transfers", headers=auth(ids[who])).status_code == 403
        assert client.post(f"/console/ai-pass/orders/{order_id}/received", headers=auth(ids[who])).status_code == 403
    (waiting,) = client.get("/console/ai-pass/transfers", headers=auth(ids["sup"])).json()["orders"]
    assert (waiting["school"], waiting["invoice_no"], waiting["credits"]) == ("A1", r.json()["invoice_no"], 3000)
    for _ in range(2):                                        # constaté deux fois : un seul lot
        got = client.post(f"/console/ai-pass/orders/{order_id}/received", headers=auth(ids["sup"]))
        assert got.status_code == 200 and got.json()["status"] == "paid"
    assert client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"])).json()["pass"]["left"] == 3000
    assert client.get("/console/ai-pass/transfers", headers=auth(ids["sup"])).json()["orders"] == []
    assert client.post(f"/console/ai-pass/orders/{uuid.uuid4()}/received", headers=auth(ids["sup"])).status_code == 404
    assert s.execute(select(AuditLog).where(AuditLog.action == "ai_pass.transfer_received")).first() is not None


def test_school_checkout_refuses_bad_orders(school):
    client, ids, s, _ = school
    for over, reason in (({"quantity": 0}, "quantity"), ({"quantity": 51}, "quantity"), ({"invoice_to": "  "}, "invoice_to")):
        r = buy(client, ids, **over)
        assert r.status_code == 400 and r.json()["detail"]["reason"] == reason, over
    assert buy(client, ids, method="cash").status_code == 422
    s.get(School, ids["a1"]).country = "FR"                   # Union européenne : pas de vente
    s.commit()
    assert buy(client, ids).json()["detail"]["reason"] == "country"
    assert s.execute(select(AIPassOrder)).first() is None


def test_only_it_and_leadership_of_the_school_manage_its_credits(school):
    """Invariant 7 et « qui » : enseignant, coordinateur, direction de groupe, parent, autre organisation : refusés."""
    client, ids, s, _ = school
    order_id = buy(client, ids).json()["order_id"]
    calls = [("get", "/ai-credits", None), ("get", "/ai-credits/teachers", None), ("get", "/ai-pass", None), ("get", "/ai-pass/orders", None),
             ("get", f"/ai-pass/orders/{order_id}", None),
             ("post", "/ai-credits/move", {"from_user": str(ids["t4a"]), "to_user": str(ids["t4b"]), "credits": 5}),
             ("post", "/ai-credits/give", {"to_user": str(ids["t4a"]), "credits": 5}),
             ("post", "/ai-pass/checkout", {"quantity": 1, "method": "invoice", "invoice_to": "X"})]
    for who in ("t4a", "lead", "ga", "parent", "lead_b", "t4x"):
        for method, path, body in calls:
            r = getattr(client, method)(base(ids) + path, headers=auth(ids[who]), **({"json": body} if body else {}))
            assert r.status_code == 403, (who, path, r.status_code)
    for method, path, body in calls:
        assert getattr(client, method)(base(ids) + path, **({"json": body} if body else {})).status_code == 401, path
    # l'admin IT de l'organisation A n'a aucune prise sur l'école de l'organisation B, ni sur ses commandes
    assert client.get(f"/schools/{ids['b1']}/ai-credits", headers=auth(ids["it"])).status_code == 403
    assert client.get(f"/schools/{ids['a2']}/ai-pass/orders/{order_id}", headers=auth(ids["it"])).status_code == 404
    assert client.get(f"/me/ai-pass/orders/{order_id}", headers=auth(ids["t4a"])).status_code == 404
    assert s.execute(select(CreditEntry).where(CreditEntry.kind.in_(("transfer_in", "transfer_out")))).first() is None
    # direction et admin IT : oui
    for who in ("it", "ped", "sup"):
        assert client.get(f"{base(ids)}/ai-credits", headers=auth(ids[who])).status_code == 200, who


def test_an_individual_space_has_no_school_pool(school):
    client, ids, s, _ = school
    from src.models.org import Organization
    s.get(Organization, ids["org_a"]).org_type = "individual"
    s.commit()
    r = client.get(f"{base(ids)}/ai-credits", headers=auth(ids["it"]))
    assert r.status_code == 403 and r.json()["detail"] == {"reason": "not_school"}
    assert svc.applies(s, s.get(School, ids["a1"])) is False
