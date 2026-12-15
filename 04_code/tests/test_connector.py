"""Phase J, J1 : autorisation du connecteur d'assistants (OAuth 2.1, PKCE, jetons cloisonnés).

Ce qui doit tenir : sans l'accord de l'admin IT ET de l'enseignant, aucun jeton n'est émis ; une
révocation (enseignant, admin IT, interrupteur) vaut dès la requête suivante ; un jeton du
connecteur est refusé par toutes les routes ordinaires ; une école ne voit ni ne coupe les
connexions d'une autre."""
import hashlib
from base64 import urlsafe_b64encode
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
from sqlalchemy import select

from src.licensing.plans import INDIVIDUAL
from src.models.audit import AuditLog
from src.models.base import Role, utcnow
from src.models.connector import ConnectorGrant, OAuthRequest
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization, TeacherClassroom
from src.rbac import connector as cx
from tests.phase_d_fixtures import auth, build, teardown

CB = "https://assistant.example/callback"
VERIFIER = "v" * 64
CHALLENGE = urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).decode().rstrip("=")


@pytest.fixture()
def world(monkeypatch):
    monkeypatch.setenv("ATLAS_ENV", "dev")
    monkeypatch.setenv("RATE_LIMIT_DISABLED", "1")
    monkeypatch.setenv("WEB_BASE_URL", "https://app.atlas.test")
    monkeypatch.delenv("CONNECTOR_PUBLIC_URL", raising=False)
    client, ids, s = build()
    # un enseignant dans l'école B1 (autre organisation)
    tb = AppUser(email="tb@b1.io"); s.add(tb); s.flush()
    s.add_all([Membership(user_id=tb.id, role=Role.TEACHER, school_id=ids["b1"]),
               TeacherClassroom(user_id=tb.id, classroom_id=ids["c4z"])])
    s.commit()
    ids["tb"] = tb.id
    yield client, ids, s
    teardown()


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def register(client, uris=(CB,), name="Test Assistant"):
    r = client.post("/oauth/register", json={"redirect_uris": list(uris), "client_name": name})
    assert r.status_code == 201, r.text
    return r.json()["client_id"]


def ask(client, cid, **over):
    """Demande d'autorisation ; rend la référence de l'écran d'accord."""
    q = {"response_type": "code", "client_id": cid, "redirect_uri": CB, "code_challenge": CHALLENGE,
         "code_challenge_method": "S256", "state": "xyz", "resource": cx.resource_url(), **over}
    r = client.get("/oauth/authorize", params={k: v for k, v in q.items() if v is not None}, follow_redirects=False)
    return r


def handle_of(r):
    assert r.status_code == 302, r.text
    loc = urlsplit(r.headers["location"])
    assert loc.netloc == "app.atlas.test" and loc.path == "/connect/authorize"
    return parse_qs(loc.query)["request"][0]


def allow(client, ids, school="a1", by="it"):
    assert client.put(f"/schools/{ids[school]}/connector", json={"enabled": True}, headers=auth(ids[by])).status_code == 200


def opt_in(client, uid):
    r = client.put("/me/connector", json={"enabled": True}, headers=auth(uid))
    assert r.status_code == 200, r.text


def code_for(client, cid, uid, **over):
    h = handle_of(ask(client, cid, **over))
    r = client.post(f"/me/connector/requests/{h}", json={"approve": True}, headers=auth(uid))
    assert r.status_code == 200, r.text
    back = urlsplit(r.json()["redirect"])
    q = parse_qs(back.query)
    assert f"{back.scheme}://{back.netloc}{back.path}" == CB and q["state"] == ["xyz"]
    return q["code"][0]


def token(client, cid, code, **over):
    f = {"grant_type": "authorization_code", "client_id": cid, "code": code, "redirect_uri": CB,
         "code_verifier": VERIFIER, "resource": cx.resource_url(), **over}
    return client.post("/oauth/token", data=f)


