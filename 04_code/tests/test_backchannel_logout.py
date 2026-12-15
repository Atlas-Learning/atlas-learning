"""Phase M, M7 : déconnexion globale (`docs/refonte/25-sso-ecoles.md`).

Courtier → Atlas : jeton OIDC Back-Channel Logout validé (signature, émetteur, audience, iat, jti,
événement, pas de nonce), session close, jetons d'accès antérieurs refusés, rejeu refusé.
Atlas → courtier : la déconnexion d'Atlas ferme la session Keycloak qui l'avait ouverte.
"""
import time
import uuid
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import select

from src.models.audit import AuditLog
from src.models.identity import AuthSession
from src.models.org import AppUser, Organization
from src.onboarding import domains as dom
from src.rbac import keycloak_admin, oidc
from src.rbac import sessions as auth_sessions
from tests.phase_d_fixtures import build, teardown
from tests.test_school_sso import ISSUER, broker  # noqa: F401  (fixture)

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
EVENT = {"http://schemas.openid.net/event/backchannel-logout": {}}


@pytest.fixture()
def signed(monkeypatch):
    monkeypatch.setattr(oidc, "_signing_key", lambda provider, tok: _KEY.public_key())


def _logout_token(**over):
    body = {"iss": ISSUER, "aud": "atlas-schools", "iat": int(time.time()), "jti": uuid.uuid4().hex,
            "events": EVENT, "sid": "kc-sid-1", **over}
    return jwt.encode({k: v for k, v in body.items() if v is not None}, _KEY, algorithm="RS256")


def _sign_in(client, monkeypatch, s, ids, sid="kc-sid-1"):
    u = s.get(AppUser, ids["t4a"])
    dom.add(s, s.get(Organization, ids["org_a"]), u.email.split("@")[1], trusted="super_admin")
    s.commit()
    r = client.get("/oauth/schools/start", follow_redirects=False)
    q = parse_qs(urlparse(r.headers["location"]).query)
    nonce = q["nonce"][0]
    monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": "x"})
    monkeypatch.setattr(oidc, "resolve_identity", lambda p, t, nonce=None: {
        "iss": ISSUER, "sub": "kc-user-1", "sid": sid, "email": u.email, "email_verified": True,
        "organization": [str(ids["org_a"])], "nonce": nonce})
    cb = client.get(f"/oauth/schools/callback?code=c&state={q['state'][0]}", follow_redirects=False)
    frag = parse_qs(cb.headers["location"].split("#", 1)[1])
    cookie = cb.headers["set-cookie"].split(";")[0].split("=", 1)[1]
    return frag["token"][0], uuid.UUID(frag["sid"][0]), cookie


def _post(client, token):
    return client.post("/oauth/schools/backchannel-logout", content=f"logout_token={token}",
                       headers={"Content-Type": "application/x-www-form-urlencoded"})


def test_idp_logout_closes_the_session_and_cuts_access_tokens(broker, signed, monkeypatch):
    client, ids, s = build()
    try:
        access, sid, refresh = _sign_in(client, monkeypatch, s, ids)
        assert s.get(AuthSession, sid).idp_sid == "kc-sid-1"
        assert client.get("/me", headers={"Authorization": f"Bearer {access}"}).status_code == 200
        time.sleep(1.1)                     # le jeton d'accès est émis à la seconde
        tok = _logout_token()
        r = _post(client, tok)
        assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
        s.expire_all()
        sess = s.get(AuthSession, sid)
        assert sess.revoked_at is not None and sess.revoked_reason == "idp_logout"
        # jeton d'accès déjà émis : refusé tout de suite ; renouvellement : refusé
        assert client.get("/me", headers={"Authorization": f"Bearer {access}"}).status_code == 401
        client.cookies.clear()
        rr = client.post("/auth/refresh", json={"sid": str(sid)},
                         headers={"cookie": f"{auth_sessions.cookie_name(sid)}={refresh}"})
        assert rr.status_code == 401
        # rejeu du même jeton : refusé
        assert _post(client, tok).status_code == 400
        assert any(a.action == "auth.idp_logout" for a in s.execute(select(AuditLog)).scalars())
        # une nouvelle connexion fonctionne : son jeton est postérieur à la coupure
        access2, _sid2, _ = _sign_in(client, monkeypatch, s, ids, sid="kc-sid-2")
        assert client.get("/me", headers={"Authorization": f"Bearer {access2}"}).status_code == 200
    finally:
        teardown()


