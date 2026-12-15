"""Phase M, M5 : réglages de connexion d'une organisation (`docs/refonte/25-sso-ecoles.md`).

Annuaire rattaché (locataire Entra, domaine Workspace), moyens de connexion autorisés, création de
compte enseignant à la première connexion, lien de portail, isolation entre organisations.
"""
from urllib.parse import parse_qs, urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.base import Role
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization
from src.models.sign_in_policy import OrganizationSignInPolicy
from src.onboarding import domains as dom
from src.onboarding import sign_in_policy as policy
from tests.phase_d_fixtures import auth, build, teardown
from tests.test_identity_sessions import (  # noqa: F401  (fixture « world »)
    ROGUE_TENANT, SCHOOL_TENANT, SUPER, TEACHER, google, microsoft, opened, refused, sign_in, world,
)

DOMAIN = TEACHER.split("@")[1]


def _school_org(engine, **pol):
    """L'école de la fixture devient une organisation au domaine prouvé, avec ces réglages."""
    with Session(bind=engine) as s:
        org = Organization(name="Al Noor Group")
        s.add(org)
        s.flush()
        school = s.execute(select(School)).scalars().first()
        school.organization_id = org.id
        dom.add(s, org, DOMAIN, trusted="super_admin")
        if pol:
            s.add(OrganizationSignInPolicy(organization_id=org.id, **pol))
        s.commit()
        return org.id, school.id


def test_entra_tenant_binding(world, monkeypatch):
    client, engine, ids = world
    _school_org(engine, entra_tenant_ids=[SCHOOL_TENANT])
    # même avec un e-mail « vérifié », un autre locataire n'entre pas pour ce domaine
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("oid-x", TEACHER, tid=ROGUE_TENANT, xms_edov=True)),
            "school_directory")
    # le locataire de l'école garantit l'e-mail, même sans xms_edov
    user, *_ = opened(sign_in(client, monkeypatch, "microsoft", microsoft("oid-rana", TEACHER)))
    assert user == ids[TEACHER]


def test_entra_tenant_vouches_upn_only_for_bound_tenant(world, monkeypatch):
    client, engine, ids = world
    # sans rattachement : ni e-mail sans xms_edov, ni UPN
    refused(sign_in(client, monkeypatch, "microsoft", {**microsoft("oid-r", TEACHER), "email": None,
                                                       "preferred_username": TEACHER}), "unverified")
    _school_org(engine, entra_tenant_ids=[SCHOOL_TENANT])
    user, *_ = opened(sign_in(client, monkeypatch, "microsoft", {**microsoft("oid-r", TEACHER), "email": None,
                                                                "preferred_username": TEACHER}))
    assert user == ids[TEACHER]


def test_google_workspace_binding(world, monkeypatch):
    client, engine, ids = world
    _school_org(engine, google_domains=[DOMAIN])
    refused(sign_in(client, monkeypatch, "google", google("g-1", TEACHER)), "school_directory")
    refused(sign_in(client, monkeypatch, "google", google("g-1", TEACHER, hd="other.example")), "school_directory")
    user, *_ = opened(sign_in(client, monkeypatch, "google", google("g-1", TEACHER, hd=DOMAIN)))
    assert user == ids[TEACHER]


def test_allowed_providers_apply_to_the_school_domain_only(world, monkeypatch):
    client, engine, ids = world
    _school_org(engine, allowed_providers=["microsoft"])
    refused(sign_in(client, monkeypatch, "google", google("g-1", TEACHER)), "school_provider")
    opened(sign_in(client, monkeypatch, "microsoft", microsoft("oid-rana", TEACHER, xms_edov=True)))
    # le super admin Atlas n'appartient pas à l'école : non concerné
    opened(sign_in(client, monkeypatch, "google", google("g-ops", SUPER)))
    with Session(bind=engine) as s:
        u = s.get(AppUser, ids[TEACHER])
        assert policy.provider_allowed(s, u, "email_link") is False
        assert policy.provider_allowed(s, s.get(AppUser, ids[SUPER]), "email_link") is True
        acts = [a.details.get("reason") for a in s.execute(select(AuditLog).where(AuditLog.action == "auth.sso_refused")).scalars()]
        assert "school_provider" in acts