def connect(client, ids, uid="t4a"):
    """Parcours complet : les deux accords, l'écran d'accord, l'échange du code."""
    allow(client, ids)
    opt_in(client, ids[uid])
    cid = register(client)
    r = token(client, cid, code_for(client, cid, ids[uid]))
    assert r.status_code == 200, r.text
    return cid, r.json()


def whoami(client, access):
    return client.get("/connector/whoami", headers=bearer(access))


# ---------- découverte ----------

def test_decouverte_et_refus_sans_jeton(world):
    client, ids, s = world
    base = "https://app.atlas.test/api"
    for path in ("/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp"):
        d = client.get(path).json()
        assert d["resource"] == f"{base}/mcp" and d["authorization_servers"] == [base]
    for path in ("/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/api"):
        d = client.get(path).json()
        assert d["issuer"] == base and d["code_challenge_methods_supported"] == ["S256"]
        assert d["registration_endpoint"] == f"{base}/oauth/register"
        assert d["token_endpoint_auth_methods_supported"] == ["none"]
    r = client.get("/connector/whoami")
    assert r.status_code == 401
    assert f'resource_metadata="{base}/.well-known/oauth-protected-resource"' in r.headers["www-authenticate"]


# ---------- les deux accords ----------

def test_sans_accord_de_l_admin_it_aucun_jeton(world):
    client, ids, s = world
    st = client.get("/me/connector", headers=auth(ids["t4a"])).json()
    assert st["teacher"] and not st["school_allowed"] and not st["usable"]
    # l'enseignant ne peut même pas activer : son école ne l'a pas autorisé
    assert client.put("/me/connector", json={"enabled": True}, headers=auth(ids["t4a"])).json()["detail"]["reason"] == "school_off"
    cid = register(client)
    h = handle_of(ask(client, cid))
    r = client.post(f"/me/connector/requests/{h}", json={"approve": True}, headers=auth(ids["t4a"]))
    assert r.status_code == 403 and r.json()["detail"]["reason"] == "not_enabled"
    assert s.execute(select(ConnectorGrant)).first() is None


def test_sans_accord_de_l_enseignant_aucun_jeton(world):
    client, ids, s = world
    allow(client, ids)
    cid = register(client)
    h = handle_of(ask(client, cid))
    view = client.get(f"/me/connector/requests/{h}", headers=auth(ids["t4a"])).json()
    assert view["client"] == "Test Assistant" and view["host"] == "assistant.example" and not view["usable"]
    assert client.post(f"/me/connector/requests/{h}", json={"approve": True}, headers=auth(ids["t4a"])).status_code == 403
    assert s.execute(select(ConnectorGrant)).first() is None


def test_accord_retire_entre_le_code_et_l_echange(world):
    client, ids, s = world
    allow(client, ids); opt_in(client, ids["t4a"])
    cid = register(client)
    code = code_for(client, cid, ids["t4a"])
    client.put(f"/schools/{ids['a1']}/connector", json={"enabled": False}, headers=auth(ids["it"]))
    r = token(client, cid, code)
    assert r.status_code == 400 and r.json()["error"] == "access_denied"
    assert s.execute(select(ConnectorGrant)).first() is None


