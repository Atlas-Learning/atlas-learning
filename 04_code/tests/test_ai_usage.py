"""Phase K, K0 : mesure des appels à l'IA. Chaque appel laisse une ligne (action, personne, école,
modèle, tokens, durée, statut), réussi ou non ; aucun contenu n'y entre ; la ligne survit à
l'échec de la requête ; la lecture est réservée au super admin."""
import base64
import json
import os
import tempfile

import pytest
import sqlalchemy as sa
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.imports import ai, usage
from src.imports.usage import Usage
from src.models.ai_usage import AICall
from src.models.base import Base
from src.models.measurement import School
from src.models.org import Organization
from tests.phase_d_fixtures import auth, build, teardown
from tests.test_assistant import TURN1

SECRET = "least common multiple of buses"          # ne doit jamais se retrouver dans la table
TOKENS = {"model": "claude-opus-5-5", "input_tokens": 1000, "output_tokens": 500, "cache_read_tokens": 0,
          "cache_write_tokens": 0}


class UsageFake(ai.FakeImportClient):
    """Faux client qui, comme le vrai, expose les tokens du dernier appel ; peut échouer après."""

    model = "claude-opus-5-5"
    provider = "anthropic"

    def __init__(self, response, tokens=None, fail=None):
        super().__init__(response)
        self._tokens, self._fail, self.last_usage = tokens, fail, None

    def _after(self):
        self.last_usage = self._tokens
        if self._fail is not None:
            raise self._fail

    def structured(self, **kw):
        out = super().structured(**kw)
        self._after()
        return out

    def propose(self, **kw):
        out = super().propose(**kw)
        self._after()
        return out


def _rows(s):
    return list(s.execute(select(AICall).order_by(AICall.created_at)).scalars())


def _thread(client, ids):
    r = client.post("/assistant/threads", json={"school_id": str(ids["a1"]), "subject": "MATH",
                                                "classroom_id": str(ids["c4a"])}, headers=auth(ids["t4a"]))
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_assistant_request_leaves_one_row_without_any_content():
    client, ids, s = build()
    ai.set_client(UsageFake(json.dumps(TURN1), TOKENS))
    try:
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        tid = _thread(client, ids)
        r = client.post(f"/assistant/threads/{tid}/messages", json={"text": f"three questions on {SECRET}"},
                        headers=auth(ids["t4a"]))
        assert r.status_code == 200, r.text
        (row,) = _rows(s)
        assert (row.action, row.status) == ("assistant_request", "ok")
        assert (row.user_id, row.school_id, row.organization_id) == (ids["t4a"], ids["a1"], ids["org_a"])
        assert (row.model, row.served_model) == ("claude-opus-5-5", "claude-opus-5-5")
        assert (row.input_tokens, row.output_tokens, row.attachments) == (1000, 500, 0)
        assert row.duration_ms >= 0 and row.provider == "anthropic"
        # aucun contenu : ni la demande, ni la réponse du modèle
        stored = " ".join(str(getattr(row, c.name)) for c in AICall.__table__.columns)
        assert SECRET not in stored and "bar is shaded" not in stored
        # une demande manuscrite : une pièce jointe comptée, rien d'autre
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 32).decode()
        r2 = client.post(f"/assistant/threads/{tid}/messages", json={"text": "", "via": "handwritten",
                                                                     "handwriting_png_base64": png}, headers=auth(ids["t4a"]))
        assert r2.status_code == 200, r2.text
        assert [x.attachments for x in _rows(s)] == [0, 1]
    finally:
        ai.set_client(None)
        teardown()


@pytest.mark.parametrize("kind,status", [("empty", "empty"), ("refused", "refused"), ("truncated", "truncated"),
                                         (None, "error")])
def test_a_failed_call_is_counted_with_its_reason(kind, status):
    client, ids, s = build()
    ai.set_client(UsageFake("{}", TOKENS, fail=ai.ImportAIError("échec", kind)))
    try:
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        tid = _thread(client, ids)
        r = client.post(f"/assistant/threads/{tid}/messages", json={"text": "x"}, headers=auth(ids["t4a"]))
        assert r.status_code == 422
        (row,) = _rows(s)
        assert (row.action, row.status, row.input_tokens) == ("assistant_request", status, 1000)
    finally:
        ai.set_client(None)
        teardown()


