"""Phase M, M3 : l'admin IT branche le SSO de son école, l'essaie, puis l'active.

Keycloak est simulé ici (l'essai réel est `e2e/kc_broker.js`). On vérifie : seulement sur un domaine
prouvé ; pas d'activation sans essai réussi du compte qui l'a lancé ; isolation entre organisations ;
aucun secret dans la réponse ni dans la base ; l'orientation n'est posée qu'à l'activation.
"""
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select

from src.models.audit import AuditLog
from src.models.base import Role
from src.models.org import AppUser, Membership, Organization
from src.models.sso import OrganizationSSO
from src.onboarding import domains as dom
from src.onboarding import school_sso_setup as setup
from src.rbac import oidc
from tests.phase_d_fixtures import auth, build, teardown

ISSUER = "http://kc.test/realms/schools"


class FakeKC:
    def __init__(self):
        self.orgs, self.idps, self.routes, self.closed = {}, {}, {}, 0

    def ensure_org(self, alias, name, domains):
        self.orgs[alias] = {"id": "kc-" + alias, "alias": alias, "domains": [{"name": d} for d in domains]}
        return self.orgs[alias]

    def find_org(self, alias):
        return self.orgs.get(alias)

    def import_saml_metadata(self, url):
        return {"singleSignOnServiceUrl": url + "/sso", "signingCertificate": "MII..."}

    def import_saml_xml(self, xml):
        return {"singleSignOnServiceUrl": "https://idp/sso"}

    def oidc_endpoints(self, url):
        return {"issuer": "https://idp", "authorizationUrl": "https://idp/auth", "tokenUrl": "https://idp/token",
                "jwksUrl": "https://idp/jwks", "userInfoUrl": "", "logoutUrl": ""}

    def ensure_idp(self, alias, provider_id, name, config):
        self.idps[alias] = {"providerId": provider_id, "config": dict(config)}

    def ensure_saml_attribute_mappers(self, alias):
        return 0

    def ensure_username_mapper(self, alias, protocol):
        self.usernames = getattr(self, "usernames", set()) | {(alias, protocol)}
        return True

    def ensure_staff_mappers(self, alias, protocol):
        self.staff = getattr(self, "staff", set()) | {(alias, protocol)}
        return 1

    # M9 : fédération LDAP
    def test_ldap(self, url, bind_dn, pw, start_tls=False):
        if pw != "good":
            from src.rbac.keycloak_admin import KeycloakError
            raise KeycloakError("POST /testLDAPConnection → 400 invalid credentials")
        self.ldap_tested = (url, bind_dn)

    def ensure_ldap(self, name, org_alias, cfg):
        self.ldaps = getattr(self, "ldaps", {})
        self.ldaps[name] = {"org": org_alias, "cfg": cfg, "enabled": True}
        return "cid-" + name

    def sync_ldap(self, cid):
        return {"added": 3, "updated": 0}

    def set_component_enabled(self, name, enabled):
        self.ldaps[name]["enabled"] = enabled

    def remove_component(self, name):
        self.ldaps.pop(name, None)

    def ensure_locked_attributes(self):
        self.locked = True
        return 0

    def link_idp(self, org, alias, domain):
        if domain:
            self.routes[domain] = alias

    def unroute_domain(self, alias, domain, idp_alias):
        if self.routes.get(domain) == idp_alias:
            del self.routes[domain]

    def remove_idp(self, alias):
        self.idps.pop(alias, None)

    def close(self):
        self.closed += 1


@pytest.fixture()
def kc(monkeypatch):
    fake = FakeKC()
    monkeypatch.setattr(setup, "_admin", lambda: fake)
    monkeypatch.setenv("KC_PUBLIC_URL", "http://kc.test")
    monkeypatch.setenv("OIDC_SCHOOLS_CLIENT_ID", "atlas-schools")
    monkeypatch.setenv("OIDC_SCHOOLS_CLIENT_SECRET", "x")
    monkeypatch.setenv("OIDC_SCHOOLS_ISSUER", ISSUER)
    oidc._disco_cache[ISSUER] = {"issuer": ISSUER, "authorization_endpoint": f"{ISSUER}/auth",
                                 "token_endpoint": f"{ISSUER}/token", "jwks_uri": f"{ISSUER}/certs"}
    yield fake
    oidc._disco_cache.pop(ISSUER, None)


def _it_with_domain(s, ids, domain):
    it = s.get(AppUser, ids["it"])
    it.email = f"it-admin@{domain}"
    dom.add(s, s.get(Organization, ids["org_a"]), domain, trusted="super_admin")
    s.commit()
    return it