def test_jit_creates_a_teacher_only_when_the_school_chose_it(world, monkeypatch):
    client, engine, ids = world
    new = f"new.teacher@{DOMAIN}"
    org_id, school_id = _school_org(engine, entra_tenant_ids=[SCHOOL_TENANT])
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("oid-new", new)), "unknown")
    with Session(bind=engine) as s:
        p = s.get(OrganizationSignInPolicy, org_id)
        p.jit_enabled, p.jit_domains, p.jit_school_id = True, [DOMAIN], school_id
        s.commit()
    # sans rôle d'application « personnel » dans le jeton : pas de compte (élève sur le même domaine)
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("oid-new", new)), "unknown")
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("oid-new", new, roles=["Student"])), "unknown")
    uid, *_ = opened(sign_in(client, monkeypatch, "microsoft", microsoft("oid-new", new, given_name="Huda",
                                                                        roles=["Teacher"])))
    with Session(bind=engine) as s:
        u = s.get(AppUser, uid)
        ms = list(s.execute(select(Membership).where(Membership.user_id == uid)).scalars())
        assert u.email == new and [(m.role, m.school_id) for m in ms] == [(Role.TEACHER, school_id)]
        login = [a for a in s.execute(select(AuditLog).where(AuditLog.action == "auth.sso_login")).scalars()][-1]
        assert login.details["jit"] is True and u.created_via == "jit:microsoft"
    # un autre locataire ne crée rien
    refused(sign_in(client, monkeypatch, "microsoft", microsoft("oid-rogue", f"x@{DOMAIN}", tid=ROGUE_TENANT,
                                                                xms_edov=True, roles=["Teacher"])), "school_directory")
    with Session(bind=engine) as s:
        assert s.execute(select(AppUser).where(AppUser.email == f"x@{DOMAIN}")).scalar_one_or_none() is None


