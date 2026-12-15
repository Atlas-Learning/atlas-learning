"""Phase K, K1 : identités de connexion, sessions renouvelables, limites de débit.

Le cœur : un e-mail seulement ANNONCÉ par un fournisseur n'ouvre jamais un compte existant
(usurpation par e-mail, dite « nOAuth »). Aucun réseau : découverte, échange de code et clé de
signature sont remplacés ; la validation du jeton tourne en cryptographie réelle.
"""
import os
import tempfile
import time
import uuid
from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.testclient import TestClient

import src.api.app as appmod
from src.db import make_engine
from src.models.audit import AuditLog
from src.models.base import Base, Role, utcnow
from src.models.identity import AuthSession, RateBucket, UserIdentity
from src.models.measurement import School
from src.models.org import AppUser, Membership
from src.rbac import oidc, ratelimit
from src.rbac import sessions as auth_sessions
from src.rbac.auth import parse_token

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
GOOGLE = "https://accounts.google.com"
MS = "https://login.microsoftonline.com"
SCHOOL_TENANT = "11111111-1111-1111-1111-111111111111"
ROGUE_TENANT = "66666666-6666-6666-6666-666666666666"
TEACHER, SUPER = "rana@alnoor.example", "ops@atlas.example"
CLIENT_IDS = {"google": "g-client", "microsoft": "ms-client"}


@pytest.fixture()
def world(monkeypatch):
    """Base neuve (fichier SQLite, une session par requête comme en production), deux comptes,
    Google et Microsoft « tous locataires » activés, sans réseau."""
    for k, cid in CLIENT_IDS.items():
        monkeypatch.setenv(f"OIDC_{k.upper()}_CLIENT_ID", cid)
        monkeypatch.setenv(f"OIDC_{k.upper()}_CLIENT_SECRET", "secret")
    monkeypatch.setenv("OIDC_MICROSOFT_TENANT", "common")
    monkeypatch.setenv("WEB_BASE_URL", "http://localhost:3000")
    monkeypatch.setenv("OIDC_DEV_LOGIN", "1")
    monkeypatch.setenv("ATLAS_ENV", "dev")
    monkeypatch.delenv("RATE_LIMIT_DISABLED", raising=False)

    def discovery(p):
        base = GOOGLE if p.key == "google" else f"{MS}/common/v2.0"
        issuer = GOOGLE if p.key == "google" else f"{MS}/{{tenantid}}/v2.0"
        return {"issuer": issuer, "authorization_endpoint": f"{base}/authorize", "token_endpoint": f"{base}/token",
                "jwks_uri": f"{base}/keys"}
    monkeypatch.setattr(oidc, "discovery", discovery)
    monkeypatch.setattr(oidc, "_signing_key", lambda provider, id_token: _KEY.public_key())

    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp.close()
    engine = make_engine(f"sqlite:///{tmp.name}")
    Base.metadata.create_all(engine)
    ids = {}
    with Session(bind=engine) as s:
        school = School(name="Al Noor")
        s.add(school)
        s.flush()
        for key, email, role, scope in ((TEACHER, TEACHER, Role.TEACHER, {"school_id": school.id}),
                                        (SUPER, SUPER, Role.SUPER_ADMIN, {})):
            u = AppUser(email=email)
            s.add(u)
            s.flush()
            s.add(Membership(user_id=u.id, role=role, **scope))
            ids[key] = u.id
        s.commit()

    def get_db():
        sess = Session(bind=engine)
        try:
            yield sess
        finally:
            sess.close()
    appmod.app.dependency_overrides[appmod.get_db] = get_db
    client = TestClient(appmod.app)
    yield client, engine, ids
    appmod.app.dependency_overrides.clear()
    engine.dispose()
    os.unlink(tmp.name)


def _token(provider, nonce, claims):
    now = int(time.time())
    body = {"aud": CLIENT_IDS[provider], "iat": now, "exp": now + 300, "nonce": nonce, **claims}
    return jwt.encode(body, _KEY, algorithm="RS256")