def test_state_tells_the_it_what_to_enter(kc):
    client, ids, s = build()
    try:
        _it_with_domain(s, ids, "sso-a.ae")
        st = client.get("/admin/school-sso", headers=auth(ids["it"])).json()
        assert st["available"] is True and st["domains"] == ["sso-a.ae"]
        alias = f"school-{str(ids['org_a'])[:8]}-saml"
        assert st["sp"]["saml"]["acs_url"] == f"http://kc.test/realms/schools/broker/{alias}/endpoint"
        assert st["sp"]["saml"]["entity_id"] == "http://kc.test/realms/schools"
        assert st["sp"]["oidc"]["redirect_uri"].endswith(f"school-{str(ids['org_a'])[:8]}-oidc/endpoint")
    finally:
        teardown()


def test_saml_setup_test_then_activate(kc, monkeypatch):
    client, ids, s = build()
    try:
        it = _it_with_domain(s, ids, "sso-a.ae")
        h = auth(ids["it"])
        # domaine non prouvé : refusé
        assert client.post("/admin/school-sso", json={"protocol": "saml", "domain": "other.ae",
                                                      "source_url": "https://idp.other.ae/md"}, headers=h).status_code == 400
        c = client.post("/admin/school-sso", json={"protocol": "saml", "domain": "sso-a.ae",
                                                   "source_url": "https://idp.sso-a.ae/metadata"}, headers=h).json()
        assert c["status"] == "draft" and kc.routes == {}               # aucune orientation avant l'activation
        # pas d'activation sans essai
        assert client.post(f"/admin/school-sso/{c['id']}/activate", headers=h).status_code == 409
        # l'essai : adresse signée, le fournisseur de l'école forcé (kc_idp_hint), e-mail de l'IT prérempli
        t = client.post(f"/admin/school-sso/{c['id']}/test", headers=h).json()
        r = client.get(t["url"].replace("/api", "", 1), follow_redirects=False)
        q = parse_qs(urlparse(r.headers["location"]).query)
        assert q["kc_idp_hint"] == [f"school-{str(ids['org_a'])[:8]}-saml"] and q["login_hint"] == [it.email]
        # retour du courtier : l'IT entre, l'essai est validé
        monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": "x"})
        monkeypatch.setattr(oidc, "resolve_identity", lambda p, tok, nonce=None: {
            "iss": ISSUER, "sub": "kc-it", "email": it.email, "email_verified": True,
            "organization": [str(ids["org_a"])], "nonce": nonce})
        cb = client.get(f"/oauth/schools/callback?code=c&state={q['state'][0]}", follow_redirects=False)
        assert "sso_error" not in cb.headers["location"], cb.headers["location"]
        st = client.get("/admin/school-sso", headers=h).json()["connections"][0]
        assert st["status"] == "tested" and st["tested_at"]
        a = client.post(f"/admin/school-sso/{c['id']}/activate", headers=h).json()
        assert a["status"] == "active" and kc.routes == {"sso-a.ae": f"school-{str(ids['org_a'])[:8]}-saml"}
        # la page de connexion d'Atlas propose maintenant le SSO de l'école pour ce domaine
        assert client.get("/auth/school-sso?email=x@sso-a.ae").json() == {"sso": True}
        # désactiver retire l'orientation
        client.post(f"/admin/school-sso/{c['id']}/deactivate", headers=h)
        assert kc.routes == {} and client.get("/auth/school-sso?email=x@sso-a.ae").json() == {"sso": False}
        acts = {x.action for x in s.execute(select(AuditLog)).scalars()}
        assert {"sso.setup_save", "sso.setup_test", "sso.setup_activate", "sso.setup_deactivate"} <= acts
    finally:
        teardown()


def test_oidc_secret_is_never_stored_or_returned(kc):
    client, ids, s = build()
    try:
        _it_with_domain(s, ids, "sso-a.ae")
        body = {"protocol": "oidc", "domain": "sso-a.ae", "source_url": "https://idp.sso-a.ae/.well-known/openid-configuration",
                "client_id": "atlas", "client_secret": "TOP-SECRET-123"}
        r = client.post("/admin/school-sso", json=body, headers=auth(ids["it"]))
        assert r.status_code == 200 and "TOP-SECRET-123" not in r.text
        row = s.execute(select(OrganizationSSO)).scalar_one()
        assert "TOP-SECRET-123" not in repr(row.__dict__)
        assert kc.idps[row.idp_alias]["config"]["clientSecret"] == "TOP-SECRET-123"   # parti dans Keycloak
        logs = " ".join(repr(a.details) for a in s.execute(select(AuditLog)).scalars())
        assert "TOP-SECRET-123" not in logs
        # http refusé hors essai local
        bad = dict(body, source_url="http://idp.example.com/.well-known/openid-configuration")
        assert client.post("/admin/school-sso", json=bad, headers=auth(ids["it"])).status_code == 400
    finally:
        teardown()


