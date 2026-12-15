"""Phase M, M6 : SCIM 2.0 (`docs/refonte/25-sso-ecoles.md`).

Flux de l'annuaire (formes d'Entra ID et d'Okta), rôle enseignant seulement par un signal
« personnel », jamais de suppression, désactivations en masse retenues, isolation entre écoles.
"""
from sqlalchemy import select

from src.models.base import Role
from src.models.identity import AuthSession
from src.models.org import AppUser, Membership, Organization
from src.onboarding import domains as dom
from src.onboarding import scim as scim_svc
from src.rbac import sessions as auth_sessions
from tests.phase_d_fixtures import auth, build, teardown

S = "/scim/v2"


def _setup(client, ids, s, domain="scim-a.ae"):
    dom.add(s, s.get(Organization, ids["org_a"]), domain, trusted="super_admin")
    s.commit()
    r = client.post("/admin/scim/tokens", json={"name": "Entra"}, headers=auth(ids["it"])).json()
    assert r["new_token"].startswith("scim_") and r["endpoint"].endswith("/api/scim/v2")
    return {"Authorization": f"Bearer {r['new_token']}"}


def _user(email, **kw):
    return {"schemas": [scim_svc.USER_SCHEMA], "userName": email, "active": True, "externalId": kw.pop("ext", email),
            "name": {"givenName": kw.pop("given", "Mona"), "familyName": "K"},
            "emails": [{"value": email, "type": "work", "primary": True}], **kw}


def test_discovery_and_token_rules():
    client, ids, s = build()
    try:
        for p in ("ServiceProviderConfig", "ResourceTypes", "Schemas"):
            r = client.get(f"{S}/{p}")
            assert r.status_code == 200 and r.headers["content-type"].startswith("application/scim+json")
        h = _setup(client, ids, s)
        assert client.get(f"{S}/Users").status_code == 401
        assert client.get(f"{S}/Users", headers=auth(ids["it"])).status_code == 401          # jeton de session : non
        r = client.get(f"{S}/Users", headers={"Authorization": "Bearer scim_nope"})
        assert r.status_code == 401 and r.json()["schemas"] == [scim_svc.ERROR_SCHEMA]
        assert client.get(f"{S}/Users", headers=h).status_code == 200
        tid = client.get("/admin/scim", headers=auth(ids["it"])).json()["tokens"][0]["id"]
        client.delete(f"/admin/scim/tokens/{tid}", headers=auth(ids["it"]))
        assert client.get(f"{S}/Users", headers=h).status_code == 401                         # révoqué
    finally:
        teardown()


def test_entra_style_user_lifecycle():
    client, ids, s = build()
    try:
        h = _setup(client, ids, s)
        q = client.get(f'{S}/Users?filter=userName eq "mona@scim-a.ae"', headers=h).json()
        assert q["totalResults"] == 0
        r = client.post(f"{S}/Users", json=_user("mona@scim-a.ae"), headers=h)
        assert r.status_code == 201, r.text
        u = r.json()
        assert u["userName"] == "mona@scim-a.ae" and u["active"] is True and u["externalId"] == "mona@scim-a.ae"
        assert client.post(f"{S}/Users", json=_user("mona@scim-a.ae"), headers=h).status_code == 409
        assert client.get(f'{S}/Users?filter=externalId eq "mona@scim-a.ae"', headers=h).json()["totalResults"] == 1
        assert client.get(f"{S}/Users?filter=title sw \"x\"", headers=h).json()["scimType"] == "invalidFilter"
        # une session ouverte, puis Entra désactive (« False » en chaîne, op en majuscule)
        uid = u["id"]
        user = s.get(AppUser, scim_svc.uuid.UUID(uid))
        opened = auth_sessions.open_session(s, user.id, "oidc:microsoft")
        s.commit()
        r = client.patch(f"{S}/Users/{uid}", json={"schemas": [scim_svc.PATCH_SCHEMA], "Operations": [
            {"op": "Replace", "path": "active", "value": "False"}]}, headers=h)
        assert r.status_code == 200 and r.json()["active"] is False
        s.expire_all()
        assert s.get(AppUser, user.id).is_active is False and s.get(AuthSession, opened.sid).revoked_at is not None
        # réactivation, changement de prénom sans chemin (forme Okta)
        r = client.patch(f"{S}/Users/{uid}", json={"Operations": [
            {"op": "replace", "value": {"active": True, "name": {"givenName": "Mouna"}}}]}, headers=h)
        assert r.json()["active"] is True and r.json()["name"]["givenName"] == "Mouna"
        assert client.put(f"{S}/Users/{uid}", json=_user("mona@scim-a.ae", given="Mona"), headers=h).status_code == 200
        # DELETE = désactivation, jamais de suppression
        assert client.delete(f"{S}/Users/{uid}", headers=h).status_code == 204
        s.expire_all()
        row = s.get(AppUser, user.id)
        assert row is not None and row.deleted_at is None and row.is_active is False
    finally:
        teardown()


def test_domain_and_other_school_accounts():
    client, ids, s = build()
    try:
        h = _setup(client, ids, s)
        r = client.post(f"{S}/Users", json=_user("x@gmail.com"), headers=h)
        assert r.status_code == 400 and r.json()["scimType"] == "invalidValue"
        # un compte d'une autre école : jamais repris
        other = s.execute(select(AppUser).where(AppUser.id == ids["t4x"])).scalar_one()   # école A2 = org A
        b_user = AppUser(email="b@scim-a.ae")
        s.add(b_user)
        s.flush()
        s.add(Membership(user_id=b_user.id, role=Role.TEACHER, school_id=ids["b1"]))
        s.commit()
        assert client.post(f"{S}/Users", json=_user("b@scim-a.ae"), headers=h).status_code == 409
        assert other is not None
    finally:
        teardown()