def google(sub, email, **extra):
    return {"iss": GOOGLE, "sub": sub, "email": email, "email_verified": True, **extra}


def microsoft(oid, email, tid=SCHOOL_TENANT, **extra):
    return {"iss": f"{MS}/{tid}/v2.0", "tid": tid, "oid": oid, "sub": f"pairwise-{oid}", "email": email, **extra}


def sign_in(client, monkeypatch, provider, claims):
    """Flux complet : départ, retour du fournisseur avec un jeton signé portant ces claims."""
    client.cookies.clear()
    r = client.get(f"/oauth/{provider}/start", follow_redirects=False)
    assert r.status_code == 302, r.text
    state = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
    nonce = parse_token(state, purpose="oidc_state").split("|", 1)[1]
    monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": _token(provider, nonce, claims)})
    return client.get(f"/oauth/{provider}/callback?code=abc&state={state}", follow_redirects=False)


def opened(r):
    """(compte, identifiant de session, jeton de renouvellement, en-tête du cookie) d'une connexion réussie."""
    loc = r.headers["location"]
    assert loc.startswith("http://localhost:3000/oauth/callback#token="), loc
    frag = parse_qs(loc.split("#", 1)[1])
    sid = uuid.UUID(frag["sid"][0])
    cookie = r.headers["set-cookie"]
    name = auth_sessions.cookie_name(sid)
    assert cookie.startswith(f"{name}=")
    return uuid.UUID(parse_token(frag["token"][0])), sid, cookie.split(";")[0].split("=", 1)[1], cookie


def refused(r, reason):
    assert r.status_code == 302 and r.headers["location"].endswith(f"/login?sso_error={reason}"), r.headers["location"]
    assert "set-cookie" not in r.headers


def refresh(client, sid, token):
    client.cookies.clear()
    return client.post("/auth/refresh", json={"sid": str(sid)},
                       headers={"cookie": f"{auth_sessions.cookie_name(sid)}={token}"})


# ---------- identités ------------------------------------------------------------------

def test_first_google_sign_in_binds_the_identity_and_email_stops_mattering(world, monkeypatch):
    client, engine, ids = world
    user, _sid, _rt, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    assert user == ids[TEACHER]
    with Session(bind=engine) as s:
        (ident,) = s.execute(select(UserIdentity)).scalars().all()
        assert (ident.user_id, ident.provider, ident.issuer, ident.subject) == (ids[TEACHER], "google", GOOGLE, "g-rana")
    # même personne chez Google, adresse changée : c'est l'identité qui ouvre le compte
    user2, *_ = opened(sign_in(client, monkeypatch, "google", google("g-rana", "rana.new@alnoor.example")))
    assert user2 == ids[TEACHER]
    with Session(bind=engine) as s:
        assert len(s.execute(select(UserIdentity)).scalars().all()) == 1


@pytest.mark.parametrize("claims", [
    {"email": SUPER},                                         # e-mail seulement annoncé
    {"email": SUPER, "email_verified": True},                 # « vérifié » déclaré par le locataire : sans valeur
    {"email": "x@rogue.example", "preferred_username": SUPER},
    {"preferred_username": SUPER},
    {"email": SUPER, "xms_edov": False},
])
def test_an_announced_email_from_any_microsoft_tenant_never_opens_an_account(world, monkeypatch, claims):
    """L'attaque : un locataire Microsoft quelconque met l'adresse du super admin sur un de ses
    comptes. Avant K1, il entrait. Désormais : refus, aucune identité rattachée, aucune session."""
    client, engine, ids = world
    body = microsoft("attacker-oid", None, tid=ROGUE_TENANT)
    body.pop("email")
    refused(sign_in(client, monkeypatch, "microsoft", {**body, **claims}), "unverified")
    with Session(bind=engine) as s:
        assert s.execute(select(UserIdentity)).first() is None and s.execute(select(AuthSession)).first() is None
        log = s.execute(select(AuditLog).where(AuditLog.action == "auth.sso_refused")).scalar_one()
        assert log.details["reason"] == "unverified" and ROGUE_TENANT in log.details["issuer"]