def test_a_test_by_another_account_or_domain_does_not_count(kc, monkeypatch):
    client, ids, s = build()
    try:
        _it_with_domain(s, ids, "sso-a.ae")
        h = auth(ids["it"])
        c = client.post("/admin/school-sso", json={"protocol": "saml", "domain": "sso-a.ae",
                                                   "source_url": "https://idp.sso-a.ae/md"}, headers=h).json()
        t = client.post(f"/admin/school-sso/{c['id']}/test", headers=h).json()
        r = client.get(t["url"].replace("/api", "", 1), follow_redirects=False)
        q = parse_qs(urlparse(r.headers["location"]).query)
        # c'est un autre compte de l'école qui revient du fournisseur
        teacher = s.get(AppUser, ids["t4a"])
        teacher.email = "teacher@sso-a.ae"
        s.commit()
        monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": "x"})
        monkeypatch.setattr(oidc, "resolve_identity", lambda p, tok, nonce=None: {
            "iss": ISSUER, "sub": "kc-t", "email": "teacher@sso-a.ae", "email_verified": True,
            "organization": [str(ids["org_a"])], "nonce": nonce})
        client.get(f"/oauth/schools/callback?code=c&state={q['state'][0]}", follow_redirects=False)
        st = client.get("/admin/school-sso", headers=h).json()["connections"][0]
        assert st["status"] == "draft" and st["last_error"]
    finally:
        teardown()


def test_isolation_between_organisations(kc):
    client, ids, s = build()
    try:
        _it_with_domain(s, ids, "sso-a.ae")
        c = client.post("/admin/school-sso", json={"protocol": "saml", "domain": "sso-a.ae",
                                                   "source_url": "https://idp.sso-a.ae/md"}, headers=auth(ids["it"])).json()
        it_b = AppUser(email="it@b.example")
        s.add(it_b); s.flush()
        s.add(Membership(user_id=it_b.id, role=Role.IT_ADMIN, organization_id=ids["org_b"]))
        s.commit()
        hb = auth(it_b.id)
        assert client.get("/admin/school-sso", headers=hb).json()["connections"] == []
        for path in (f"/admin/school-sso/{c['id']}/test", f"/admin/school-sso/{c['id']}/activate"):
            assert client.post(path, headers=hb).status_code == 404
        assert client.delete(f"/admin/school-sso/{c['id']}", headers=hb).status_code == 404
        for who in ("t4a", "ped", "lead", "parent", "ga"):
            assert client.get("/admin/school-sso", headers=auth(ids[who])).status_code == 403, who
            assert client.get(f"/console/organizations/{ids['org_a']}/school-sso", headers=auth(ids[who])).status_code == 403
        # le super admin voit et retire
        sup = client.get(f"/console/organizations/{ids['org_a']}/school-sso", headers=auth(ids["sup"])).json()
        assert [x["id"] for x in sup["connections"]] == [c["id"]]
        assert client.delete(f"/console/organizations/{ids['org_a']}/school-sso/{c['id']}", headers=auth(ids["sup"])).status_code == 200
        assert kc.idps == {}
    finally:
        teardown()


def test_without_keycloak_the_card_says_so(monkeypatch):
    client, ids, s = build()
    try:
        monkeypatch.setattr(setup, "_admin", lambda: None)
        st = client.get("/admin/school-sso", headers=auth(ids["it"])).json()
        assert st["available"] is False
    finally:
        teardown()


# ---------- M9 : annuaire LDAP / Active Directory de l'école ----------

def _ldap_body(**over):
    body = {"protocol": "ldap", "domain": "sso-a.ae", "source_url": "ldaps://dc1.sso-a.ae:636",
            "client_id": "CN=atlas-read,OU=Service,DC=sso-a,DC=ae", "client_secret": "good",
            "ldap": {"users_dn": "OU=Staff,DC=sso-a,DC=ae", "vendor": "ad", "affiliation_attr": "employeeType"}}
    for k, v in over.items():
        if k in ("users_dn", "vendor", "user_filter", "affiliation_attr", "start_tls"):
            body["ldap"] = {**body["ldap"], k: v}
        else:
            body[k] = v
    return body