def test_document_read_and_staff_calls_carry_their_action():
    client, ids, s = build()
    doc = {"exercises": [dict(TURN1["exercises"][1], source_language="en", page=1)]}
    ai.set_client(UsageFake(json.dumps(doc), TOKENS))
    try:
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        body = {"school_id": str(ids["a1"]), "subject": "MATH", "filename": "sheet.txt",
                "data_base64": base64.b64encode(b"Which fraction equals 1/2?").decode()}
        r = client.post("/doc-imports", json=body, headers=auth(ids["t4a"]))
        assert r.status_code == 201, r.text
        # un dépôt structuré (CSV) ne passe par aucune IA : aucune ligne de plus
        csv = dict(body, filename="sheet.csv", data_base64=base64.b64encode(b"stem,answer\nWhat is 2+2?,4\n").decode())
        assert client.post("/doc-imports", json=csv, headers=auth(ids["t4a"])).status_code == 201
        # appel du staff Atlas : mesuré, sans école
        ai.get_client(s, Usage(action="propose_questions", user_id=ids["sup"])).propose(instruction="x")
        # action inconnue : rangée sous « other », jamais refusée
        ai.get_client(s, Usage(action="surprise")).propose(instruction="x")
        s.commit()
        rows = _rows(s)
        assert [x.action for x in rows] == ["doc_read", "propose_questions", "other"]
        assert rows[0].school_id == ids["a1"] and rows[0].user_id == ids["t4a"]
        assert rows[1].school_id is None and rows[1].user_id == ids["sup"]
    finally:
        ai.set_client(None)
        teardown()


def test_usage_is_read_by_the_super_admin_only_with_cost_per_action():
    client, ids, s = build()
    ai.set_client(UsageFake(json.dumps(TURN1), TOKENS))
    try:
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        tid = _thread(client, ids)
        for _ in range(2):
            assert client.post(f"/assistant/threads/{tid}/messages", json={"text": "x"},
                               headers=auth(ids["t4a"])).status_code == 200
        ai.set_client(UsageFake("{}", TOKENS, fail=ai.ImportAIError("vide", "empty")))
        assert client.post(f"/assistant/threads/{tid}/messages", json={"text": "x"},
                           headers=auth(ids["t4a"])).status_code == 422
        for who in ("t4a", "t4x", "lead", "ped", "it", "ga", "lead_b", "parent"):
            assert client.get("/super/ai/usage", headers=auth(ids[who])).status_code == 403, who
        assert client.get("/super/ai/usage").status_code == 401
        out = client.get("/super/ai/usage?days=7", headers=auth(ids["sup"])).json()
        assert out["days"] == 7 and out["by_status"] == {"ok": 2, "empty": 1} and out["teachers"] == 1
        (a,) = out["by_action"]
        assert (a["action"], a["calls"], a["ok"], a["failed"]) == ("assistant_request", 3, 2, 1)
        assert (a["input_tokens"], a["output_tokens"]) == (3000, 1500)
        assert (a["avg_input_tokens"], a["avg_output_tokens"]) == (1000, 500)
        # 1 000 tokens d'entrée à 4 $ et 500 de sortie à 20 $ par million = 0,014 $ par appel ;
        # l'appel en échec est payé aussi, et pèse sur le coût moyen d'un appel réussi.
        assert a["cost_usd"] == pytest.approx(0.042) and a["avg_cost_usd"] == pytest.approx(0.021)
        assert out["by_model"][0]["model"] == "claude-opus-5-5"
        assert out["by_school"][0]["label"] == "A1" and out["by_school"][0]["calls"] == 3
        assert out["by_user"][0]["id"] == str(ids["t4a"]) and out["by_user"][0]["label"]
    finally:
        ai.set_client(None)
        teardown()


