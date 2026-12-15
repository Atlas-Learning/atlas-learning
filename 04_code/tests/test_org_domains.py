"""Phase M, M1 : plusieurs domaines par organisation, prouvés par DNS (`docs/refonte/25-sso-ecoles.md`)."""
from sqlalchemy import select

from src.models.audit import AuditLog
from src.models.base import Role
from src.models.org import AppUser, Membership, Organization, OrganizationDomain
from src.onboarding import domains as dom
from src.onboarding.individual import client_org_for
from tests.phase_d_fixtures import auth, build, teardown


def _txt(records):
    """Résolution DNS simulée : {nom: [valeurs TXT]}."""
    return lambda name: records.get(name, [])


def test_it_admin_adds_domain_proves_it_by_dns_and_only_then_it_counts():
    client, ids, s = build()
    try:
        h = auth(ids["it"])
        r = client.post("/admin/domains", json={"domain": "@Alnoor.ae"}, headers=h)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["domain"] == "alnoor.ae" and d["verified"] is False
        assert d["txt_name"] == "_atlas-verify.alnoor.ae" and d["txt_value"].startswith("atlas-verify=")
        # non prouvé : aucun effet
        assert client_org_for(s, "teacher@alnoor.ae") is None
        # mauvais enregistrement : toujours non prouvé
        dom.set_resolver(_txt({"_atlas-verify.alnoor.ae": ["atlas-verify=wrong"]}))
        assert client.post(f"/admin/domains/{d['id']}/verify", headers=h).json()["verified"] is False
        # bon enregistrement (avec guillemets, comme les renvoient certains DNS)
        dom.set_resolver(_txt({"_atlas-verify.alnoor.ae": ['"other"', f'"{d["txt_value"]}"']}))
        v = client.post(f"/admin/domains/{d['id']}/verify", headers=h).json()
        assert v["verified"] is True and v["method"] == "dns"
        assert client_org_for(s, "teacher@ALNOOR.ae").id == ids["org_a"]
        # premier domaine prouvé : domaine principal
        assert s.get(Organization, ids["org_a"]).domain == "alnoor.ae"
        # second domaine du même groupe
        d2 = client.post("/admin/domains", json={"domain": "alnoor.edu.ae"}, headers=h).json()
        dom.set_resolver(_txt({"_atlas-verify.alnoor.edu.ae": [d2["txt_value"]]}))
        client.post(f"/admin/domains/{d2['id']}/verify", headers=h)
        assert client_org_for(s, "x@alnoor.edu.ae").id == ids["org_a"]
        listing = client.get("/admin/domains", headers=h).json()
        assert [x["domain"] for x in listing["domains"]] == ["alnoor.ae", "alnoor.edu.ae"]
        assert [x["primary"] for x in listing["domains"]] == [True, False]
        actions = [a.action for a in s.execute(select(AuditLog)).scalars()]
        assert actions.count("org.domain_add") == 2 and actions.count("org.domain_verify") == 3
    finally:
        dom.set_resolver(None)
        teardown()


def test_public_invalid_and_taken_domains_are_refused():
    client, ids, s = build()
    try:
        h = auth(ids["it"])
        assert client.post("/admin/domains", json={"domain": "gmail.com"}, headers=h).status_code == 400
        assert client.post("/admin/domains", json={"domain": "not a domain"}, headers=h).status_code == 400
        assert client.post("/console/organizations/%s/domains" % ids["org_b"], json={"domain": "school-b.ae", "trusted": True},
                           headers=auth(ids["sup"])).status_code == 200
        # domaine déjà détenu par une autre organisation
        assert client.post("/admin/domains", json={"domain": "school-b.ae"}, headers=h).status_code == 409
        # un domaine public n'est jamais rattaché, même par erreur en base
        assert dom.org_for_email(s, "someone@gmail.com") is None
    finally:
        teardown()