def test_staff_group_gives_and_takes_the_teacher_role():
    client, ids, s = build()
    try:
        h = _setup(client, ids, s)
        hi = auth(ids["it"])
        client.put("/admin/scim/settings", json={"school_id": str(ids["a1"]), "staff_groups": ["Teachers"]}, headers=hi)
        uid = client.post(f"{S}/Users", json=_user("t@scim-a.ae"), headers=h).json()["id"]
        roles = lambda: [m.role for m in s.execute(select(Membership).where(Membership.user_id == scim_svc.uuid.UUID(uid))).scalars()]  # noqa: E731
        s.expire_all()
        assert roles() == []                                     # pas de signal : aucun rôle
        g = client.post(f"{S}/Groups", json={"displayName": "Teachers", "members": [{"value": uid}]}, headers=h)
        assert g.status_code == 201
        s.expire_all()
        assert roles() == [Role.TEACHER]
        gid = g.json()["id"]
        assert client.patch(f"{S}/Groups/{gid}", json={"Operations": [
            {"op": "remove", "path": f'members[value eq "{uid}"]'}]}, headers=h).status_code == 204
        s.expire_all()
        assert roles() == []
        # userType « Teacher » suffit aussi
        client.patch(f"{S}/Users/{uid}", json={"Operations": [{"op": "add", "path": "userType", "value": "Teacher"}]}, headers=h)
        s.expire_all()
        assert roles() == [Role.TEACHER]
        # un rôle donné par l'annuaire OneRoster n'est jamais retiré par SCIM
        t = s.get(AppUser, ids["t4a"])
        t.email = "t4a@scim-a.ae"
        s.commit()
        tid = client.get('/scim/v2/Users?filter=userName eq "t4a@scim-a.ae"', headers=h).json()["Resources"][0]["id"]
        client.patch(f"{S}/Users/{tid}", json={"Operations": [{"op": "replace", "path": "userType", "value": "Student"}]}, headers=h)
        s.expire_all()
        assert Role.TEACHER in [m.role for m in s.execute(select(Membership).where(Membership.user_id == ids["t4a"])).scalars()]
        # membre d'une autre école : refusé
        assert client.patch(f"{S}/Groups/{gid}", json={"Operations": [
            {"op": "add", "path": "members", "value": [{"value": str(ids["lead_b"])}]}]}, headers=h).status_code == 404
    finally:
        teardown()


def test_mass_deactivation_is_held_for_the_it():
    client, ids, s = build()
    try:
        h = _setup(client, ids, s)
        uids = [client.post(f"{S}/Users", json=_user(f"u{i}@scim-a.ae"), headers=h).json()["id"] for i in range(12)]
        for uid in uids:
            client.patch(f"{S}/Users/{uid}", json={"Operations": [{"op": "replace", "path": "active", "value": False}]}, headers=h)
        s.expire_all()
        live = [u for u in uids if s.get(AppUser, scim_svc.uuid.UUID(u)).is_active]
        assert 0 < len(live) < 12                               # les premières passent, la suite est retenue
        st = client.get("/admin/scim", headers=auth(ids["it"])).json()
        assert len(st["pending"]) == len(live)
        client.post("/admin/scim/pending/confirm", headers=auth(ids["it"]))
        s.expire_all()
        assert all(not s.get(AppUser, scim_svc.uuid.UUID(u)).is_active for u in uids)
        assert client.get("/admin/scim", headers=auth(ids["it"])).json()["pending"] == []
    finally:
        teardown()


def test_isolation_between_schools():
    client, ids, s = build()
    try:
        ha = _setup(client, ids, s)
        uid = client.post(f"{S}/Users", json=_user("a@scim-a.ae"), headers=ha).json()["id"]
        it_b = AppUser(email="it@b.example")
        s.add(it_b)
        s.flush()
        s.add(Membership(user_id=it_b.id, role=Role.IT_ADMIN, organization_id=ids["org_b"]))
        s.commit()
        tb = client.post("/admin/scim/tokens", json={"name": "B"}, headers=auth(it_b.id)).json()["new_token"]
        hb = {"Authorization": f"Bearer {tb}"}
        assert client.get(f"{S}/Users/{uid}", headers=hb).status_code == 404
        assert client.patch(f"{S}/Users/{uid}", json={"Operations": []}, headers=hb).status_code == 404
        assert client.delete(f"{S}/Users/{uid}", headers=hb).status_code == 404
        assert all(r["userName"] != "a@scim-a.ae" for r in client.get(f"{S}/Users", headers=hb).json()["Resources"])
        # l'IT de B ne voit ni les jetons de A ni ne les révoque
        tid_a = client.get("/admin/scim", headers=auth(ids["it"])).json()["tokens"][0]["id"]
        assert all(t["id"] != tid_a for t in client.get("/admin/scim", headers=auth(it_b.id)).json()["tokens"])
        assert client.delete(f"/admin/scim/tokens/{tid_a}", headers=auth(it_b.id)).status_code == 404
        for who in ("t4a", "ped", "lead", "parent", "ga"):
            assert client.get("/admin/scim", headers=auth(ids[who])).status_code == 403, who
            assert client.get(f"/console/organizations/{ids['org_a']}/scim", headers=auth(ids[who])).status_code == 403
        assert client.get(f"/console/organizations/{ids['org_a']}/scim", headers=auth(ids["sup"])).json()["tokens"][0]["id"] == tid_a
    finally:
        teardown()
