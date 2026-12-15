"""Phase K, K3 : lien magique et code à 6 chiffres de l'enseignant individuel (écrans A2 et A3).

Le lien et le code ne servent qu'une fois à eux deux, 15 minutes ; la demande répond de la même
façon qu'un compte existe ou non ; une adresse d'école cliente ne reçoit pas de lien."""
import re
import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

import src.api.app as appmod
from src.models.base import utcnow
from src.models.identity import AuthSession, EmailChallenge, TermsAcceptance
from src.models.org import AppUser, Organization
from src.onboarding import individual as ind
from src.rbac import email_link as svc
from src.rbac.auth import parse_token
from tests.test_identity_sessions import SUPER, TEACHER, world  # noqa: F401  (fixture `world`)

V = ind.TERMS_VERSION
NEW = "maya@gmail.com"


class Outbox:
    def __init__(self):
        self.sent = []

    def send(self, *, to, subject, html, text):
        self.sent.append({"to": to, "subject": subject, "html": html, "text": text})


@pytest.fixture()
def mail(world):
    box = Outbox()
    appmod.app.dependency_overrides[appmod.get_email_sender] = lambda: box
    client, engine, ids = world
    return client, engine, ids, box


def ask(client, email=NEW, intent="signup", accept=V, lang="en"):
    body = {"email": email, "intent": intent, "lang": lang}
    if accept:
        body["accepted_version"] = accept
    return client.post("/auth/email/start", json=body)


def secrets_of(message):
    """(identifiant, jeton du lien, code) lus dans l'e-mail, comme le ferait l'enseignant."""
    m = re.search(r"/link/open#c=([0-9a-f-]{36})&t=([\w-]+)", message["html"])
    code = re.search(r"type this code: (\d{3}) (\d{3})", message["text"])
    return uuid.UUID(m.group(1)), m.group(2), code.group(1) + code.group(2)


def confirm(client, cid, **how):
    client.cookies.clear()
    return client.post("/auth/email/confirm", json={"challenge_id": str(cid), **how})


def test_sign_up_with_the_link_then_neither_link_nor_code_works_again(mail):
    client, engine, _ids, box = mail
    r = ask(client)
    assert r.status_code == 200 and set(r.json()) == {"challenge_id", "ttl_s"} and r.json()["ttl_s"] == 900
    (msg,) = box.sent
    assert msg["to"] == NEW and "Open Atlas" in msg["html"] and "افتح أطلس" in msg["html"]
    cid, token, code = secrets_of(msg)
    assert str(cid) == r.json()["challenge_id"]
    with Session(bind=engine) as s:                      # rien de secret en base
        ch = s.get(EmailChallenge, cid)
        assert token not in (ch.token_hash, ch.code_hash) and code not in (ch.token_hash, ch.code_hash)
    # un filtre de messagerie peut « ouvrir » le lien autant qu'il veut : rien n'est consommé
    for _ in range(3):
        assert client.get(f"/auth/email/peek?c={cid}&t={token}").json() == {"email": NEW}
    ok = confirm(client, cid, token=token)
    assert ok.status_code == 200 and ok.json()["created"] is True and "atlas_rt_" in ok.headers["set-cookie"]
    with Session(bind=engine) as s:
        user = s.get(AppUser, uuid.UUID(parse_token(ok.json()["token"])))
        assert user.email == NEW and ind.individual_school(s, user.id) is not None
        assert len(s.execute(select(TermsAcceptance)).all()) == 3
        assert s.execute(select(AuthSession)).scalar_one().method == "magic_link"
    for how in ({"token": token}, {"code": code}):
        again = confirm(client, cid, **how)
        assert again.status_code == 401 and again.json()["detail"] == {"reason": "used"}
    assert client.get(f"/auth/email/peek?c={cid}&t={token}").json()["detail"] == {"reason": "used"}


def test_sign_in_with_the_code_typed_on_another_device(mail):
    client, engine, _ids, box = mail
    cid, _token, code = secrets_of((ask(client), box.sent[-1])[1])
    assert confirm(client, cid, code=f" {code[:3]} {code[3:]} ").json()["created"] is True     # espaces tolérés
    # connexion suivante : même adresse, intention « login », le compte existe
    cid2, _t2, code2 = secrets_of((ask(client, intent="login", accept=None), box.sent[-1])[1])
    back = confirm(client, cid2, code=code2)
    assert back.status_code == 200 and back.json()["created"] is False
    with Session(bind=engine) as s:
        assert len(s.execute(select(Organization).where(Organization.org_type == "individual")).all()) == 1


def test_five_wrong_codes_close_the_code_but_not_the_link(mail):
    client, engine, _ids, box = mail
    cid, token, code = secrets_of((ask(client), box.sent[-1])[1])
    wrong = "000000" if code != "000000" else "111111"
    tries = [confirm(client, cid, code=wrong) for _ in range(5)]
    assert [t.status_code for t in tries] == [401, 401, 401, 401, 429]
    assert tries[0].json()["detail"] == {"reason": "invalid"} and tries[4].json()["detail"] == {"reason": "attempts"}
    assert confirm(client, cid, code=code).status_code == 429          # même le bon code est refusé
    assert confirm(client, cid, code="12").status_code == 429
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == NEW)).first() is None
    assert confirm(client, cid, token=token).status_code == 200        # le lien de l'e-mail reste bon