def test_refusal_does_not_reveal_whether_the_account_exists(world, monkeypatch):
    client, _engine, _ids = world
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("o1", SUPER, tid=ROGUE_TENANT)), "unverified")
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("o2", "nobody@nowhere.example", tid=ROGUE_TENANT)),
            "unverified")


def test_microsoft_binds_on_tenant_and_object_id_when_the_email_domain_is_verified(world, monkeypatch):
    client, engine, ids = world
    user, *_ = opened(sign_in(client, monkeypatch, "microsoft", microsoft("oid-rana", TEACHER, xms_edov=True)))
    assert user == ids[TEACHER]
    with Session(bind=engine) as s:
        ident = s.execute(select(UserIdentity)).scalar_one()
        assert (ident.issuer, ident.subject) == (f"{MS}/{SCHOOL_TENANT}/v2.0", "oid-rana")
    # connexions suivantes : plus besoin du claim, l'identité suffit
    user2, *_ = opened(sign_in(client, monkeypatch, "microsoft", microsoft("oid-rana", "autre@x.example")))
    assert user2 == ids[TEACHER]
    # le même identifiant d'objet dans un AUTRE locataire est une autre personne
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("oid-rana", TEACHER, tid=ROGUE_TENANT)), "unverified")


@pytest.mark.parametrize("claims", [
    {"iss": f"{MS}/{SCHOOL_TENANT}/v2.0", "tid": ROGUE_TENANT},          # émetteur d'un locataire, tid d'un autre
    {"iss": f"{MS}/common/v2.0", "tid": SCHOOL_TENANT},
    {"iss": f"{MS}/{SCHOOL_TENANT}/v2.0", "tid": "not-a-tenant"},
    {"iss": f"{MS}/{SCHOOL_TENANT}/v2.0"},                                # sans tid
    {"iss": f"https://evil.example/{SCHOOL_TENANT}/v2.0", "tid": SCHOOL_TENANT},
])
def test_multi_tenant_issuer_must_be_the_token_s_own_tenant(world, monkeypatch, claims):
    client, _engine, _ids = world
    body = {**microsoft("oid-rana", TEACHER, xms_edov=True), **claims}
    if "tid" not in claims:
        body.pop("tid")
    refused(sign_in(client, monkeypatch, "microsoft", body), "token")


@pytest.mark.parametrize("claims", [{"email_verified": False}, {"email_verified": "true"}, {"email_verified": None}])
def test_google_email_must_be_verified_to_bind(world, monkeypatch, claims):
    client, _engine, _ids = world
    refused(sign_in(client, monkeypatch, "google", {**google("g-rana", TEACHER), **claims}), "unverified")


def test_an_account_bound_to_one_person_does_not_open_to_another_with_the_same_email(world, monkeypatch):
    """Adresse réattribuée à un nouvel arrivant : il n'hérite pas du compte de son prédécesseur."""
    client, engine, ids = world
    opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    refused(sign_in(client, monkeypatch, "google", google("g-newcomer", TEACHER)), "conflict")
    # le super admin remet la connexion à zéro (console) ; la nouvelle identité se rattache alors
    sup = client.post("/dev/login", json={"email": SUPER}).json()["token"]
    teacher = client.post("/dev/login", json={"email": TEACHER}).json()["token"]
    url = f"/console/people/{ids[TEACHER]}/reset-sign-in"
    assert client.post(url, headers={"authorization": f"Bearer {teacher}"}).status_code == 403
    out = client.post(url, headers={"authorization": f"Bearer {sup}"})
    assert out.status_code == 200 and out.json()["identities"] == [] and out.json()["active_sessions"] == 0
    user, *_ = opened(sign_in(client, monkeypatch, "google", google("g-newcomer", TEACHER)))
    assert user == ids[TEACHER]
    person = client.get(f"/console/people/{ids[TEACHER]}", headers={"authorization": f"Bearer {sup}"}).json()
    assert [i["provider"] for i in person["identities"]] == ["google"] and person["active_sessions"] == 1


