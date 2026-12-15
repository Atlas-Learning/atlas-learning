"""Phase J, J2 : point d'entrée MCP et outils de préparation (classes, compétences, brouillon).

Ce qui doit tenir : aucun appel à un modèle sur tout le parcours ; un exercice incomplet revient
avec une erreur par champ ; le brouillon apparaît dans les dépôts de l'enseignant ; aucune donnée
d'élève ne sort ; une classe ou un brouillon d'un autre n'existe pas pour l'assistant."""
import json

import pytest
from sqlalchemy import select

from src.imports import ai
from src.llm import client as llm
from src.models.ai_usage import AICall
from src.models.audit import AuditLog
from src.models.doc_import import DocImport
from src.models.measurement import School, Student
from src.rbac import connector as cx
from tests.phase_d_fixtures import auth
from tests.test_connector import (allow, bearer, code_for, connect, opt_in, register, token, world)  # noqa: F401

CALLS = []


@pytest.fixture()
def no_ai(monkeypatch):
    """Piège tout chemin vers un modèle : la moindre tentative est notée et échoue."""
    CALLS.clear()

    def trap(name):
        def boom(*a, **k):
            CALLS.append(name)
            raise AssertionError(f"appel à un modèle : {name}")
        return boom
    for key in ("ANTHROPIC_API_KEY", "GROQ_API_KEY", "ATLAS_FAKE_AI"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setattr(ai, "get_client", trap("ai.get_client"))
    monkeypatch.setattr(ai.AnthropicImportClient, "structured", trap("ai.structured"), raising=False)
    monkeypatch.setattr(ai.FakeImportClient, "structured", trap("ai.fake"), raising=False)
    monkeypatch.setattr(llm.GroqClient, "complete_json", trap("llm.groq"))
    monkeypatch.setattr(llm.FakeLLMClient, "complete_json", trap("llm.fake"))
    return CALLS


def rpc(client, tok, method, params=None, rid=1, headers=None):
    body = {"jsonrpc": "2.0", "id": rid, "method": method}
    if params is not None:
        body["params"] = params
    return client.post("/mcp", json=body, headers={**bearer(tok), **(headers or {})})


def call(client, tok, name, args=None):
    """Appel d'outil : rend (données, erreur). Vérifie au passage la forme MCP du résultat."""
    r = rpc(client, tok, "tools/call", {"name": name, "arguments": args or {}})
    assert r.status_code == 200, r.text
    res = r.json()["result"]
    assert res["content"][0]["type"] == "text"
    if res["isError"]:
        assert "structuredContent" not in res
        return None, res["content"][0]["text"]
    assert json.loads(res["content"][0]["text"]) == res["structuredContent"]
    return res["structuredContent"], None


EXERCISES = [
    {"question": "Which fraction is equivalent to 1/2?", "answer": "2/4", "answer_format": "MCQ",
     "options": ["2/4", "1/3", "3/5"], "competency_code": "M.G4.EQ", "question_ar": "أي كسر يكافئ 1/2؟"},
    {"question": "What is 3 + 4?", "answer": "8", "answer_format": "NUMERIC", "competency_code": "M.G4.ADD"},
    {"question": "Which number is a factor of 12?", "answer": "5", "answer_format": "MCQ", "options": ["3", "7"],
     "competency_code": "M.G4.FAC"},
    {"question": "List two factors of 10.", "answer": "", "answer_format": "SHORT", "competency_code": "M.G4.FAC"},
    {"question": "Name the capital of France.", "answer": "Paris", "answer_format": "SHORT", "competency_code": "M.G9.NOPE"},
    {"question": "Which fraction is equivalent to 1/2?", "answer": "2/4", "answer_format": "MCQ", "options": ["2/4", "1/5"],
     "competency_code": "M.G4.EQ"},
]


def by_key(draft):
    return {e["key"]: e for e in draft["exercises"]}


def codes(ex, kind="errors"):
    return {(x["field"], x["code"]) for x in ex[kind]}


# ---------- transport et cycle de vie ----------

def test_transport_sans_etat(world):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    r = rpc(client, tok, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "x", "version": "1"}})
    res = r.json()["result"]
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/json") and "mcp-session-id" not in r.headers
    assert res["protocolVersion"] == "2025-06-18" and res["capabilities"] == {"tools": {"listChanged": False}}
    assert res["serverInfo"]["name"] == "atlas-learning" and "No student" in res["instructions"]
    assert rpc(client, tok, "initialize", {"protocolVersion": "1999-01-01"}).json()["result"]["protocolVersion"] == "2025-11-25"
    assert rpc(client, tok, "ping").json() == {"jsonrpc": "2.0", "id": 1, "result": {}}
    # notification et réponse du client : acceptées, sans corps
    for body in ({"jsonrpc": "2.0", "method": "notifications/initialized"}, {"jsonrpc": "2.0", "id": 7, "result": {}}):
        r = client.post("/mcp", json=body, headers=bearer(tok))
        assert r.status_code == 202 and r.content == b""
    tools = rpc(client, tok, "tools/list").json()["result"]["tools"]
    assert [x["name"] for x in tools] == ["list_classes", "list_skills", "submit_draft", "assign_draft", "get_assignment",
                                          "cancel_assignment", "list_assignments", "get_results_summary", "get_draft", "update_draft"]
    assert all(x["inputSchema"]["type"] == "object" and x["description"] and x["title"] for x in tools)
    assert [x["annotations"]["readOnlyHint"] for x in tools] == [True, True, False, False, True, False, True, True, True, False]
    # pas de flux, pas de session
    for m in (client.get, client.delete):
        r = m("/mcp", headers=bearer(tok))
        assert r.status_code == 405 and r.headers["allow"] == "POST"
    # erreurs de protocole
    assert rpc(client, tok, "resources/list").json()["error"]["code"] == -32601
    assert rpc(client, tok, "tools/call", {"name": "delete_everything", "arguments": {}}).json()["error"]["code"] == -32602
    assert rpc(client, tok, "tools/call", {"name": "list_classes", "arguments": []}).json()["error"]["code"] == -32602
    assert client.post("/mcp", content=b"{not json", headers=bearer(tok)).json()["error"]["code"] == -32700
    assert client.post("/mcp", json=[{"jsonrpc": "2.0", "id": 1, "method": "ping"}], headers=bearer(tok)).status_code == 400
    assert client.post("/mcp", json={"id": 1, "method": "ping"}, headers=bearer(tok)).status_code == 400


