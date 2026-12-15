"""Phase M, M8 : Clever et ClassLink comme fournisseurs prédéfinis (`docs/refonte/25-sso-ecoles.md`).

Clever : OIDC (id_token signé, claims `district`, `user_type`). ClassLink : OAuth2 + « my/info »
(TenantId, UserId, SourcedId, Email, Role). Aucun des deux ne garantit l'e-mail : seul le
rattachement du district (ou du tenant) par l'école propriétaire du domaine le garantit. ClassLink
rapproche aussi par le SourcedId OneRoster du compte synchronisé.
"""
import time
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.base import Role
from src.models.measurement import School
from src.models.org import AppUser, Membership
from src.models.sign_in_policy import OrganizationSignInPolicy
from src.onboarding import sign_in_policy as policy
from src.rbac import oidc
from src.rbac.auth import parse_token
from tests.phase_d_fixtures import auth, build, teardown
from tests.test_identity_sessions import _KEY, TEACHER, opened, refused, world  # noqa: F401
from tests.test_sign_in_policy import DOMAIN, _school_org

CLEVER = "https://clever.com"


@pytest.fixture()
def edu(world, monkeypatch):
    for k in ("clever", "classlink"):
        monkeypatch.setenv(f"OIDC_{k.upper()}_CLIENT_ID", f"{k}-client")
        monkeypatch.setenv(f"OIDC_{k.upper()}_CLIENT_SECRET", "secret")
    base = oidc.discovery

    def discovery(p):
        if p.key == "clever":
            return {"issuer": CLEVER, "authorization_endpoint": f"{CLEVER}/oauth/authorize",
                    "token_endpoint": f"{CLEVER}/oauth/tokens", "jwks_uri": f"{CLEVER}/oauth/certs"}
        if p.key == "classlink":
            return p.static_discovery
        return base(p)
    monkeypatch.setattr(oidc, "discovery", discovery)
    return world


def _start(client, provider):
    client.cookies.clear()
    r = client.get(f"/oauth/{provider}/start", follow_redirects=False)
    assert r.status_code == 302, r.text
    state = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
    return state, parse_token(state, purpose="oidc_state").split("|")[1], r


def clever(client, monkeypatch, sub, **claims):
    state, nonce, _ = _start(client, "clever")
    now = int(time.time())
    body = {"iss": CLEVER, "aud": "clever-client", "iat": now, "exp": now + 300, "nonce": nonce, "sub": sub, **claims}
    tok = jwt.encode(body, _KEY, algorithm="RS256")
    monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": tok, "access_token": "a"})
    return client.get(f"/oauth/clever/callback?code=c&state={state}", follow_redirects=False)


def classlink(client, monkeypatch, info):
    state, _nonce, _ = _start(client, "classlink")
    monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"access_token": "a"})
    monkeypatch.setattr(oidc, "fetch_userinfo", lambda p, access: dict(info))
    return client.get(f"/oauth/classlink/callback?code=c&state={state}", follow_redirects=False)


def test_providers_are_listed_with_their_endpoints(edu):
    client, engine, ids = edu
    assert {"clever", "classlink"} <= set(oidc.enabled_providers())
    assert client.get("/auth/providers").json()["providers"].count("clever") == 1
    p = oidc.get_provider("classlink")
    assert p.identity_source == "userinfo" and p.static_discovery["userinfo_endpoint"].endswith("/v2/my/info")


def test_clever_needs_the_school_district(edu, monkeypatch):
    client, engine, ids = edu
    # sans district rattaché : Clever ne garantit pas l'e-mail
    refused(clever(client, monkeypatch, "c-1", email=TEACHER, district="d-1"), "unverified")
    _school_org(engine, clever_district_ids=["d-1"])
    refused(clever(client, monkeypatch, "c-1", email=TEACHER, district="d-9"), "school_directory")
    user, *_ = opened(clever(client, monkeypatch, "c-1", email=TEACHER, district="d-1",
                             name={"first": "Rana", "last": "N"}))
    assert user == ids[TEACHER]


def test_clever_jit_only_for_staff(edu, monkeypatch):
    client, engine, ids = edu
    org_id, school_id = _school_org(engine, clever_district_ids=["d-1"], jit_enabled=True,
                                    jit_domains=[DOMAIN], jit_school_id=None)
    with Session(bind=engine) as s:
        s.get(OrganizationSignInPolicy, org_id).jit_school_id = school_id
        s.commit()
    refused(clever(client, monkeypatch, "c-st", email=f"pupil@{DOMAIN}", district="d-1", user_type="student"), "unknown")
    uid, *_ = opened(clever(client, monkeypatch, "c-te", email=f"new@{DOMAIN}", district="d-1", user_type="teacher"))
    with Session(bind=engine) as s:
        assert s.get(AppUser, uid).created_via == "jit:clever"


def test_classlink_tenant_and_oneroster_match(edu, monkeypatch):
    client, engine, ids = edu
    info = {"TenantId": 123, "UserId": 42, "Email": TEACHER.upper(), "FirstName": "Rana", "Role": "Teacher"}
    refused(classlink(client, monkeypatch, info), "unverified")
    org_id, school_id = _school_org(engine, classlink_tenant_ids=["123"])
    refused(classlink(client, monkeypatch, {**info, "TenantId": 999}), "school_directory")
    user, *_ = opened(classlink(client, monkeypatch, info))
    assert user == ids[TEACHER]
    # élève sans e-mail : rapproché par son SourcedId OneRoster (compte créé par la synchronisation)
    with Session(bind=engine) as s:
        st = AppUser(email="s-1@roster.invalid", external_ref="S-1")
        s.add(st)
        s.flush()
        s.add(Membership(user_id=st.id, role=Role.STUDENT, school_id=school_id))
        s.commit()
        st_id = st.id
    pupil = {"TenantId": 123, "UserId": 7, "SourcedId": "S-1", "Role": "Student"}
    user, *_ = opened(classlink(client, monkeypatch, pupil))
    assert user == st_id
    # même SourcedId depuis un autre tenant : rien
    refused(classlink(client, monkeypatch, {**pupil, "TenantId": 999, "UserId": 8}), "unverified")


def test_normalize_and_staff_signal():
    c = oidc.normalize_classlink({"TenantId": 5, "UserId": 9, "Email": "a@b.c", "FirstName": "A", "SourcedId": "x",
                                  "Role": "Teacher"})
    assert c["sub"] == "5:9" and c["email"] == "a@b.c" and c["given_name"] == "A" and c["tenant_id"] == "5"
    p = OrganizationSignInPolicy()
    assert policy.staff_signal("classlink", c, p, "a@b.c")
    assert not policy.staff_signal("classlink", {**c, "role": "Student"}, p, "a@b.c")
    assert policy.staff_signal("clever", {"user_type": "district_admin"}, p, "a@b.c")
    assert not policy.staff_signal("clever", {"user_type": "student"}, p, "a@b.c")
    assert oidc.extract_first_name({"name": {"first": "Huda", "last": "K"}}) == "Huda"


def test_it_settings_for_edu_providers():
    client, ids, s = build()
    try:
        h = auth(ids["it"])
        assert client.put("/admin/sign-in-policy", headers=h, json={"clever_district_ids": ["bad id!"]}).status_code == 400
        ok = client.put("/admin/sign-in-policy", headers=h,
                        json={"clever_district_ids": ["5f8a1b2c3d"], "classlink_tenant_ids": ["1234"], "portal_link": True}).json()
        assert ok["clever_district_ids"] == ["5f8a1b2c3d"] and ok["classlink_tenant_ids"] == ["1234"]
    finally:
        teardown()
