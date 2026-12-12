"""Clé d'API d'IA saisie par le super admin : chiffrée au repos, jamais renvoyée, vérifiée
auprès du fournisseur, prioritaire sur l'environnement ; personne d'autre n'y touche."""
import json

from sqlalchemy import select, text

from src.imports import ai as ai_mod
from src.imports import credentials as cred
from src.models.ai_credential import AICredential
from src.models.audit import AuditLog
from tests.phase_d_fixtures import auth, build, teardown

KEY = "sk-ant-api03-test-0123456789abcdefWXYZ"


def test_only_super_admin_and_key_never_leaves_the_server(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    client, ids, s = build()
    cred.set_checker(lambda k: ("valid", None))
    try:
        for who in ("t4a", "ped", "lead", "it", "ga", "parent"):
            assert client.get("/super/ai", headers=auth(ids[who])).status_code == 403, who
            assert client.put("/super/ai", json={"api_key": KEY}, headers=auth(ids[who])).status_code == 403, who
        h = auth(ids["sup"])
        st = client.get("/super/ai", headers=h).json()
        assert st["key"] is None and st["active_source"] is None
        assert client.get("/super/imports/capabilities", headers=h).json()["ai_available"] is False
        assert client.put("/super/ai", json={"api_key": "short"}, headers=h).status_code == 400
        assert client.put("/super/ai", json={"api_key": KEY, "provider": "other"}, headers=h).status_code == 400
        r = client.put("/super/ai", json={"api_key": KEY, "model": "claude-opus-5-5"}, headers=h)
        assert r.status_code == 200
        body = r.text
        assert KEY not in body and "0123456789abcdef" not in body                 # jamais renvoyée
        st = r.json()
        assert st["key"]["hint"] == "…WXYZ" and st["key"]["status"] == "valid" and st["active_source"] == "ui"
        # chiffrée en base, absente du journal
        raw = s.execute(text("SELECT key_encrypted FROM ai_credential")).scalar_one()
        assert KEY not in raw and cred.decrypt(raw) == KEY
        logs = json.dumps([d for (d,) in s.execute(select(AuditLog.details).where(AuditLog.action.like("super.ai_key%"))).all()], ensure_ascii=False)
        assert KEY not in logs and "…WXYZ" in logs
        # la clé active l'IA (import, questions) avec le modèle choisi
        caps = client.get("/super/imports/capabilities", headers=h).json()
        assert caps["ai_available"] is True and caps["ai_model"] == "claude-opus-5-5"
        assert cred.resolve(s).key == KEY
    finally:
        cred.set_checker(None)
        teardown()


def test_invalid_key_is_not_used_and_ui_key_beats_env(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-from-env-0000000000000000")
    client, ids, s = build()
    h = auth(ids["sup"])
    try:
        assert cred.resolve(s).source == "env"
        cred.set_checker(lambda k: ("valid", None))
        client.put("/super/ai", json={"api_key": KEY}, headers=h)
        assert cred.resolve(s).source == "ui" and cred.resolve(s).key == KEY
        # le fournisseur refuse la clé → elle n'est plus utilisée (retour à l'env)
        cred.set_checker(lambda k: ("invalid", "rejected"))
        st = client.post("/super/ai/check", headers=h).json()
        assert st["key"]["status"] == "invalid" and st["active_source"] == "env"
        # fournisseur injoignable : statut « non vérifiée », clé utilisable
        cred.set_checker(lambda k: ("unverified", "unreachable"))
        st = client.post("/super/ai/check", headers=h).json()
        assert st["key"]["status"] == "unverified" and st["active_source"] == "ui"
        # suppression → retour à l'env
        st = client.delete("/super/ai", headers=h).json()
        assert st["key"] is None and st["active_source"] == "env"
        assert s.execute(select(AICredential)).first() is None
        assert client.post("/super/ai/check", headers=h).status_code == 404
    finally:
        cred.set_checker(None)
        teardown()


def test_unreadable_key_after_secret_change(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    client, ids, s = build()
    h = auth(ids["sup"])
    cred.set_checker(lambda k: ("valid", None))
    try:
        client.put("/super/ai", json={"api_key": KEY}, headers=h)
        monkeypatch.setenv("ATLAS_SECRETS_KEY", "Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmE=")
        st = client.get("/super/ai", headers=h).json()
        assert st["key"]["readable"] is False and st["active_source"] is None
        st = client.post("/super/ai/check", headers=h).json()
        assert st["key"]["status"] == "invalid" and st["key"]["last_error"] == "unreadable"
        assert ai_mod.available(s) is False
    finally:
        cred.set_checker(None)
        teardown()


def test_every_key_error_code_is_translated():
    import re
    from pathlib import Path
    root = Path(__file__).resolve().parents[1]
    codes = set(re.findall(r'"(?:invalid|unverified)", "([a-z_]+)"', (root / "src/imports/credentials.py").read_text()))
    assert codes >= {"rejected", "no_permission", "unreachable", "provider_error", "sdk_missing", "unreadable"}
    i18n = (root / "web/lib/i18n.ts").read_text()
    for c in codes:
        assert re.search(rf'"ai\.err\.{c}": \{{ en: "[^"]+", ar: "[^"]+" \}}', i18n), c