def test_en_tetes_origine_et_version(world):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    assert rpc(client, tok, "ping", headers={"Origin": "https://evil.example"}).status_code == 403
    assert rpc(client, tok, "ping", headers={"Origin": "https://app.atlas.test"}).status_code == 200
    assert rpc(client, tok, "ping", headers={"MCP-Protocol-Version": "2025-11-25"}).status_code == 200
    assert rpc(client, tok, "ping", headers={"MCP-Protocol-Version": "2020-01-01"}).status_code == 400


def test_jeton_obligatoire_et_revocable(world):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    r = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"})
    assert r.status_code == 401 and "resource_metadata=" in r.headers["www-authenticate"]
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers=auth(ids["t4a"])).status_code == 401
    assert client.get("/mcp").status_code == 401
    assert rpc(client, tok, "ping").status_code == 200
    # l'admin IT coupe le connecteur : refus dès la requête suivante
    client.put(f"/schools/{ids['a1']}/connector", json={"enabled": False}, headers=auth(ids["it"]))
    assert rpc(client, tok, "tools/call", {"name": "list_classes", "arguments": {}}).status_code == 401


def test_droit_exercises_requis(world):
    client, ids, s = world
    allow(client, ids); opt_in(client, ids["t4a"])
    cid = register(client)
    t = token(client, cid, code_for(client, cid, ids["t4a"], scope="results")).json()
    assert t["scope"] == "results"
    assert rpc(client, t["access_token"], "tools/list").status_code == 200
    r = rpc(client, t["access_token"], "tools/call", {"name": "list_classes", "arguments": {}})
    assert r.status_code == 403 and 'error="insufficient_scope"' in r.headers["www-authenticate"]


# ---------- outils ----------

def test_classes_et_competences_sans_eleve(world, no_ai):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    data, err = call(client, tok, "list_classes")
    assert err is None and list(data) == ["classes"] and len(data["classes"]) == 1
    cls = data["classes"][0]
    assert set(cls) == {"class_id", "name", "grade", "subject", "subject_name"}
    assert (cls["class_id"], cls["name"], cls["grade"], cls["subject"]) == (str(ids["c4a"]), "4A", 4, "MATH")
    data, err = call(client, tok, "list_skills", {"class_id": cls["class_id"]})
    assert set(data) == {"class_id", "subject", "subject_name", "grade", "skills", "exercise_format"}
    assert all(set(k) == {"code", "label", "grade"} for k in data["skills"])
    assert {k["code"] for k in data["skills"]} == {"M.G3.R", "M.G4.EQ", "M.G4.ADD", "M.G4.FAC"}
    assert data["exercise_format"]["answer_formats"] == ["MCQ", "NUMERIC", "SHORT"]
    # classe d'un collègue de la même école, d'une autre école, inconnue, mal formée : même refus
    for other in (ids["c4b"], ids["c4x"], ids["c4z"], "00000000-0000-0000-0000-000000000000", "nope"):
        data, err = call(client, tok, "list_skills", {"class_id": str(other)})
        assert data is None and ("Unknown class_id" in err or "not a valid id" in err), other
    assert no_ai == []


