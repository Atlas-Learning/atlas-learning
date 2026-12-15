"""Phase J, J6 : paquet de l'agent Microsoft 365 Copilot et enregistrement manuel d'un client.
Ce qui est vérifié ici est la forme du paquet ; son acceptation par Microsoft ne peut l'être que
sur un vrai tenant (docs/refonte/21-essai-fournisseurs.md)."""
import io
import json
import zipfile

import pytest
from PIL import Image

from scripts import build_copilot_agent as bca
from scripts import register_oauth_client as roc
from src.api.routers.mcp import INSTRUCTIONS, TOOLS

APP_ID = "7f0c8a3e-1b2d-4c5e-9f60-a1b2c3d4e5f6"


def test_paquet_complet_et_rempli(tmp_path):
    dest = bca.build("app.atlaslearning.ae", "ref-123", APP_ID, tmp_path / "agent.zip")
    with zipfile.ZipFile(dest) as z:
        assert sorted(z.namelist()) == ["ai-plugin.json", "color.png", "declarativeAgent.json", "manifest.json", "outline.png"]
        files = {n: z.read(n) for n in z.namelist()}
    assert b"{{" not in b"".join(files[n] for n in bca.FILES)
    manifest, agent, plugin = (json.loads(files[n]) for n in bca.FILES)
    assert manifest["id"] == APP_ID and manifest["validDomains"] == ["app.atlaslearning.ae"]
    assert manifest["copilotAgents"]["declarativeAgents"][0]["file"] == "declarativeAgent.json"
    assert agent["actions"][0]["file"] == "ai-plugin.json" and len(agent["conversation_starters"]) <= 6
    assert len(agent["instructions"]) <= 8000 and len(manifest["description"]["short"]) <= 80 and len(manifest["name"]["short"]) <= 30
    rt = plugin["runtimes"][0]
    assert rt["type"] == "RemoteMCPServer" and rt["spec"]["url"] == "https://app.atlaslearning.ae/api/mcp"
    assert rt["auth"] == {"type": "OAuthPluginVault", "reference_id": "ref-123"} and rt["run_for_functions"] == ["*"]
    assert Image.open(io.BytesIO(files["color.png"])).size == (192, 192) and Image.open(io.BytesIO(files["outline.png"])).size == (32, 32)
    # même discours que les consignes du serveur : réponses montrées, oui explicite, aucun élève
    for word in ("WITH its correct answer", "explicit yes", "student names"):
        assert word in agent["instructions"] and (word in INSTRUCTIONS or word == "student names")
    assert len(TOOLS) == 10


@pytest.mark.parametrize("domain,ref,app_id", [("https://app.atlaslearning.ae", "r", APP_ID), ("app", "r", APP_ID),
                                               ("app.atlaslearning.ae", " ", APP_ID), ("app.atlaslearning.ae", "r", "nope")])
def test_champs_refuses(tmp_path, domain, ref, app_id):
    with pytest.raises(ValueError):
        bca.build(domain, ref, app_id, tmp_path / "x.zip")
    assert bca.main(["--domain", domain, "--oauth-ref", ref, "--app-id", app_id, "--out", str(tmp_path / "y.zip")]) == 2


def test_enregistrement_manuel_d_un_client(capsys):
    ok = ["--name", "Microsoft 365 Copilot", "--redirect", "https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect", "--dry-run"]
    assert roc.main(ok) == 0 and "dry-run" in capsys.readouterr().out
    assert roc.main(["--name", "x", "--redirect", "http://evil.example/cb", "--dry-run"]) == 2