def test_unknown_email_and_deactivated_account_are_refused(world, monkeypatch):
    client, engine, ids = world
    # Inscription fermée : un inconnu est refusé (ouverte, il est invité à s'inscrire : voir K2).
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "0")
    refused(sign_in(client, monkeypatch, "google", google("g-x", "nobody@nowhere.example")), "unknown")
    opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    with Session(bind=engine) as s:
        s.get(AppUser, ids[TEACHER]).is_active = False
        s.commit()
    refused(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)), "unknown")
    refused(sign_in(client, monkeypatch, "google", {"iss": GOOGLE, "email": TEACHER, "email_verified": True}), "identity")


# ---------- sessions -------------------------------------------------------------------

def test_sign_in_sets_an_http_only_cookie_and_never_returns_the_refresh_token(world, monkeypatch):
    client, engine, ids = world
    r = sign_in(client, monkeypatch, "google", google("g-rana", TEACHER))
    _user, sid, rt, cookie = opened(r)
    low = cookie.lower()
    assert "httponly" in low and "samesite=lax" in low and "path=/api/auth" in low and "max-age=" in low
    assert rt not in r.headers["location"]
    with Session(bind=engine) as s:
        sess = s.get(AuthSession, sid)
        assert sess.method == "oidc:google" and sess.token_hash != rt and len(sess.token_hash) == 64
    # même contrat pour une connexion qui répond en JSON
    d = client.post("/dev/login", json={"email": TEACHER})
    assert set(d.json()) == {"token", "sid", "user_id"} and auth_sessions.cookie_name(d.json()["sid"]) in d.headers["set-cookie"]


def test_refresh_rotates_and_a_replayed_token_revokes_the_session(world, monkeypatch):
    client, engine, ids = world
    _u, sid, rt1, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    r = refresh(client, sid, rt1)
    assert r.status_code == 200, r.text
    assert uuid.UUID(parse_token(r.json()["token"])) == ids[TEACHER] and set(r.json()) == {"token", "sid"}
    rt2 = r.headers["set-cookie"].split(";")[0].split("=", 1)[1]
    assert rt2 != rt1
    # le nouveau jeton sert ; l'ancien, rejoué, révoque la session (copie volée)
    assert refresh(client, sid, rt2).status_code == 200
    again = refresh(client, sid, rt1)                                # rt1 a deux tours de retard : simple inconnu
    assert again.status_code == 401 and again.json()["detail"] == "invalid"
    with Session(bind=engine) as s:
        assert s.get(AuthSession, sid).revoked_at is None
    # rt2 vient d'être remplacé. Dans les secondes qui suivent : un autre onglet, on répond
    # « réessayez » sans rien donner. Plus tard : un rejeu, la session est révoquée.
    near = refresh(client, sid, rt2)
    assert near.status_code == 409 and near.json() == {"detail": "retry"} and "set-cookie" not in near.headers
    with Session(bind=engine) as s:
        sess = s.get(AuthSession, sid)
        assert sess.revoked_at is None
        sess.last_used_at = utcnow() - timedelta(seconds=auth_sessions.ROTATION_GRACE_S + 1)
        s.commit()
    replay = refresh(client, sid, rt2)
    assert replay.status_code == 401 and replay.json()["detail"] == "reuse"
    with Session(bind=engine) as s:
        assert s.get(AuthSession, sid).revoked_reason == "reuse"
    assert refresh(client, sid, "anything").json()["detail"] == "revoked"