def test_brouillon_erreurs_par_champ(world, no_ai):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    draft, err = call(client, tok, "submit_draft", {"class_id": str(ids["c4a"]), "title": "Fractions, week 3", "exercises": EXERCISES})
    assert err is None
    assert set(draft) == {"draft_id", "title", "subject", "status", "review_url", "summary", "exercises", "next"}
    assert draft["title"] == "Fractions, week 3" and draft["status"] == "ready" and draft["subject"] == "MATH"
    assert draft["review_url"] == f"https://app.atlas.test/teacher/imports/{draft['draft_id']}"
    assert draft["summary"] == {"total": 6, "ready": 1, "with_errors": 4, "left_out": 1}
    ex = by_key(draft)
    assert all(set(e) == {"key", "question", "question_ar", "answer", "answer_format", "options", "options_ar",
                          "competency_code", "included", "ready", "errors", "warnings"} for e in ex.values())
    assert all(set(x) == {"field", "code", "message"} for e in ex.values() for x in e["errors"] + e["warnings"])
    assert ex[0]["ready"] and ex[0]["errors"] == [] and ex[0]["competency_code"] == "M.G4.EQ" and ex[0]["warnings"] == []
    assert codes(ex[1]) == {("answer", "answer_computed")} and "7" in ex[1]["errors"][0]["message"]   # Atlas signale, ne corrige pas
    assert ex[1]["answer"] == "8"
    assert codes(ex[2]) == {("answer", "mcq_answer_in_options")}
    assert codes(ex[3]) == {("answer", "required")}
    assert codes(ex[4]) == {("competency_code", "unknown_skill")} and ex[4]["competency_code"] == ""
    assert ex[5]["errors"] == [] and not ex[5]["included"] and not ex[5]["ready"] and ("question", "duplicate") in codes(ex[5], "warnings")
    assert ("question_ar", "arabic_missing") in codes(ex[1], "warnings")
    # le brouillon est dans les dépôts de l'enseignant, tel quel
    imp = s.get(DocImport, __import__("uuid").UUID(draft["draft_id"]))
    assert imp.method == "connector" and imp.uploaded_by == ids["t4a"] and imp.school_id == ids["a1"] and imp.source is None
    listed = client.get("/doc-imports", headers=auth(ids["t4a"])).json()["imports"]
    assert [(i["id"], i["filename"], i["method"]) for i in listed] == [(draft["draft_id"], "Fractions, week 3", "connector")]
    assert client.get(f"/doc-imports/{draft['draft_id']}", headers=auth(ids["t4a"])).json()["summary"]["total"] == 6
    log = [a for a in s.execute(select(AuditLog)).scalars() if a.action == "doc_import.connector"]
    assert len(log) == 1 and log[0].details["client"] == "Test Assistant" and log[0].user_id == ids["t4a"]
    # refus d'entrée
    for args in ({"class_id": str(ids["c4a"]), "title": "x", "exercises": []}, {"class_id": str(ids["c4a"]), "title": "x", "exercises": "no"},
                 {"class_id": str(ids["c4a"]), "title": "x", "exercises": [{"question": "q", "answer": "a"}] * 61},
                 {"class_id": str(ids["c4a"]), "title": "x", "exercises": ["text"]},
                 {"class_id": str(ids["c4b"]), "title": "x", "exercises": EXERCISES[:1]}):
        data, err = call(client, tok, "submit_draft", args)
        assert data is None and err
    assert len(s.execute(select(DocImport)).scalars().all()) == 1
    assert no_ai == [] and s.execute(select(AICall)).first() is None