def test_les_deux_accords_donnent_un_jeton_borne(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    assert t["token_type"] == "Bearer" and t["expires_in"] == 3600 and t["scope"] == "exercises results"
    assert t["access_token"].startswith("atc_") and t["refresh_token"].startswith("atr_")
    w = whoami(client, t["access_token"])
    assert w.status_code == 200 and w.json() == {"client": "Test Assistant", "scope": ["exercises", "results"], "resource": cx.resource_url()}
    # rien en clair en base
    g = s.execute(select(ConnectorGrant)).scalar_one()
    assert t["access_token"] not in (g.access_hash, g.refresh_hash) and len(g.access_hash) == 64
    acts = set(s.execute(select(AuditLog.action)).scalars())
    assert {"connector.school_on", "connector.self_on", "connector.consent"} <= acts
    st = client.get("/me/connector", headers=auth(ids["t4a"])).json()
    assert [c["client"] for c in st["connections"]] == ["Test Assistant"] and st["server_url"] == cx.resource_url()


def test_seul_un_enseignant_peut_activer_et_accepter(world):
    client, ids, s = world
    allow(client, ids)
    cid = register(client)
    for who in ("parent", "ped", "it", "ga", "lead"):
        assert client.put("/me/connector", json={"enabled": True}, headers=auth(ids[who])).status_code == 403, who
        h = handle_of(ask(client, cid))
        assert client.post(f"/me/connector/requests/{h}", json={"approve": True}, headers=auth(ids[who])).status_code == 403, who
    assert s.execute(select(ConnectorGrant)).first() is None


def test_enseignant_individuel_decide_seul(world):
    client, ids, s = world
    s.get(Organization, ids["org_b"]).org_type = INDIVIDUAL
    s.commit()
    st = client.get("/me/connector", headers=auth(ids["tb"])).json()
    assert st["individual"] and st["school_allowed"] and not st["usable"]
    opt_in(client, ids["tb"])
    cid = register(client)
    r = token(client, cid, code_for(client, cid, ids["tb"]))
    assert r.status_code == 200 and whoami(client, r.json()["access_token"]).status_code == 200


# ---------- cloisonnement des jetons ----------

def test_jeton_de_connecteur_refuse_par_les_routes_ordinaires(world):
    client, ids, s = world
    _, t = connect(client, ids)
    for tok in (t["access_token"], t["refresh_token"]):
        for method, path in (("get", "/me"), ("get", "/me/connector"), ("get", f"/classrooms/{ids['c4a']}/proofs"),
                             ("get", f"/schools/{ids['a1']}/connector"), ("get", "/me/credits"),
                             ("put", "/me/connector")):
            r = getattr(client, method)(path, headers=bearer(tok), **({"json": {"enabled": False}} if method == "put" else {}))
            assert r.status_code == 403, (path, r.status_code)
    assert client.get("/me/connector", headers=auth(ids["t4a"])).json()["self_enabled"]   # rien n'a été changé


def test_jeton_de_connecteur_ne_donne_rien_de_plus_qu_un_anonyme(world):
    """Balayage de toutes les routes en lecture sans paramètre : avec un jeton du connecteur, la
    réponse est un refus (403) ou exactement celle faite à un visiteur sans jeton."""
    from src.api.app import app
    client, ids, s = world
    _, t = connect(client, ids)
    seen = 0
    for path, ops in app.openapi()["paths"].items():
        if "get" not in ops or "{" in path or path.startswith("/connector/") or path == "/mcp":   # routes du connecteur
            continue
        anon = client.get(path, follow_redirects=False)
        r = client.get(path, headers=bearer(t["access_token"]), follow_redirects=False)
        assert r.status_code == 403 or r.status_code == anon.status_code, (path, anon.status_code, r.status_code)
        seen += r.status_code == 403
    assert seen > 40


def test_jeton_de_session_refuse_par_le_connecteur(world):
    client, ids, s = world
    connect(client, ids)
    r = client.get("/connector/whoami", headers=auth(ids["t4a"]))
    assert r.status_code == 401 and 'error="invalid_token"' in r.headers["www-authenticate"]
    assert whoami(client, "atc_" + "x" * 43).status_code == 401


# ---------- demande et échange ----------

def test_adresse_de_retour_et_pkce(world):
    client, ids, s = world
    allow(client, ids); opt_in(client, ids["t4a"])
    # enregistrement : https partout, http seulement en local, pas de fragment
    for bad in (["http://evil.example/cb"], ["https://ok.example/cb#frag"], [], ["javascript:alert(1)"], ["ftp://x.example/"]):
        assert client.post("/oauth/register", json={"redirect_uris": bad}).json()["error"] == "invalid_redirect_uri"
    assert client.post("/oauth/register", json={"redirect_uris": ["http://localhost:8123/cb"]}).status_code == 201
    cid = register(client)
    # client inconnu, adresse de retour non enregistrée : refus sur place, jamais de redirection
    assert ask(client, "atl_unknown").status_code == 401
    r = ask(client, cid, redirect_uri="https://evil.example/callback")
    assert r.status_code == 400 and "location" not in r.headers
    assert ask(client, cid, redirect_uri=CB + "/x").status_code == 400
    # le reste repart vers le client, au format OAuth
    for over, err in (({"code_challenge": None}, "invalid_request"), ({"code_challenge_method": "plain"}, "invalid_request"),
                      ({"response_type": "token"}, "unsupported_response_type"), ({"scope": "admin"}, "invalid_scope"),
                      ({"resource": "https://other.example/mcp"}, "invalid_target")):
        r = ask(client, cid, **over)
        q = parse_qs(urlsplit(r.headers["location"]).query)
        assert r.status_code == 302 and r.headers["location"].startswith(CB) and q["error"] == [err] and q["state"] == ["xyz"], over
    # échange : mauvais vérificateur, mauvaise adresse, mauvais client, mauvais serveur
    other = register(client, name="Other")
    for over in ({"code_verifier": "w" * 64}, {"code_verifier": "short"}, {"redirect_uri": CB + "/x"}, {"client_id": other}):
        code = code_for(client, cid, ids["t4a"])
        r = token(client, cid, code, **over)
        assert r.status_code == 400 and r.json()["error"] == "invalid_grant", over
    r = token(client, cid, code_for(client, cid, ids["t4a"]), resource="https://other.example/mcp")
    assert r.json()["error"] == "invalid_target"
    assert client.post("/oauth/token", data={"grant_type": "password"}).json()["error"] == "unsupported_grant_type"
    assert s.execute(select(ConnectorGrant)).first() is None


def test_code_a_usage_unique_et_court(world):
    client, ids, s = world
    allow(client, ids); opt_in(client, ids["t4a"])
    cid = register(client)
    code = code_for(client, cid, ids["t4a"])
    t = token(client, cid, code).json()
    assert whoami(client, t["access_token"]).status_code == 200
    # le même code une seconde fois : refusé, et la connexion qui en est née est coupée
    assert token(client, cid, code).json()["error"] == "invalid_grant"
    assert whoami(client, t["access_token"]).status_code == 401
    # code expiré
    code = code_for(client, cid, ids["t4a"])
    for req in s.execute(select(OAuthRequest)).scalars():
        req.code_expires_at = utcnow() - timedelta(seconds=1)
    s.commit()
    assert token(client, cid, code).json()["error"] == "invalid_grant"
    # demande expirée : l'écran d'accord ne la connaît plus
    h = handle_of(ask(client, cid))
    for req in s.execute(select(OAuthRequest)).scalars():
        req.expires_at = utcnow() - timedelta(seconds=1)
    s.commit()
    assert client.get(f"/me/connector/requests/{h}", headers=auth(ids["t4a"])).status_code == 404
    assert client.post(f"/me/connector/requests/{h}", json={"approve": True}, headers=auth(ids["t4a"])).status_code == 404


def test_refus_de_l_enseignant(world):
    client, ids, s = world
    allow(client, ids); opt_in(client, ids["t4a"])
    cid = register(client)
    h = handle_of(ask(client, cid))
    r = client.post(f"/me/connector/requests/{h}", json={"approve": False}, headers=auth(ids["t4a"]))
    q = parse_qs(urlsplit(r.json()["redirect"]).query)
    assert q["error"] == ["access_denied"] and q["state"] == ["xyz"] and "code" not in q
    assert client.get(f"/me/connector/requests/{h}", headers=auth(ids["t4a"])).status_code == 404


def test_renouvellement_tournant(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    ref = lambda tok, **o: client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": cid, "refresh_token": tok, **o})  # noqa: E731
    r = ref(t["refresh_token"])
    assert r.status_code == 200
    t2 = r.json()
    assert t2["access_token"] != t["access_token"] and t2["refresh_token"] != t["refresh_token"]
    assert whoami(client, t["access_token"]).status_code == 401       # l'ancien jeton d'accès ne vaut plus
    assert whoami(client, t2["access_token"]).status_code == 200
    # un jeton d'accès n'est pas un jeton de renouvellement, ni l'inverse
    assert ref(t2["access_token"]).json()["error"] == "invalid_grant"
    assert whoami(client, t2["refresh_token"]).status_code == 401
    # l'ancien jeton de renouvellement rejoué : copie volée, tout est coupé
    assert ref(t["refresh_token"]).json()["error"] == "invalid_grant"
    assert whoami(client, t2["access_token"]).status_code == 401
    assert ref(t2["refresh_token"]).json()["error"] == "invalid_grant"
    assert s.execute(select(ConnectorGrant)).scalar_one().revoked_reason == "reuse"


def test_jeton_expire_et_client_qui_rend_son_jeton(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    g = s.execute(select(ConnectorGrant)).scalar_one()
    g.access_expires_at = utcnow() - timedelta(seconds=1); s.commit()
    assert whoami(client, t["access_token"]).status_code == 401
    t2 = client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": cid, "refresh_token": t["refresh_token"]}).json()
    assert whoami(client, t2["access_token"]).status_code == 200
    assert client.post("/oauth/revoke", data={"token": t2["refresh_token"]}).status_code == 200
    assert whoami(client, t2["access_token"]).status_code == 401
    assert client.post("/oauth/revoke", data={"token": "inconnu"}).status_code == 200


def test_une_connexion_par_client(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    t2 = token(client, cid, code_for(client, cid, ids["t4a"])).json()
    assert whoami(client, t["access_token"]).status_code == 401 and whoami(client, t2["access_token"]).status_code == 200
    assert len(client.get("/me/connector", headers=auth(ids["t4a"])).json()["connections"]) == 1


# ---------- révocation ----------

def test_l_enseignant_deconnecte_un_assistant(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    gid = client.get("/me/connector", headers=auth(ids["t4a"])).json()["connections"][0]["id"]
    # un autre enseignant de la même école ne peut pas la couper
    assert client.delete(f"/me/connector/connections/{gid}", headers=auth(ids["t4b"])).status_code == 404
    assert whoami(client, t["access_token"]).status_code == 200
    r = client.delete(f"/me/connector/connections/{gid}", headers=auth(ids["t4a"]))
    assert r.status_code == 200 and r.json()["connections"] == []
    assert whoami(client, t["access_token"]).status_code == 401       # effet immédiat
    assert client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": cid,
                                             "refresh_token": t["refresh_token"]}).json()["error"] == "invalid_grant"


def test_l_enseignant_coupe_le_connecteur(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    r = client.put("/me/connector", json={"enabled": False}, headers=auth(ids["t4a"]))
    assert r.status_code == 200 and not r.json()["self_enabled"] and r.json()["connections"] == []
    assert whoami(client, t["access_token"]).status_code == 401
    # le réactiver ne ranime pas l'ancienne connexion
    opt_in(client, ids["t4a"])
    assert whoami(client, t["access_token"]).status_code == 401


def test_l_admin_it_coupe_le_connecteur_de_l_ecole(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    allow(client, ids, "a2"); opt_in(client, ids["t4x"])
    tx = token(client, cid, code_for(client, cid, ids["t4x"])).json()
    r = client.put(f"/schools/{ids['a1']}/connector", json={"enabled": False}, headers=auth(ids["it"]))
    assert r.status_code == 200 and not r.json()["enabled"] and r.json()["connections"] == []
    assert whoami(client, t["access_token"]).status_code == 401
    assert whoami(client, tx["access_token"]).status_code == 200      # l'autre école n'est pas touchée
    # réautoriser ne ranime pas la connexion coupée
    allow(client, ids)
    assert whoami(client, t["access_token"]).status_code == 401
    assert s.execute(select(ConnectorGrant).where(ConnectorGrant.user_id == ids["t4a"])).scalar_one().revoked_reason == "school_off"


def test_l_admin_it_et_la_direction_deconnectent_un_enseignant(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    rows = client.get(f"/schools/{ids['a1']}/connector", headers=auth(ids["it"])).json()
    assert rows["enabled"] and [(c["teacher"], c["client"]) for c in rows["connections"]] == [("t4a@a1.io", "Test Assistant")]
    gid = rows["connections"][0]["id"]
    assert client.delete(f"/schools/{ids['a1']}/connector/connections/{gid}", headers=auth(ids["ped"])).status_code == 200
    assert whoami(client, t["access_token"]).status_code == 401
    acts = [a for a in s.execute(select(AuditLog)).scalars() if a.action == "connector.revoke"]
    assert acts and acts[-1].details["reason"] == "school" and acts[-1].user_id == ids["ped"]


def test_compte_desactive(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    s.get(AppUser, ids["t4a"]).is_active = False; s.commit()
    assert whoami(client, t["access_token"]).status_code == 401
    assert client.post("/oauth/token", data={"grant_type": "refresh_token", "client_id": cid,
                                             "refresh_token": t["refresh_token"]}).json()["error"] == "invalid_grant"


# ---------- isolation entre écoles (invariant 7) ----------

def test_acces_croise_entre_ecoles(world):
    client, ids, s = world
    cid, t = connect(client, ids)
    s.get(School, ids["b1"]).assistant_connector_enabled = True; s.commit()
    opt_in(client, ids["tb"])
    tb = token(client, cid, code_for(client, cid, ids["tb"])).json()
    gid_a = client.get("/me/connector", headers=auth(ids["t4a"])).json()["connections"][0]["id"]
    gid_b = client.get("/me/connector", headers=auth(ids["tb"])).json()["connections"][0]["id"]
    # l'admin IT et la direction de A ne voient ni ne règlent l'école B
    for who in ("it", "ped", "ga", "lead", "t4a", "parent"):
        assert client.get(f"/schools/{ids['b1']}/connector", headers=auth(ids[who])).status_code == 403, who
        assert client.put(f"/schools/{ids['b1']}/connector", json={"enabled": False}, headers=auth(ids[who])).status_code == 403, who
    # ils ne peuvent pas couper la connexion d'un enseignant de B en passant par leur école
    assert client.delete(f"/schools/{ids['a1']}/connector/connections/{gid_b}", headers=auth(ids["it"])).status_code == 404
    assert client.delete(f"/schools/{ids['b1']}/connector/connections/{gid_b}", headers=auth(ids["it"])).status_code == 403
    # la direction de A1 ne règle pas A2 ; un enseignant, un coordinateur, le groupe ne règlent rien
    assert client.put(f"/schools/{ids['a2']}/connector", json={"enabled": True}, headers=auth(ids["ped"])).status_code == 403
    for who in ("t4a", "lead", "ga", "parent"):
        assert client.put(f"/schools/{ids['a1']}/connector", json={"enabled": False}, headers=auth(ids[who])).status_code == 403, who
        assert client.delete(f"/schools/{ids['a1']}/connector/connections/{gid_a}", headers=auth(ids[who])).status_code == 403, who
    # la liste d'une école ne montre que ses enseignants
    assert [c["teacher"] for c in client.get(f"/schools/{ids['a1']}/connector", headers=auth(ids["it"])).json()["connections"]] == ["t4a@a1.io"]
    # un enseignant ne coupe pas la connexion d'un enseignant d'une autre école
    assert client.delete(f"/me/connector/connections/{gid_b}", headers=auth(ids["t4a"])).status_code == 404
    assert whoami(client, t["access_token"]).status_code == 200 and whoami(client, tb["access_token"]).status_code == 200
    assert s.get(School, ids["b1"]).assistant_connector_enabled
