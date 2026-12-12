#!/usr/bin/env bash
# Régénère les captures produit du site vitrine (site/public/product/) depuis une démo neuve de l'app.
# `make site-shots`. Démo neuve, API (simulateur SSO), front, captures EN/AR, puis tout s'arrête.
# Prérequis : Python 3.9+, Node 20+, Playwright avec Chromium sur le poste (npm i -g playwright &&
# npx playwright install chromium). Les PNG intermédiaires restent dans un dossier temporaire.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -x .venv/bin/python ] || { echo "→ installation Python (.venv)"; python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt pytest; }
[ -d web/node_modules ] || { echo "→ installation du front (npm install)"; (cd web && npm install --no-audit --no-fund); }
[ -d site/node_modules ] || { echo "→ installation du site (npm ci)"; (cd site && npm ci --no-audit --no-fund); }
# Playwright installé globalement doit être trouvé par require() (comme pour e2e/beta_pass.js).
export NODE_PATH="${NODE_PATH:-}:$(npm root -g)"

echo "→ base de démo neuve (make demo-reset)"
make -s demo-reset >/dev/null

OUTBOX="$(mktemp -d)"
# Chaque serveur dans son propre groupe de processus : l'arrêt emporte aussi les enfants (npx → next).
set -m
export OIDC_DEV_LOGIN=1 ATLAS_ENV=dev EMAIL_OUTBOX_DIR="$OUTBOX" WEB_BASE_URL=http://127.0.0.1:3000
.venv/bin/uvicorn src.api.app:app --port 8000 --log-level warning &
API=$!
(cd web && exec npx next dev -p 3000 >/dev/null 2>&1) &
WEB=$!
trap 'kill -- -$API -$WEB 2>/dev/null || true' EXIT

echo "→ attente du front"
until curl -s -o /dev/null http://127.0.0.1:3000/login; do sleep 1; done

echo "→ captures"
node e2e/site_shots.js
