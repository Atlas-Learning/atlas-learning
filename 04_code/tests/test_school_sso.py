"""Phase M, M2 : SSO des écoles par le courtier Keycloak (`docs/refonte/25-sso-ecoles.md`).

Le courtier ne fait foi que si l'e-mail est garanti, que le jeton nomme l'organisation, que le
domaine est PROUVÉ chez Atlas pour cette organisation, et que le compte appartient à celle-ci.
"""
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select

from src.models.audit import AuditLog
from src.models.org import AppUser, Organization
from src.models.sso import OrganizationSSO
from src.onboarding import domains as dom
from src.rbac import oidc
from tests.phase_d_fixtures import auth, build, teardown

ISSUER = "http://kc.test/realms/schools"
# la vraie fonction, gardée à l'import : tests/test_oidc.py la remplace pour toute la session
_REAL_SIGNING_KEY = oidc._signing_key


@pytest.fixture()
def broker(monkeypatch):
    monkeypatch.setenv("OIDC_SCHOOLS_CLIENT_ID", "atlas-schools")
    monkeypatch.setenv("OIDC_SCHOOLS_CLIENT_SECRET", "s3cret")
    monkeypatch.setenv("OIDC_SCHOOLS_ISSUER", ISSUER)
    oidc._disco_cache[ISSUER] = {"issuer": ISSUER, "authorization_endpoint": f"{ISSUER}/protocol/openid-connect/auth",
                                 "token_endpoint": f"{ISSUER}/protocol/openid-connect/token",
                                 "jwks_uri": f"{ISSUER}/protocol/openid-connect/certs"}
    yield
    oidc._disco_cache.pop(ISSUER, None)


def _login(client, monkeypatch, claims, *, hint=None):
    r = client.get("/oauth/schools/start" + (f"?login_hint={hint}" if hint else ""), follow_redirects=False)
    assert r.status_code == 302
    q = parse_qs(urlparse(r.headers["location"]).query)
    assert "organization" in q["scope"][0].split()
    nonce = q["nonce"][0]
    monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": "x"})
    monkeypatch.setattr(oidc, "resolve_identity", lambda p, tokens, nonce=None: {"iss": ISSUER, "nonce": nonce, **claims})
    return client.get(f"/oauth/schools/callback?code=c&state={q['state'][0]}", follow_redirects=False), q


def _prove(s, org_id, domain):
    dom.add(s, s.get(Organization, org_id), domain, trusted="super_admin")
    s.commit()


def test_provider_is_listed_and_start_carries_login_hint(broker, monkeypatch):
    client, ids, s = build()
    try:
        assert "schools" in oidc.enabled_providers()
        r = client.get("/oauth/schools/start?login_hint=t@school-a.ae", follow_redirects=False)
        q = parse_qs(urlparse(r.headers["location"]).query)
        assert q["login_hint"] == ["t@school-a.ae"] and "organization" in q["scope"][0]
        # le login_hint n'est jamais relayé à un autre fournisseur
        assert "login_hint" not in oidc.authorize_url(oidc.get_provider("schools"), "http://x/cb", "st")
    finally:
        teardown()


def test_member_of_the_organization_signs_in(broker, monkeypatch):
    client, ids, s = build()
    try:
        u = s.get(AppUser, ids["t4a"])
        _prove(s, ids["org_a"], u.email.split("@")[1])
        r, _ = _login(client, monkeypatch, {"sub": "kc-1", "email": u.email, "email_verified": True,
                                            "organization": [str(ids["org_a"])]})
        assert r.status_code == 302 and "sso_error" not in r.headers["location"], r.headers["location"]
        ok = [a for a in s.execute(select(AuditLog).where(AuditLog.action == "auth.sso_login")).scalars()]
        assert ok and ok[-1].details["provider"] == "schools"
    finally:
        teardown()


@pytest.mark.parametrize("claims_extra,reason", [
    ({"email_verified": False}, "school_unverified"),
    ({"organization": []}, "school_no_org"),
])
def test_unverified_email_or_missing_organization_is_refused(broker, monkeypatch, claims_extra, reason):
    client, ids, s = build()
    try:
        u = s.get(AppUser, ids["t4a"])
        _prove(s, ids["org_a"], u.email.split("@")[1])
        claims = {"sub": "kc-1", "email": u.email, "email_verified": True, "organization": [str(ids["org_a"])]}
        claims.update(claims_extra)
        r, _ = _login(client, monkeypatch, claims)
        assert r.headers["location"].endswith(f"sso_error={reason}")
    finally:
        teardown()


def test_domain_not_proven_or_owned_by_another_org_is_refused(broker, monkeypatch):
    client, ids, s = build()
    try:
        u = s.get(AppUser, ids["t4a"])
        claims = {"sub": "kc-1", "email": u.email, "email_verified": True, "organization": [str(ids["org_a"])]}
        # domaine non prouvé chez Atlas
        r, _ = _login(client, monkeypatch, claims)
        assert r.headers["location"].endswith("sso_error=school_domain")
        # domaine prouvé, mais par l'organisation B : le jeton ne peut pas le faire passer pour A
        _prove(s, ids["org_b"], u.email.split("@")[1])
        r, _ = _login(client, monkeypatch, claims)
        assert r.headers["location"].endswith("sso_error=school_org")
    finally:
        teardown()