def test_portal_link(world, monkeypatch):
    client, engine, ids = world
    org_id, _ = _school_org(engine, entra_tenant_ids=[SCHOOL_TENANT])
    assert client.get(f"/sso/portal/{org_id}", follow_redirects=False).status_code == 404
    with Session(bind=engine) as s:
        s.get(OrganizationSignInPolicy, org_id).portal_link = True
        s.commit()
    r = client.get(f"/sso/portal/{org_id}", follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"].endswith(f"/api/oauth/microsoft/start?org={org_id}")
    r = client.get(f"/oauth/microsoft/start?org={org_id}", follow_redirects=False)
    assert parse_qs(urlparse(r.headers["location"]).query)["domain_hint"] == [DOMAIN]
    # un autre fournisseur ne peut pas se servir du lien
    assert client.get(f"/oauth/google/start?org={org_id}", follow_redirects=False).status_code == 404


def test_it_settings_validation_and_isolation():
    client, ids, s = build()
    try:
        org = s.get(Organization, ids["org_a"])
        dom.add(s, org, "policy-a.ae", trusted="super_admin")
        s.commit()
        h = auth(ids["it"])
        st = client.get("/admin/sign-in-policy", headers=h).json()
        assert st["allowed_providers"] is None and "policy-a.ae" in st["options"]["domains"]
        assert "email_link" in st["options"]["usable"]
        bad = [{"entra_tenant_ids": ["not-a-guid"]}, {"google_domains": ["gmail.com"]},
               {"allowed_providers": []}, {"allowed_providers": ["schools"]},          # aucun SSO d'école actif
               {"jit_enabled": True, "jit_domains": ["policy-a.ae"]},                  # école manquante
               {"jit_enabled": True, "jit_domains": ["other.ae"], "jit_school_id": str(ids["a1"])},
               {"jit_staff_only_domains": ["policy-a.ae"]},                            # hors des domaines choisis
               {"jit_entra_roles": ["x" * 65]}]
        for body in bad:
            assert client.put("/admin/sign-in-policy", json=body, headers=h).status_code == 400, body
        ok = client.put("/admin/sign-in-policy", headers=h, json={
            "entra_tenant_ids": [SCHOOL_TENANT.upper()], "google_domains": ["policy-a.ae"],
            "allowed_providers": ["microsoft", "email_link"], "jit_enabled": True, "jit_domains": ["policy-a.ae"],
            "jit_school_id": str(ids["a1"]), "portal_link": True}).json()
        assert ok["entra_tenant_ids"] == [SCHOOL_TENANT] and ok["jit_enabled"] and ok["portal_link"]
        assert any(a.action == "sso.policy_save" for a in s.execute(select(AuditLog)).scalars())
        # autres rôles : refusés ; super admin : console
        for who in ("t4a", "ped", "lead", "parent", "ga"):
            assert client.get("/admin/sign-in-policy", headers=auth(ids[who])).status_code == 403, who
            assert client.get(f"/console/organizations/{ids['org_a']}/sign-in-policy",
                              headers=auth(ids[who])).status_code == 403, who
        sup = client.get(f"/console/organizations/{ids['org_a']}/sign-in-policy", headers=auth(ids["sup"])).json()
        assert sup["entra_tenant_ids"] == [SCHOOL_TENANT]
        # l'IT d'une autre organisation lit SES réglages, jamais ceux de l'école A
        it_b = AppUser(email="it@b.example")
        s.add(it_b)
        s.flush()
        s.add(Membership(user_id=it_b.id, role=Role.IT_ADMIN, organization_id=ids["org_b"]))
        s.commit()
        other = client.get("/admin/sign-in-policy", headers=auth(it_b.id)).json()
        assert other["entra_tenant_ids"] == [] and "policy-a.ae" not in other["options"]["domains"]
        # une école d'une autre organisation n'est pas acceptée pour la création de comptes
        assert client.put("/admin/sign-in-policy", headers=auth(it_b.id), json={
            "jit_enabled": True, "jit_domains": [], "jit_school_id": str(ids["a1"])}).status_code == 400
    finally:
        teardown()


def test_staff_signal_rules():
    """Le signal « personnel » : rôles Entra, affiliations relayées par le courtier (dont la forme
    « staff@école »), domaine réservé au personnel ; Google seul n'en porte pas."""
    p = OrganizationSignInPolicy(jit_entra_roles=["Teacher"], jit_affiliations=["staff", "faculty"],
                                 jit_staff_only_domains=["staff.school.ae"])
    e = "a@school.ae"
    assert policy.staff_signal("microsoft", {"roles": ["Teacher"]}, p, e)
    assert policy.staff_signal("microsoft", {"roles": ["teacher"]}, p, e)           # casse indifférente
    assert not policy.staff_signal("microsoft", {"roles": ["Student"]}, p, e)
    assert not policy.staff_signal("microsoft", {"affiliation": ["staff"]}, p, e)   # pas un claim Microsoft
    assert policy.staff_signal("schools", {"affiliation": ["student", "staff"]}, p, e)
    assert policy.staff_signal("schools", {"affiliation_scoped": ["faculty@school.ae"]}, p, e)
    assert policy.staff_signal("schools", {"roles": ["Teacher"]}, p, e)
    assert not policy.staff_signal("schools", {"affiliation": ["student", "member"]}, p, e)
    assert not policy.staff_signal("google", {"hd": "school.ae"}, p, e)
    assert policy.staff_signal("google", {}, p, "b@staff.school.ae")                 # domaine réservé


def test_jit_accounts_listed_and_deactivated_by_it():
    client, ids, s = build()
    try:
        org = s.get(Organization, ids["org_a"])
        dom.add(s, org, "jit-a.ae", trusted="super_admin")
        s.add(OrganizationSignInPolicy(organization_id=org.id, jit_enabled=True, jit_domains=["jit-a.ae"],
                                       jit_school_id=ids["a1"], jit_staff_only_domains=["jit-a.ae"]))
        s.commit()
        u = policy.jit_create(s, "google", "new@jit-a.ae", "Mona")
        s.commit()
        assert u is not None and u.created_via == "jit:google"
        h = auth(ids["it"])
        acc = client.get("/admin/sign-in-policy/jit-accounts", headers=h).json()["accounts"]
        assert [a["email"] for a in acc] == ["new@jit-a.ae"] and acc[0]["active"]
        r = client.post(f"/admin/sign-in-policy/jit-accounts/{u.id}/active", json={"active": False}, headers=h).json()
        assert r["accounts"][0]["active"] is False
        assert client.get("/me", headers=auth(u.id)).status_code == 401
        # un compte d'une autre origine (roster) n'est pas touché par cette route
        assert client.post(f"/admin/sign-in-policy/jit-accounts/{ids['t4a']}/active", json={"active": False},
                           headers=h).status_code == 404
        # IT d'une autre organisation : ne voit pas, ne touche pas
        it_b = AppUser(email="it@b2.example")
        s.add(it_b)
        s.flush()
        s.add(Membership(user_id=it_b.id, role=Role.IT_ADMIN, organization_id=ids["org_b"]))
        s.commit()
        assert client.get("/admin/sign-in-policy/jit-accounts", headers=auth(it_b.id)).json()["accounts"] == []
        assert client.post(f"/admin/sign-in-policy/jit-accounts/{u.id}/active", json={"active": True},
                           headers=auth(it_b.id)).status_code == 404
        for who in ("t4a", "ped", "parent"):
            assert client.get("/admin/sign-in-policy/jit-accounts", headers=auth(ids[who])).status_code == 403
        # le super admin, par la console
        r = client.post(f"/console/organizations/{ids['org_a']}/sign-in-policy/jit-accounts/{u.id}/active",
                        json={"active": True}, headers=auth(ids["sup"]))
        assert r.status_code == 200 and r.json()["accounts"][0]["active"] is True
    finally:
        teardown()
