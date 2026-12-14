"""Phase I, I6 : assistant d'exercices de l'enseignant. Conversation écrite (demande tapée, dictée
ou manuscrite), brouillon relu et publié via la chaîne de dépôt, figures par paramètres, réglage de
l'admin IT, aucune donnée d'élève envoyée, isolation."""
import base64
import json
import uuid

from src.imports import ai
from src.imports import assistant as asst
from src.models.item import Item
from src.models.measurement import School
from tests.phase_d_fixtures import auth, build, teardown

TURN1 = {"reply": "Here are 2 questions on equivalent fractions.", "exercises": [
    {"stem_en": "What fraction of the bar is shaded?", "stem_ar": "ما الكسر المظلل من الشريط؟", "options": ["3/4", "1/4", "4/3"],
     "options_ar": ["3/4", "1/4", "4/3"], "answer": "3/4", "answer_format": "MCQ", "competency_code": "M.G4.EQ",
     "figure": '{"kind": "fraction_bar", "a": 3, "b": 4}', "figure_box": [], "figure_alt_en": "", "figure_alt_ar": ""},
    {"stem_en": "Which fraction equals 1/2?", "stem_ar": "أي كسر يساوي 1/2؟", "options": ["2/4", "1/3", "2/3"],
     "options_ar": ["2/4", "1/3", "2/3"], "answer": "2/4", "answer_format": "MCQ", "competency_code": "M.G4.EQ",
     "figure": '{"kind": "dragon", "size": 9}', "figure_box": [], "figure_alt_en": "", "figure_alt_ar": ""},
]}


def _start(client, ids, who="t4a"):
    return client.post("/assistant/threads", json={"school_id": str(ids["a1"]), "subject": "MATH",
                                                   "classroom_id": str(ids["c4a"])}, headers=auth(ids[who]))


def test_figure_specs_are_drawn_by_code_and_invalid_ones_dropped():
    reply, ex = asst.parse(json.dumps(TURN1))
    assert reply.startswith("Here are")
    assert ex[0]["generated_figure"] and ex[0]["figure"]["svg"].startswith("<svg") and "شريط" in ex[0]["figure_alt_ar"]
    assert not ex[1]["generated_figure"] and ex[1]["figure"] is None          # générateur inconnu : pas d'image
    assert asst._figure('{"kind": "points", "p": [0, 0], "q": [9, 9]}') is None  # hors du repère
    assert asst._figure("not json") is None


def test_conversation_builds_a_draft_published_through_the_import_pipeline():
    client, ids, s = build()
    fake = ai.FakeImportClient(json.dumps(TURN1))
    ai.set_client(fake)
    try:
        th = _start(client, ids)
        assert th.status_code == 201, th.text
        tid = th.json()["id"]
        r = client.post(f"/assistant/threads/{tid}/messages", json={"text": "2 questions on equivalent fractions"},
                        headers=auth(ids["t4a"]))
        assert r.status_code == 409 and not fake.calls                     # IA désactivée par l'admin IT
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        r = client.post(f"/assistant/threads/{tid}/messages",
                        json={"text": "2 questions on equivalent fractions, one with a bar", "via": "dictated"},
                        headers=auth(ids["t4a"]))
        assert r.status_code == 200, r.text
        out = r.json()
        assert [m["role"] for m in out["messages"]] == ["teacher", "assistant"] and out["messages"][0]["via"] == "dictated"
        assert out["draft"]["summary"]["total"] == 2
        sent = json.dumps(fake.calls[-1]["content"])
        assert "M.G4.EQ" in sent and "4A-" not in sent and "Class: 4A" in sent      # compétences, jamais d'élève
        # second tour : manuscrit ; la conversation et le brouillon sont renvoyés
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 32).decode()
        r2 = client.post(f"/assistant/threads/{tid}/messages", json={"text": "", "via": "handwritten",
                                                                     "handwriting_png_base64": png}, headers=auth(ids["t4a"]))
        assert r2.status_code == 200
        blocks = fake.calls[-1]["content"]
        assert blocks[0]["type"] == "image" and "handwritten" in blocks[-1]["text"]
        assert "equivalent fractions, one with a bar" in blocks[-1]["text"] and "Current draft" in blocks[-1]["text"]
        imp_id = r2.json()["draft"]["id"]
        assert imp_id == out["draft"]["id"]                                 # même brouillon, mis à jour
        pub = client.post(f"/doc-imports/{imp_id}/publish", json={"share_scope": "private"}, headers=auth(ids["t4a"]))
        assert pub.status_code == 200, pub.text
        items = [s.get(Item, uuid.UUID(i)) for i in pub.json()["created"]]
        bar = next(it for it in items if "bar" in it.content_en["stem"])
        assert bar.content_en["figure"]["svg"].startswith("<svg") and bar.content_ar["figure"]["alt"]
        assert bar.provenance["created_via"] == "import"
        # après publication, un nouveau tour ouvre un nouveau brouillon
        r3 = client.post(f"/assistant/threads/{tid}/messages", json={"text": "two more"}, headers=auth(ids["t4a"]))
        assert r3.json()["draft"]["id"] != imp_id
    finally:
        ai.set_client(None)
        teardown()


def test_access_and_limits():
    client, ids, s = build()
    ai.set_client(ai.FakeImportClient(json.dumps(TURN1)))
    try:
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        assert _start(client, ids, who="t4x").status_code == 403             # autre école du groupe
        assert _start(client, ids, who="lead_b").status_code == 403          # autre organisation
        tid = _start(client, ids).json()["id"]
        for who in ("t4b", "t4x", "lead_b"):
            assert client.get(f"/assistant/threads/{tid}", headers=auth(ids[who])).status_code == 404
            assert client.post(f"/assistant/threads/{tid}/messages", json={"text": "x"},
                               headers=auth(ids[who])).status_code == 404
        assert tid not in {t["id"] for t in client.get("/assistant/threads", headers=auth(ids["t4b"])).json()["threads"]}
        assert client.post(f"/assistant/threads/{tid}/messages", json={"text": "  "},
                           headers=auth(ids["t4a"])).status_code == 400
        csv = base64.b64encode(b"stem,answer\nWhat is 2+2?,4\n").decode()
        assert client.post(f"/assistant/threads/{tid}/messages", json={"text": "x", "attachment_name": "a.csv",
                                                                       "attachment_base64": csv},
                           headers=auth(ids["t4a"])).status_code == 400   # CSV : passer par l'import
        bad = client.post("/assistant/threads", json={"school_id": str(ids["a1"]), "classroom_id": str(ids["c4x"])},
                          headers=auth(ids["t4a"]))
        assert bad.status_code == 400                                       # classe d'une autre école
    finally:
        ai.set_client(None)
        teardown()


def test_dev_fake_ai_needs_both_flags(monkeypatch):
    """L'IA simulée du parcours navigateur ne s'active jamais sans le mode développement."""
    monkeypatch.setenv("ATLAS_FAKE_AI", "1")
    monkeypatch.delenv("OIDC_DEV_LOGIN", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert not ai._dev_fake()
    monkeypatch.setenv("OIDC_DEV_LOGIN", "1")
    assert ai._dev_fake() and isinstance(ai.get_client().inner, ai.DevFakeClient)   # K0 : enveloppé par le compteur
    reply, ex = asst.parse(ai.DevFakeClient().structured(system="", content=[], schema=asst.schema()))
    assert reply.startswith("(demo)") and ex[0]["generated_figure"]