def test_account_of_another_organization_is_never_opened(broker, monkeypatch):
    client, ids, s = build()
    try:
        # B prouve le domaine de l'enseignant de A et l'annonce : le compte (membre de A) reste fermé
        u = s.get(AppUser, ids["t4a"])
        _prove(s, ids["org_b"], u.email.split("@")[1])
        r, _ = _login(client, monkeypatch, {"sub": "kc-9", "email": u.email, "email_verified": True,
                                            "organization": {str(ids["org_b"]): {"name": "B"}}})
        assert r.headers["location"].endswith("sso_error=school_member")
        refused = [a.details for a in s.execute(select(AuditLog).where(AuditLog.action == "auth.sso_refused")).scalars()]
        assert refused[-1]["reason"] == "school_member"
        # et l'identité Keycloak n'a pas été rattachée au compte
        from src.models.identity import UserIdentity
        assert s.execute(select(UserIdentity).where(UserIdentity.user_id == u.id)).first() is None
    finally:
        teardown()


def test_signing_keys_are_reloaded_once_after_rotation(monkeypatch):
    """Rotation des clés chez l'IdP : la nouvelle `kid` est inconnue du cache → rechargement unique."""
    import jwt
    calls = []

    class FakeClient:
        def __init__(self, uri):
            self.n = len(calls)
            calls.append(uri)

        def get_signing_key_from_jwt(self, token):
            if self.n == 0:
                raise jwt.PyJWKClientError("Unable to find a signing key that matches")
            return type("K", (), {"key": "new-key"})()

    monkeypatch.setattr(jwt, "PyJWKClient", FakeClient)
    monkeypatch.setattr(oidc, "_jwks_uri", lambda p: "http://kc.test/certs")
    oidc._jwk_clients.pop("http://kc.test/certs", None)
    p = oidc.Provider("schools", ISSUER, "c", "s")
    assert _REAL_SIGNING_KEY(p, "tok") == "new-key" and len(calls) == 2
    assert _REAL_SIGNING_KEY(p, "tok") == "new-key" and len(calls) == 2      # le nouveau jeu est gardé
    oidc._jwk_clients.pop("http://kc.test/certs", None)


def test_schools_realm_template_is_complete():
    """Le royaume « schools » versionné : organisations actives, portée `organization` pour Atlas,
    portée `kc-admin-api` pour le compte de service (Keycloak 26.8), aucun secret en clair."""
    import json
    from pathlib import Path
    tpl = (Path(__file__).resolve().parents[1] / "deploy/prod/keycloak/schools-realm.template.json").read_text()
    for ph in ("${ATLAS_SCHOOLS_CLIENT_SECRET}", "${ATLAS_KC_ADMIN_SECRET}", "${APP_URL}"):
        assert ph in tpl
    d = json.loads(tpl)
    assert d["realm"] == "schools" and d["organizationsEnabled"] is True and d["registrationAllowed"] is False
    c = {x["clientId"]: x for x in d["clients"]}
    assert "organization" in c["atlas-schools"]["defaultClientScopes"]
    assert c["atlas-schools"]["redirectUris"] == ["${APP_URL}/api/oauth/schools/callback"]
    assert "kc-admin-api" in c["atlas-admin"]["defaultClientScopes"] and c["atlas-admin"]["fullScopeAllowed"] is False
    roles = d["clientScopeMappings"]["realm-management"][0]["roles"]
    assert "manage-identity-providers" in roles and "realm-admin" not in roles
    # étape 2 de la mise en production : PKCE exigé du client d'Atlas, page de connexion aux couleurs d'Atlas
    assert c["atlas-schools"]["attributes"]["pkce.code.challenge.method"] == "S256"
    assert d["loginTheme"] == "atlas" and d["supportedLocales"] == ["en", "ar"]
    theme = Path(__file__).resolve().parents[1] / "deploy/prod/keycloak/themes/atlas/login"
    for f in ("theme.properties", "resources/css/atlas.css", "messages/messages_en.properties",
              "messages/messages_ar.properties", "resources/img/atlas-mark.svg"):
        assert (theme / f).exists(), f


def test_school_sso_lookup_only_answers_yes_or_no(broker):
    client, ids, s = build()
    try:
        _prove(s, ids["org_a"], "lookup-a.ae")
        # M3 : un domaine prouvé ne suffit pas, il faut une connexion de l'école essayée puis activée
        assert client.get("/auth/school-sso?email=t@lookup-a.ae").json() == {"sso": False}
        s.add(OrganizationSSO(organization_id=ids["org_a"], protocol="saml", idp_alias="school-lookup-a",
                              domain="lookup-a.ae", status="active"))
        s.commit()
        assert client.get("/auth/school-sso?email=t@lookup-a.ae").json() == {"sso": True}
        assert client.get("/auth/school-sso?email=t@gmail.com").json() == {"sso": False}
        assert client.get("/auth/school-sso?email=t@unknown-school.ae").json() == {"sso": False}
    finally:
        teardown()


def test_school_sso_lookup_is_false_without_the_broker():
    client, ids, s = build()
    try:
        _prove(s, ids["org_a"], "lookup-b.ae")
        assert client.get("/auth/school-sso?email=t@lookup-b.ae").json() == {"sso": False}
    finally:
        teardown()