def test_logout_by_subject_closes_every_session_of_that_identity(broker, signed, monkeypatch):
    client, ids, s = build()
    try:
        _a, sid1, _ = _sign_in(client, monkeypatch, s, ids, sid="kc-a")
        _b, sid2, _ = _sign_in(client, monkeypatch, s, ids, sid="kc-b")
        assert _post(client, _logout_token(sid=None, sub="kc-user-1")).status_code == 200
        s.expire_all()
        assert all(s.get(AuthSession, x).revoked_at is not None for x in (sid1, sid2))
        # un sujet inconnu : réponse 200, rien à apprendre, rien de fermé
        assert _post(client, _logout_token(sid=None, sub="nobody")).status_code == 200
    finally:
        teardown()


@pytest.mark.parametrize("over", [
    {"nonce": "n"},                                          # un ID token déguisé
    {"events": {"other": {}}},                               # pas l'événement de déconnexion
    {"aud": "someone-else"},
    {"iss": "http://evil.test/realms/schools"},
    {"iat": int(time.time()) - 3600},                        # trop ancien
    {"jti": None},
    {"sid": None, "sub": None},
])
def test_invalid_logout_tokens_are_refused(broker, signed, monkeypatch, over):
    client, ids, s = build()
    try:
        _a, sid, _ = _sign_in(client, monkeypatch, s, ids)
        assert _post(client, _logout_token(**over)).status_code == 400
        s.expire_all()
        assert s.get(AuthSession, sid).revoked_at is None
    finally:
        teardown()


def test_unsigned_or_foreign_key_and_unknown_provider(broker, signed, monkeypatch):
    client, ids, s = build()
    try:
        other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        forged = jwt.encode({"iss": ISSUER, "aud": "atlas-schools", "iat": int(time.time()), "jti": "x",
                             "events": EVENT, "sid": "kc-sid-1"}, other, algorithm="RS256")
        assert _post(client, forged).status_code == 400
        assert _post(client, "").status_code == 400
        assert client.post("/oauth/google/backchannel-logout", content="logout_token=x",
                           headers={"Content-Type": "application/x-www-form-urlencoded"}).status_code == 404
    finally:
        teardown()


class _FakeKC:
    closed: list = []

    def delete_session(self, sid):
        _FakeKC.closed.append(sid)

    def close(self):
        pass


def test_atlas_logout_closes_the_broker_session(broker, signed, monkeypatch):
    client, ids, s = build()
    try:
        _FakeKC.closed = []
        monkeypatch.setattr(keycloak_admin.KeycloakAdmin, "from_env", classmethod(lambda cls: _FakeKC()))
        access, sid, refresh = _sign_in(client, monkeypatch, s, ids, sid="kc-sid-9")
        client.cookies.clear()
        r = client.post("/auth/logout", json={"sid": str(sid)},
                        headers={"cookie": f"{auth_sessions.cookie_name(sid)}={refresh}"})
        assert r.status_code == 200 and _FakeKC.closed == ["kc-sid-9"]
        # « se déconnecter partout » : toutes les sessions du courtier
        _a, sid2, _ = _sign_in(client, monkeypatch, s, ids, sid="kc-sid-10")
        r = client.post("/auth/logout-all", headers={"Authorization": f"Bearer {_a}"})
        assert r.status_code == 200 and "kc-sid-10" in _FakeKC.closed
    finally:
        teardown()