def test_domains_are_isolated_between_organizations():
    client, ids, s = build()
    try:
        it_b = AppUser(email="it@b.example")
        s.add(it_b); s.flush()
        s.add(Membership(user_id=it_b.id, role=Role.IT_ADMIN, organization_id=ids["org_b"]))
        s.commit()
        d = client.post("/admin/domains", json={"domain": "groupe-a.ae"}, headers=auth(ids["it"])).json()
        hb = auth(it_b.id)
        # l'IT du groupe B ne voit ni ne vérifie ni ne supprime un domaine du groupe A
        assert d["id"] not in [x["id"] for x in client.get("/admin/domains", headers=hb).json()["domains"]]
        assert client.post(f"/admin/domains/{d['id']}/verify", headers=hb).status_code == 404
        assert client.delete(f"/admin/domains/{d['id']}", headers=hb).status_code == 404
        # aucun rôle hors IT et super admin
        for who in ("t4a", "ped", "lead", "parent", "ga"):
            assert client.get("/admin/domains", headers=auth(ids[who])).status_code == 403, who
            assert client.get(f"/console/organizations/{ids['org_a']}/domains", headers=auth(ids[who])).status_code == 403, who
        assert client.get(f"/console/organizations/{ids['org_a']}/domains", headers=auth(ids["it"])).status_code == 403
        assert s.get(OrganizationDomain, __import__("uuid").UUID(d["id"])) is not None
    finally:
        teardown()


def test_super_admin_trusted_domain_and_removal_updates_primary():
    client, ids, s = build()
    try:
        h = auth(ids["sup"])
        base = f"/console/organizations/{ids['org_b']}/domains"
        a = client.post(base, json={"domain": "b-one.ae", "trusted": True}, headers=h).json()
        b = client.post(base, json={"domain": "b-two.ae", "trusted": True}, headers=h).json()
        assert a["verified"] and a["method"] == "super_admin" and b["verified"]
        assert s.get(Organization, ids["org_b"]).domain == "b-one.ae"
        # la fiche console liste les domaines
        org = client.get(f"/console/organizations/{ids['org_b']}", headers=h).json()
        assert [x["domain"] for x in org["domains"]] == ["b-one.ae", "b-two.ae"]
        # retirer le principal : le suivant prouvé devient principal
        r = client.delete(f"{base}/{a['id']}", headers=h).json()
        assert r["primary"] == "b-two.ae" and [x["domain"] for x in r["domains"]] == ["b-two.ae"]
        assert client_org_for(s, "t@b-one.ae") is None and client_org_for(s, "t@b-two.ae").id == ids["org_b"]
        # recherche console par un domaine secondaire
        client.post(base, json={"domain": "b-three.ae", "trusted": True}, headers=h)
        res = client.get("/console/search?q=b-three", headers=h).json()
        assert [o["id"] for o in res["organizations"]] == [str(ids["org_b"])]
    finally:
        teardown()


def test_console_create_organization_records_a_proven_domain():
    client, ids, s = build()
    try:
        h = auth(ids["sup"])
        org = client.post("/console/organizations", json={"name": "Gulf", "domain": "gulf.ae"}, headers=h).json()
        rows = s.execute(select(OrganizationDomain)).scalars().all()
        assert [(r.domain, r.method) for r in rows] == [("gulf.ae", "super_admin")]
        assert org["domain"] == "gulf.ae"
        assert client.post("/console/organizations", json={"name": "Pub", "domain": "gmail.com"}, headers=h).status_code == 400
    finally:
        teardown()


def test_primary_domain_of_another_organization_is_taken():
    client, ids, s = build()
    try:
        s.get(Organization, ids["org_b"]).domain = "legacy-b.ae"
        s.commit()
        assert dom.org_for_email(s, "t@legacy-b.ae").id == ids["org_b"]
        assert client.post("/admin/domains", json={"domain": "legacy-b.ae"}, headers=auth(ids["it"])).status_code == 409
    finally:
        teardown()


def test_primary_domain_set_directly_is_listed_as_verified():
    client, ids, s = build()
    try:
        s.get(Organization, ids["org_a"]).domain = "direct-a.ae"
        s.commit()
        listing = client.get("/admin/domains", headers=auth(ids["it"])).json()
        assert [(x["domain"], x["verified"], x["primary"], x["method"]) for x in listing["domains"]] == [
            ("direct-a.ae", True, True, "legacy")]
    finally:
        teardown()