def test_refresh_refuses_unknown_expired_idle_and_deactivated(world, monkeypatch):
    client, engine, ids = world
    assert refresh(client, uuid.uuid4(), "x").status_code == 401
    _u, sid, rt, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    assert refresh(client, sid, "wrong").json()["detail"] == "invalid"
    assert client.post("/auth/refresh", json={"sid": str(sid)}).json()["detail"] == "invalid"     # sans cookie
    with Session(bind=engine) as s:                                   # inactif depuis plus longtemps que toléré
        sess = s.get(AuthSession, sid)
        sess.last_used_at = utcnow() - timedelta(seconds=sess.idle_seconds + 5)
        s.commit()
    assert refresh(client, sid, rt).json()["detail"] == "expired"
    _u, sid2, rt2, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    with Session(bind=engine) as s:
        s.get(AuthSession, sid2).expires_at = utcnow() - timedelta(seconds=1)
        s.commit()
    assert refresh(client, sid2, rt2).json()["detail"] == "expired"
    _u, sid3, rt3, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    with Session(bind=engine) as s:
        s.get(AppUser, ids[TEACHER]).is_active = False
        s.commit()
    assert refresh(client, sid3, rt3).json()["detail"] == "account"


def test_logout_revokes_one_session_and_logout_all_revokes_every_one(world, monkeypatch):
    client, engine, ids = world
    _u, sid_a, rt_a, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    _u, sid_b, rt_b, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    # sans le cookie de la session, la déconnexion ne ferme rien (pas de fermeture à distance par un tiers)
    client.cookies.clear()
    assert client.post("/auth/logout", json={"sid": str(sid_a)}).status_code == 200
    assert refresh(client, sid_a, rt_a).status_code == 200
    with Session(bind=engine) as s:
        assert s.get(AuthSession, sid_a).revoked_at is None
    out = client.post("/auth/logout", json={"sid": str(sid_b)},
                      headers={"cookie": f"{auth_sessions.cookie_name(sid_b)}={rt_b}"})
    assert out.status_code == 200 and "max-age=0" in out.headers["set-cookie"].lower()
    assert refresh(client, sid_b, rt_b).json()["detail"] == "revoked"
    token = client.post("/dev/login", json={"email": TEACHER}).json()["token"]
    assert client.post("/auth/logout-all").status_code == 401
    n = client.post("/auth/logout-all", headers={"authorization": f"Bearer {token}"}).json()["sessions"]
    assert n == 2                                                      # la session A et celle du /dev/login
    with Session(bind=engine) as s:
        assert auth_sessions.active_count(s, ids[TEACHER]) == 0


def test_locking_an_account_closes_its_sessions(world, monkeypatch):
    client, engine, ids = world
    _u, sid, rt, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    sup = client.post("/dev/login", json={"email": SUPER}).json()["token"]
    assert client.post(f"/console/people/{ids[TEACHER]}/lock", json={"locked": True},
                       headers={"authorization": f"Bearer {sup}"}).status_code == 200
    assert refresh(client, sid, rt).json()["detail"] == "revoked"


# ---------- limites de débit ------------------------------------------------------------

def test_magic_link_requests_are_limited_per_email_without_revealing_anything(world):
    client, engine, _ids = world
    for route in ("/parent/request-link", "/admin/request-link", "/linguist/request-link"):
        email = f"someone-{route.strip('/').split('/')[0]}@nowhere.example"
        for _ in range(5):
            assert client.post(route, json={"email": email}).json() == {"ok": True}
        r = client.post(route, json={"email": email.upper()})            # même adresse, autre casse
        assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
        assert client.post(route, json={"email": "other@nowhere.example"}).status_code in (200, 429)
    with Session(bind=engine) as s:
        keys = [k for (k,) in s.execute(select(RateBucket.key)).all()]
        assert keys and not any("@" in k for k in keys)                  # jamais un e-mail en clair