def test_ldap_directory_setup_test_and_activate(kc, monkeypatch):
    client, ids, s = build()
    try:
        it = _it_with_domain(s, ids, "sso-a.ae")
        h = auth(ids["it"])
        # LDAP en clair refusé (hors essai local), StartTLS accepté ; champs requis ; type d'annuaire connu
        assert client.post("/admin/school-sso", json=_ldap_body(source_url="ldap://dc1.sso-a.ae"), headers=h).status_code == 400
        assert client.post("/admin/school-sso", json=_ldap_body(users_dn=""), headers=h).status_code == 400
        assert client.post("/admin/school-sso", json=_ldap_body(vendor="novell"), headers=h).status_code == 400
        assert client.post("/admin/school-sso", json=_ldap_body(user_filter="memberOf=x"), headers=h).status_code == 400
        # le courtier ne peut pas s'authentifier : rien n'est créé
        r = client.post("/admin/school-sso", json=_ldap_body(client_secret="bad"), headers=h)
        assert r.status_code == 400 and "authentifier" in r.json()["detail"] and not getattr(kc, "ldaps", {})
        c = client.post("/admin/school-sso", json=_ldap_body(source_url="ldap://dc1.sso-a.ae", start_tls=True),
                        headers=h).json()
        assert c["protocol"] == "ldap" and c["status"] == "draft" and c["settings"]["vendor"] == "ad"
        assert c["settings"]["imported"] == 3 and "good" not in repr(c)
        name = f"school-{str(ids['org_a'])[:8]}-ldap"
        assert kc.ldaps[name]["org"] == str(ids["org_a"]) and kc.ldaps[name]["cfg"]["usernameLDAPAttribute"] == "userPrincipalName"
        assert kc.ldaps[name]["cfg"]["_affiliation_attr"] == "employeeType" and kc.locked
        # l'essai : pas d'IdP à forcer pour un annuaire, l'e-mail de l'IT seulement
        t = client.post(f"/admin/school-sso/{c['id']}/test", headers=h).json()
        r = client.get(t["url"].replace("/api", "", 1), follow_redirects=False)
        q = parse_qs(urlparse(r.headers["location"]).query)
        assert "kc_idp_hint" not in q and q["login_hint"] == [it.email]
        monkeypatch.setattr(oidc, "exchange_code", lambda p, code, ru, **kw: {"id_token": "x"})
        monkeypatch.setattr(oidc, "resolve_identity", lambda p, tok, nonce=None: {
            "iss": ISSUER, "sub": "kc-ldap-it", "email": it.email, "email_verified": True,
            "atlas_org": [str(ids["org_a"])], "nonce": nonce})          # attribut posé par la fédération
        cb = client.get(f"/oauth/schools/callback?code=c&state={q['state'][0]}", follow_redirects=False)
        assert "sso_error" not in cb.headers["location"], cb.headers["location"]
        a = client.post(f"/admin/school-sso/{c['id']}/activate", headers=h).json()
        assert a["status"] == "active" and kc.ldaps[name]["enabled"] is True and kc.routes == {}
        client.post(f"/admin/school-sso/{c['id']}/deactivate", headers=h)
        assert kc.ldaps[name]["enabled"] is False                       # connexions par l'annuaire coupées
        assert client.delete(f"/admin/school-sso/{c['id']}", headers=h).status_code == 200 and name not in kc.ldaps
        logs = " ".join(repr(x.details) for x in s.execute(select(AuditLog)).scalars())
        assert "good" not in logs
    finally:
        teardown()


def test_atlas_org_from_another_school_directory_is_refused(kc, monkeypatch):
    """Un annuaire d'une autre école pose SON organisation : un e-mail du domaine de l'école A qui
    arrive avec `atlas_org` = B est refusé."""
    from src.rbac import school_sso
    client, ids, s = build()
    try:
        _it_with_domain(s, ids, "sso-a.ae")
        chk = school_sso.check(s, {"atlas_org": [str(ids["org_b"])]}, "x@sso-a.ae")
        assert not chk.ok and chk.reason == "org"
        ok = school_sso.check(s, {"atlas_org": str(ids["org_a"])}, "x@sso-a.ae")
        assert ok.ok and ok.organization.id == ids["org_a"]
    finally:
        teardown()