def test_link_and_code_expire_after_fifteen_minutes(mail):
    client, engine, _ids, box = mail
    cid, token, code = secrets_of((ask(client), box.sent[-1])[1])
    with Session(bind=engine) as s:
        s.get(EmailChallenge, cid).expires_at = utcnow() - timedelta(seconds=1)
        s.commit()
    for r in (confirm(client, cid, token=token), confirm(client, cid, code=code),
              client.get(f"/auth/email/peek?c={cid}&t={token}")):
        assert r.status_code == 401 and r.json()["detail"] == {"reason": "expired"}
    bad = [confirm(client, uuid.uuid4(), token="x"), confirm(client, cid, token="wrong"),
           client.get(f"/auth/email/peek?c={cid}&t=wrong")]
    assert [b.status_code for b in bad] == [401, 401, 401]
    assert confirm(client, cid).status_code == 400 and confirm(client, cid, token="a", code="1").status_code == 400


def test_the_request_answers_the_same_whether_an_account_exists_or_not(mail):
    client, engine, _ids, box = mail
    cid, token, _c = secrets_of((ask(client), box.sent[-1])[1])
    confirm(client, cid, token=token)                                   # le compte de Maya existe
    known, unknown = ask(client, intent="login", accept=None), ask(client, "nobody@gmail.com", intent="login", accept=None)
    assert known.status_code == unknown.status_code == 200
    assert set(known.json()) == set(unknown.json()) == {"challenge_id", "ttl_s"}
    assert [m["to"] for m in box.sent[-2:]] == [NEW, "nobody@gmail.com"]
    assert box.sent[-1]["subject"] == box.sent[-2]["subject"]
    # « Créer mon compte » avec une adresse qui a déjà un compte : on connecte, sans rien recréer
    cid3, token3, _c3 = secrets_of((ask(client), box.sent[-1])[1])
    assert confirm(client, cid3, token=token3).json()["created"] is False


def test_proving_an_unknown_address_gives_a_ticket_to_finish_signing_up(mail):
    client, engine, _ids, box = mail
    cid, token, _c = secrets_of((ask(client, intent="login", accept=None), box.sent[-1])[1])
    r = confirm(client, cid, token=token)
    assert r.status_code == 200 and r.json()["needs_signup"] is True and r.json()["email"] == NEW
    assert "set-cookie" not in r.headers
    ticket = r.json()["ticket"]
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == NEW)).first() is None
    client.cookies.clear()
    assert client.post("/auth/email/finish", json={"ticket": ticket, "accepted_version": "old"}).json()["detail"] == {"reason": "terms"}
    assert client.post("/auth/email/finish", json={"ticket": "forged.0000", "accepted_version": V}).status_code == 401
    done = client.post("/auth/email/finish", json={"ticket": ticket, "accepted_version": V, "lang": "ar"})
    assert done.status_code == 201 and done.json()["created"] is True and "atlas_rt_" in done.headers["set-cookie"]
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == NEW)).scalar_one().lang == "ar"
    assert client.post("/auth/email/finish", json={"ticket": ticket, "accepted_version": V}).json()["detail"] == {"reason": "used"}


def test_a_client_school_address_gets_no_link(mail):
    client, engine, _ids, box = mail
    with Session(bind=engine) as s:
        s.add(Organization(name="Al Noor Academy", domain="alnoor.example"))
        s.commit()
    for intent in ("signup", "login"):
        r = ask(client, "someone@alnoor.example", intent=intent)
        assert r.status_code == 409 and r.json()["detail"] == {"reason": "school", "name": "Al Noor Academy"}
    assert box.sent == []
    with Session(bind=engine) as s:
        assert s.execute(select(EmailChallenge)).first() is None


@pytest.mark.parametrize("email", [SUPER, TEACHER])
def test_school_and_staff_accounts_do_not_open_with_this_link(mail, email):
    """Preuve de l'adresse ou non : un compte qui n'est pas un espace individuel se connecte autrement."""
    client, engine, _ids, box = mail
    r = ask(client, email, intent="login", accept=None)
    assert r.status_code == 200                                         # réponse constante
    cid, token, _c = secrets_of(box.sent[-1])
    out = confirm(client, cid, token=token)
    assert out.status_code == 403 and out.json()["detail"] == {"reason": "other_account"} and "set-cookie" not in out.headers
    with Session(bind=engine) as s:
        assert s.execute(select(AuthSession)).first() is None


def test_closed_sign_up_invalid_address_missing_terms_and_rate_limit(mail, monkeypatch):
    client, engine, _ids, box = mail
    for bad in ("", "not-an-email", "a@b", "a b@c.io"):
        assert ask(client, bad).json()["detail"] == {"reason": "invalid"}
    assert ask(client, accept=None).json()["detail"] == {"reason": "terms"}
    assert ask(client, accept="2020-01-01").json()["detail"] == {"reason": "terms"}
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "0")
    assert ask(client).status_code == 403 and ask(client).json()["detail"] == {"reason": "closed"}
    # inscription fermée : une adresse inconnue prouvée n'obtient ni compte ni billet
    cid, token, _c = secrets_of((ask(client, "x@gmail.com", intent="login", accept=None), box.sent[-1])[1])
    assert confirm(client, cid, token=token).json()["detail"] == {"reason": "other_account"}
    assert box.sent and len(box.sent) == 1
    # limite : cinq demandes par heure et par adresse (les refus comptent aussi)
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    codes = [ask(client, "limit@gmail.com").status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
    assert len(box.sent) == 6


def test_ticket_is_only_a_proof_of_address():
    from src.rbac.auth import make_token
    t = make_token("a@b.io", purpose=svc.TICKET_PURPOSE, ttl_s=60)
    assert parse_token(t, purpose=svc.TICKET_PURPOSE) == "a@b.io"
    with pytest.raises(ValueError):
        parse_token(t)                                                  # jamais un jeton de session
    with pytest.raises(ValueError):
        parse_token(make_token("a@b.io"), purpose=svc.TICKET_PURPOSE)