def test_corriger_un_brouillon(world, no_ai):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    draft, _ = call(client, tok, "submit_draft", {"class_id": str(ids["c4a"]), "title": "T", "exercises": EXERCISES})
    did = draft["draft_id"]
    fixed, err = call(client, tok, "update_draft", {"draft_id": did, "changes": [
        {"key": 1, "answer": "7"}, {"key": 2, "options": ["3", "7", "5"], "answer": "3"},
        {"key": 3, "answer": "2 and 5"}, {"key": 4, "included": False}]})
    assert err is None and fixed["summary"] == {"total": 6, "ready": 4, "with_errors": 1, "left_out": 2}
    ex = by_key(fixed)
    assert ex[1]["ready"] and ex[2]["ready"] and ex[3]["ready"] and not ex[4]["included"]
    again, _ = call(client, tok, "get_draft", {"draft_id": did})
    assert again == fixed
    # refus : clé inconnue, champ inconnu, compétence inventée, format inconnu ; rien n'est changé
    for changes in ([{"key": 99, "answer": "1"}], [{"key": 1, "student": "x"}], [{"key": 1, "competency_code": "M.NEW.SKILL"}],
                    [{"key": 1, "answer_format": "ESSAY"}], [], "no"):
        data, err = call(client, tok, "update_draft", {"draft_id": did, "changes": changes})
        assert data is None and err, changes
    assert call(client, tok, "get_draft", {"draft_id": did})[0] == fixed
    # l'enseignant publie dans Atlas : le brouillon est clos pour l'assistant
    r = client.post(f"/doc-imports/{did}/publish", json={"share_scope": "private"}, headers=auth(ids["t4a"]))
    assert r.status_code == 200, r.text
    closed, _ = call(client, tok, "get_draft", {"draft_id": did})
    assert closed["status"] != "ready" and "closed" in closed["next"]
    data, err = call(client, tok, "update_draft", {"draft_id": did, "changes": [{"key": 1, "answer": "9"}]})
    assert data is None and "closed" in err
    assert no_ai == [] and s.execute(select(AICall)).first() is None


def test_acces_croise(world, no_ai):
    client, ids, s = world
    cid, t = connect(client, ids)
    s.get(School, ids["b1"]).assistant_connector_enabled = True; s.commit()
    opt_in(client, ids["tb"])
    tb = token(client, cid, code_for(client, cid, ids["tb"])).json()["access_token"]
    allow(client, ids, "a1"); opt_in(client, ids["t4b"])
    t4b = token(client, cid, code_for(client, cid, ids["t4b"])).json()["access_token"]
    mine, _ = call(client, t["access_token"], "submit_draft", {"class_id": str(ids["c4a"]), "title": "A", "exercises": EXERCISES[:1]})
    # un autre enseignant (autre école, ou même école) ne lit ni ne change ce brouillon
    for other in (tb, t4b):
        assert call(client, other, "get_draft", {"draft_id": mine["draft_id"]}) == (None, "Unknown draft_id. Use the draft_id returned by submit_draft.")
        data, err = call(client, other, "update_draft", {"draft_id": mine["draft_id"], "changes": [{"key": 0, "answer": "x"}]})
        assert data is None and "Unknown draft_id" in err
    assert [c["class_id"] for c in call(client, tb, "list_classes")[0]["classes"]] == [str(ids["c4z"])]
    assert call(client, tb, "submit_draft", {"class_id": str(ids["c4a"]), "title": "x", "exercises": EXERCISES[:1]})[0] is None
    # un dépôt de l'enseignant qui ne vient pas d'un assistant n'est pas exposé
    r = client.post("/doc-imports", headers=auth(ids["t4a"]), data={"subject": "MATH", "school_id": str(ids["a1"])},
                    files={"file": ("x.csv", b"stem,answer\nWhat is 2 + 2?,4\n", "text/csv")})
    if r.status_code == 201:
        assert call(client, t["access_token"], "get_draft", {"draft_id": r.json()["id"]})[0] is None
    # école coupée entre-temps : le brouillon n'est plus joignable par l'assistant
    client.put(f"/schools/{ids['a1']}/connector", json={"enabled": False}, headers=auth(ids["it"]))
    assert rpc(client, t["access_token"], "tools/call", {"name": "get_draft", "arguments": {"draft_id": mine["draft_id"]}}).status_code == 401
    assert no_ai == []


def test_aucune_donnee_d_eleve_ne_sort(world, no_ai):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    out = [rpc(client, tok, "initialize", {"protocolVersion": "2025-11-25"}).text, rpc(client, tok, "tools/list").text]
    for name, args in (("list_classes", {}), ("list_skills", {"class_id": str(ids["c4a"]), "all_grades": True}),
                       ("submit_draft", {"class_id": str(ids["c4a"]), "title": "T", "exercises": EXERCISES})):
        r = rpc(client, tok, "tools/call", {"name": name, "arguments": args})
        out.append(r.text)
    blob = "\n".join(out)
    for st in s.execute(select(Student)).scalars():
        assert str(st.id) not in blob and (st.external_ref or "§") not in blob
    for word in ("student_id", "students\"", "roster", "ability", "elo", "email"):
        assert word not in blob, word
    assert no_ai == []
