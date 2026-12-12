"""F2b · Console d'administration des comptes clients (super admin seulement)."""
from sqlalchemy import select

from src.models.audit import AuditLog
from src.models.org import AppUser, Membership, Organization
from tests.phase_d_fixtures import auth, build, teardown


def test_console_is_super_only():
    client, ids, s = build()
    try:
        urls = ["/console/search?q=a", f"/console/organizations/{ids['org_a']}", f"/console/schools/{ids['a1']}",
                f"/console/people/{ids['t4a']}"]
        for who in ("ped", "t4a", "it", "ga", "lead", "parent"):
            for url in urls:
                assert client.get(url, headers=auth(ids[who])).status_code == 403, (who, url)
            assert client.post("/console/organizations", json={"name": "X"}, headers=auth(ids[who])).status_code == 403
            assert client.post("/console/roles", json={"email": "x@y.z", "role": "it_admin",
                                                       "organization_id": str(ids["org_a"])},
                               headers=auth(ids[who])).status_code == 403
        for url in urls:
            assert client.get(url, headers=auth(ids["sup"])).status_code == 200, url
    finally:
        teardown()


def test_search_by_name_email_and_short_id():
    client, ids, s = build()
    try:
        h = auth(ids["sup"])
        org = client.get(f"/console/organizations/{ids['org_a']}", headers=h).json()
        assert org["short_id"].startswith("O-") and len(org["short_id"]) == 10
        r = client.get(f"/console/search?q={org['short_id']}", headers=h).json()
        assert [o["id"] for o in r["organizations"]] == [str(ids["org_a"])]
        r = client.get("/console/search?q=Groupe", headers=h).json()
        assert {o["id"] for o in r["organizations"]} >= {str(ids["org_a"]), str(ids["org_b"])}
        email = s.get(AppUser, ids["t4a"]).email
        r = client.get(f"/console/search?q={email}", headers=h).json()
        assert r["people"][0]["id"] == str(ids["t4a"]) and "teacher" in r["people"][0]["roles"]
        sch = client.get(f"/console/schools/{ids['a1']}", headers=h).json()
        assert sch["short_id"].startswith("S-") and sch["organization"]["id"] == str(ids["org_a"])
        # pas de résultat d'élève dans la fiche école : des effectifs et des comptes
        assert "n_students" in sch and not any(k in sch for k in ("mastery", "results", "ability"))
    finally:
        teardown()


def test_create_organization_schools_and_admins_then_revoke():
    client, ids, s = build()
    try:
        h = auth(ids["sup"])
        r = client.post("/console/organizations", json={"name": "Gulf Group", "org_type": "school_group",
                                                        "domain": "@gulf.ae", "schools": ["Gulf A", "", "Gulf B"]}, headers=h)
        assert r.status_code == 200, r.text
        org = r.json()
        assert org["domain"] == "gulf.ae" and [x["name"] for x in org["schools"]] == ["Gulf A", "Gulf B"]
        assert org["structure"] == "multi"
        # un domaine déjà détenu bloque la création
        assert client.post("/console/organizations", json={"name": "Dup", "domain": "gulf.ae"}, headers=h).status_code == 400
        r = client.post(f"/console/organizations/{org['id']}/schools", json={"names": ["Gulf C"]}, headers=h)
        assert len(r.json()["schools"]) == 3
        # admin IT de l'organisation, admin école sur une école
        r = client.post("/console/roles", json={"email": "it@gulf.ae", "role": "it_admin", "organization_id": org["id"]}, headers=h)
        assert r.status_code == 200, r.text
        mid = r.json()["membership_id"]
        school_a = org["schools"][0]["id"]
        assert client.post("/console/roles", json={"email": "head@gulf.ae", "role": "ped_admin", "school_id": school_a},
                           headers=h).status_code == 200
        # rôles staff Atlas : jamais depuis la console
        assert client.post("/console/roles", json={"email": "x@gulf.ae", "role": "super_admin"}, headers=h).status_code == 400
        org2 = client.get(f"/console/organizations/{org['id']}", headers=h).json()
        assert [a["person"]["email"] for a in org2["admins"]] == ["it@gulf.ae"]
        assert client.delete(f"/console/roles/{mid}", headers=h).status_code == 200
        assert s.get(Membership, __import__("uuid").UUID(mid)) is None
        actions = {a.action for a in s.execute(select(AuditLog)).scalars()}
        assert {"console.org_create", "console.school_create", "role.grant", "role.revoke"} <= actions
    finally:
        teardown()


def test_domain_change_is_sensitive_and_lock_blocks_sign_in():
    client, ids, s = build()
    try:
        h = auth(ids["sup"])
        s.get(Organization, ids["org_a"]).domain = "a.ae"; s.commit()
        url = f"/console/organizations/{ids['org_a']}"
        assert client.patch(url, json={"domain": "new.ae"}, headers=h).status_code == 409
        r = client.patch(url, json={"domain": "new.ae", "confirm_sensitive": True, "notes": "Contact: Mr X",
                                    "support_contact": "it@a.ae", "seats": 80}, headers=h)
        assert r.status_code == 200 and r.json()["domain"] == "new.ae" and r.json()["seats"] == 80
        assert r.json()["notes"] == "Contact: Mr X"
        # verrouiller un compte : il ne peut plus appeler l'API ; déverrouiller le rétablit
        assert client.get("/me", headers=auth(ids["t4a"])).status_code == 200
        assert client.post(f"/console/people/{ids['t4a']}/lock", json={"locked": True}, headers=h).status_code == 200
        assert client.get("/me", headers=auth(ids["t4a"])).status_code in (401, 403)
        assert client.post(f"/console/people/{ids['t4a']}/lock", json={"locked": False}, headers=h).status_code == 200
        assert client.get("/me", headers=auth(ids["t4a"])).status_code == 200
        # le super admin ne se verrouille pas lui-même
        assert client.post(f"/console/people/{ids['sup']}/lock", json={"locked": True}, headers=h).status_code == 400
    finally:
        teardown()