def test_refresh_is_limited_per_session_and_the_limiter_can_be_switched_off(world, monkeypatch):
    client, _engine, _ids = world
    sid = uuid.uuid4()
    codes = [refresh(client, sid, "x").status_code for _ in range(31)]
    assert codes[:30] == [401] * 30 and codes[30] == 429
    assert refresh(client, uuid.uuid4(), "x").status_code == 401          # une autre session n'est pas touchée
    monkeypatch.setenv("RATE_LIMIT_DISABLED", "1")
    assert refresh(client, sid, "x").status_code == 401


def test_rate_window_reopens(world):
    _client, engine, _ids = world
    rule = ratelimit.Rule("t", "k", 2, 60)
    with Session(bind=engine) as s:
        assert [ratelimit.hit(s, rule) for _ in range(2)] == [None, None]
        assert ratelimit.hit(s, rule) > 0
        s.get(RateBucket, "t:k").reset_at = utcnow() - timedelta(seconds=1)
        assert ratelimit.hit(s, rule) is None


# ---------- règles de confiance ---------------------------------------------------------

def test_trusted_email_rules_by_provider():
    def p(key):
        return oidc.Provider(key, "https://issuer.example", "cid", "secret")
    assert oidc.trusted_email(p("google"), {"email": "A@B.io", "email_verified": True}) == "a@b.io"
    assert oidc.trusted_email(p("google"), {"email": "a@b.io"}) is None
    assert oidc.trusted_email(p("microsoft"), {"email": "a@b.io", "xms_edov": True}) == "a@b.io"
    assert oidc.trusted_email(p("microsoft"), {"email": "a@b.io", "xms_edov": "true"}) == "a@b.io"
    assert oidc.trusted_email(p("microsoft"), {"email": "a@b.io", "email_verified": True}) is None
    assert oidc.trusted_email(p("microsoft"), {"preferred_username": "a@b.io", "xms_edov": True}) is None
    assert oidc.trusted_email(p("uaepass"), {"email": "a@b.io"}) == "a@b.io"
    assert oidc.trusted_email(p("generic"), {"email": "a@b.io"}) == "a@b.io"
    assert oidc.trusted_email(p("generic"), {"email": "a@b.io", "email_verified": False}) is None
    assert oidc.trusted_email(p("other"), {"email": "a@b.io", "email_verified": True}) is None
    assert oidc.identity_of(p("microsoft"), {"iss": "https://x/", "oid": "o", "sub": "s"}) == ("https://x", "o")
    assert oidc.identity_of(p("google"), {"sub": "s"}) == ("https://issuer.example", "s")
    assert oidc.identity_of(p("google"), {})[1] is None


def test_two_simultaneous_refreshes_cannot_both_win(world, monkeypatch):
    """Course entre deux renouvellements du même jeton : un seul passe, l'autre reçoit « réessayez »
    et la session reste ouverte (aucune révocation, aucun second jeton émis)."""
    client, engine, ids = world
    _u, sid, rt, _c = opened(sign_in(client, monkeypatch, "google", google("g-rana", TEACHER)))
    real = auth_sessions.secrets.token_urlsafe
    state = {"raced": False}

    def racing(n):
        # Pendant que ce renouvellement prépare son jeton, un autre le devance en base.
        if not state["raced"]:
            state["raced"] = True
            with Session(bind=engine) as other:
                sess = other.get(AuthSession, sid)
                sess.prev_hash, sess.token_hash = sess.token_hash, "f" * 64
                other.commit()
        return real(n)
    monkeypatch.setattr(auth_sessions.secrets, "token_urlsafe", racing)
    lost = refresh(client, sid, rt)
    assert lost.status_code == 409 and lost.json() == {"detail": "retry"} and "set-cookie" not in lost.headers
    with Session(bind=engine) as s:
        sess = s.get(AuthSession, sid)
        assert sess.revoked_at is None and sess.token_hash == "f" * 64