def test_cost_estimate_and_price_overrides(monkeypatch):
    assert usage.cost_usd("claude-opus-5-5", input_tokens=1_000_000) == pytest.approx(4.0)
    assert usage.cost_usd("claude-opus-5-5", output_tokens=1_000_000) == pytest.approx(20.0)
    assert usage.cost_usd("claude-opus-5-5", cache_read_tokens=1_000_000) == pytest.approx(0.20)
    assert usage.cost_usd("claude-opus-5-5", cache_write_tokens=1_000_000) == pytest.approx(5.0)
    assert usage.cost_usd("unknown-model", input_tokens=10) is None and usage.cost_usd(None) is None
    monkeypatch.setenv("ATLAS_AI_PRICES", json.dumps({"unknown-model": [1, 2]}))
    assert usage.cost_usd("unknown-model", input_tokens=1_000_000, output_tokens=1_000_000) == pytest.approx(3.0)
    monkeypatch.setenv("ATLAS_AI_PRICES", "not json")
    assert usage.cost_usd("claude-opus-5-5", input_tokens=1_000_000) == pytest.approx(4.0)   # barème par défaut gardé


def test_a_call_without_token_counts_is_neither_priced_nor_unpriced():
    client, ids, s = build()
    ai.set_client(ai.FakeImportClient(json.dumps({"items": []})))          # IA simulée : pas de tokens
    try:
        ai.get_client(s, Usage(action="propose_questions", user_id=ids["sup"])).propose(instruction="x")
        s.commit()
        (row,) = _rows(s)
        assert row.input_tokens is None and (row.model, row.provider) == ("fake-import-model", "fake")
        tot = client.get("/super/ai/usage", headers=auth(ids["sup"])).json()["total"]
        # coût inconnu, pas nul : l'écran affiche un tiret
        assert (tot["calls"], tot["cost_usd"], tot["avg_cost_usd"], tot["unpriced_calls"]) == (1, None, None, 0)
        assert tot["avg_input_tokens"] is None
    finally:
        ai.set_client(None)
        teardown()


def test_the_row_survives_the_rollback_of_the_calling_request():
    """Sur une vraie base (pas la connexion unique des tests), la ligne est écrite à part : un appel
    réussi dont la suite échoue, ou un appel en échec, reste compté après l'annulation."""
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp.close()
    engine = sa.create_engine(f"sqlite:///{tmp.name}")
    try:
        Base.metadata.create_all(engine)
        with Session(bind=engine) as s:
            org = Organization(name="Org")
            s.add(org)
            s.flush()
            sch = School(name="S", organization_id=org.id)
            s.add(sch)
            s.commit()
            sid, oid = sch.id, org.id
        with Session(bind=engine) as s:
            ctx = Usage(action="doc_read", school_id=sid)
            assert usage.metered(UsageFake("{}", TOKENS), s, ctx).structured(system="", content=[], schema={}) == "{}"
            with pytest.raises(ai.ImportAIError):
                usage.metered(UsageFake("{}", TOKENS, fail=ai.ImportAIError("vide", "empty")), s, ctx).structured(
                    system="", content=[{"type": "document"}, {"type": "text", "text": "x"}], schema={})
            s.rollback()                                                # la requête échoue : rien n'est validé
        with Session(bind=engine) as s:
            rows = _rows(s)
            assert [(r.status, r.attachments, r.organization_id) for r in rows] == [("ok", 0, oid), ("empty", 1, oid)]
    finally:
        engine.dispose()
        os.unlink(tmp.name)


def test_metering_never_breaks_the_call():
    """Une mesure impossible (table absente) ne fait pas échouer l'appel à l'IA."""
    engine = sa.create_engine("sqlite://")                              # base vide : pas de table ai_call
    with Session(bind=engine) as s:
        fake = UsageFake('{"ok": 1}', TOKENS)
        assert usage.metered(fake, s, Usage(action="doc_read")).structured(system="", content=[], schema={}) == '{"ok": 1}'
        s.rollback()
    usage.record(None, Usage(), status="ok", duration_ms=1, model="m")   # sans session : ignoré
    engine.dispose()
