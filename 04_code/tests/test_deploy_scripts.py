"""P2 et P4 : scripts de déploiement, essayés avec un faux `oci` et un faux `docker`.

- `fetch_secrets.sh` : lit les secrets du Vault par leur nom, écrit un fichier lisible par son seul
  propriétaire, échoue si un secret obligatoire manque, refuse une valeur sur plusieurs lignes ;
- `deploy.sh` sans Vault (instance d'essai) : secrets générés, aucun royaume de démonstration ;
- `deploy.sh` en mode Vault : aucun secret écrit dans `.env`, royaumes rendus dans le dossier en
  mémoire, docker compose lancé avec les deux fichiers d'environnement ;
- `deploy.sh` refuse le royaume de démonstration en mode Vault.
"""
import base64
import json
import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

PROD = Path(__file__).resolve().parents[1] / "deploy" / "prod"
REQUIRED = ["AUTH_SECRET", "ATLAS_SECRETS_KEY", "APP_DB_PASSWORD", "KC_DB_PASSWORD", "KC_ADMIN_PASSWORD",
            "OIDC_SCHOOLS_CLIENT_SECRET", "KC_ADMIN_CLIENT_SECRET"]


def _fake_bin(tmp: Path, secrets: dict) -> Path:
    b = tmp / "bin"
    b.mkdir()
    store = tmp / "vault.json"
    store.write_text(json.dumps({n: base64.b64encode(v.encode()).decode() for n, v in secrets.items()}))
    (b / "oci").write_text(f'''#!/usr/bin/env python3
import json, sys
store = json.load(open("{store}"))
a = sys.argv[1:]
if a[:3] == ["vault", "secret", "list"]:
    print(json.dumps([[n, "id-" + n] for n in store]))
elif a[:3] == ["secrets", "secret-bundle", "get"]:
    sid = a[a.index("--secret-id") + 1]
    print(store[sid[3:]])
else:
    sys.exit("commande oci inattendue : " + " ".join(a))
''')
    (b / "docker").write_text(f'#!/bin/sh\necho "$@" >> "{tmp}/docker.log"\n')
    for f in ("oci", "docker"):
        (b / f).chmod(0o755)
    return b


def _env(tmp, b, **extra):
    env = {**os.environ, "PATH": f"{b}:{os.environ['PATH']}", "ATLAS_RUN_DIR": str(tmp / "run"), **extra}
    env.pop("OCI_VAULT_ID", None)
    env.update(extra)
    return env


def _copy(tmp: Path) -> Path:
    d = tmp / "prod"
    shutil.copytree(PROD, d, ignore=shutil.ignore_patterns(".env", "import", "site"))
    return d


def test_fetch_secrets_reads_the_vault(tmp_path):
    secrets = {n: f"v-{n}" for n in REQUIRED} | {"SMTP_PASSWORD": "p@ss=word", "NOT_ALLOWED": "x"}
    b = _fake_bin(tmp_path, secrets)
    env = _env(tmp_path, b, OCI_VAULT_ID="v", OCI_COMPARTMENT_ID="c")
    r = subprocess.run([str(PROD / "fetch_secrets.sh")], env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    out = Path(r.stdout.strip())
    assert stat.S_IMODE(out.stat().st_mode) == 0o600
    body = out.read_text()
    assert "AUTH_SECRET=v-AUTH_SECRET\n" in body and "SMTP_PASSWORD=p@ss=word\n" in body
    assert "NOT_ALLOWED" not in body                       # seuls les noms connus sont lus


def test_fetch_secrets_fails_on_missing_or_multiline(tmp_path):
    b = _fake_bin(tmp_path, {n: "x" for n in REQUIRED[:-1]})
    env = _env(tmp_path, b, OCI_VAULT_ID="v", OCI_COMPARTMENT_ID="c")
    r = subprocess.run([str(PROD / "fetch_secrets.sh")], env=env, capture_output=True, text=True)
    assert r.returncode != 0 and "KC_ADMIN_CLIENT_SECRET" in r.stderr
    assert not (tmp_path / "run" / "secrets.env").exists()
    t2 = tmp_path / "t2"
    t2.mkdir()
    b2 = _fake_bin(t2, {n: "x" for n in REQUIRED} | {"SMTP_PASSWORD": "a\nb"})
    r = subprocess.run([str(PROD / "fetch_secrets.sh")], env=_env(t2, b2, OCI_VAULT_ID="v", OCI_COMPARTMENT_ID="c"),
                       capture_output=True, text=True)
    assert r.returncode != 0 and "retour à la ligne" in r.stderr


def test_deploy_without_vault_generates_and_has_no_demo_realm(tmp_path):
    d = _copy(tmp_path)
    b = _fake_bin(tmp_path, {})
    env = _env(tmp_path, b, SITE_DOMAIN="atlaslearning.ae", APP_DOMAIN="app.atlaslearning.ae",
               AUTH_DOMAIN="auth.atlaslearning.ae")
    r = subprocess.run(["./deploy.sh"], cwd=d, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    envfile = (d / ".env").read_text()
    for k in ("AUTH_SECRET", "OIDC_SCHOOLS_CLIENT_SECRET", "KC_ADMIN_CLIENT_SECRET"):
        assert f"{k}=__REMPLACER" not in envfile and f"\n{k}=" in "\n" + envfile
    key = [l for l in envfile.splitlines() if l.startswith("ATLAS_SECRETS_KEY=")][-1].split("=", 1)[1]
    assert len(base64.urlsafe_b64decode(key)) == 32       # vraie clé Fernet
    assert (d / "keycloak" / "import" / "schools-realm.json").exists()
    assert not (d / "keycloak" / "import" / "atlas-realm.json").exists()
    realm = json.loads((d / "keycloak" / "import" / "schools-realm.json").read_text())
    assert realm["realm"] == "schools" and "${" not in json.dumps(realm)
    assert "up -d --build" in (tmp_path / "docker.log").read_text()


def test_deploy_with_vault_keeps_secrets_out_of_env_file(tmp_path):
    d = _copy(tmp_path)
    b = _fake_bin(tmp_path, {n: f"vault-{n}" for n in REQUIRED})
    env = _env(tmp_path, b, OCI_VAULT_ID="v", OCI_COMPARTMENT_ID="c", SITE_DOMAIN="atlaslearning.ae",
               APP_DOMAIN="app.atlaslearning.ae", AUTH_DOMAIN="auth.atlaslearning.ae")
    r = subprocess.run(["./deploy.sh"], cwd=d, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "vault-" not in (d / ".env").read_text()            # aucun secret sur le disque d'Atlas
    run = tmp_path / "run"
    realm = (run / "keycloak-import" / "schools-realm.json").read_text()
    assert "vault-OIDC_SCHOOLS_CLIENT_SECRET" in realm
    assert not (d / "keycloak" / "import" / "schools-realm.json").exists()
    log = (tmp_path / "docker.log").read_text()
    assert f"--env-file .env --env-file {run}/secrets.env" in log
    # le royaume de démonstration est refusé en production
    r = subprocess.run(["./deploy.sh"], cwd=d, env={**env, "ATLAS_DEMO_REALM": "1"}, capture_output=True, text=True)
    assert r.returncode != 0 and "refusé" in r.stderr
