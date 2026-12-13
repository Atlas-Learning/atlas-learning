#!/usr/bin/env bash
# Lance la démo complète en local pour tester tous les personas (docs/refonte/09).
# Base de démo neuve, API (simulateur SSO + « SMTP factice »), front Next.js. Ctrl-C arrête tout.
set -euo pipefail
cd "$(dirname "$0")/.."

# Dépendances : installées au premier lancement, et réinstallées dès que la liste change
# (requirements.txt ou package-lock.json plus récent que la dernière installation) — sinon un
# `git pull` qui ajoute une bibliothèque casse la démo (« Module not found »).
[ -x .venv/bin/python ] || { echo "→ installation Python (.venv)"; python3 -m venv .venv; }
if [ ! -f .venv/.installed ] || [ requirements.txt -nt .venv/.installed ]; then
  echo "→ dépendances Python (pip install)"
  .venv/bin/pip install -q -r requirements.txt pytest && touch .venv/.installed
fi
if [ ! -f web/node_modules/.package-lock.json ] || [ web/package-lock.json -nt web/node_modules/.package-lock.json ]; then
  echo "→ dépendances du front (npm install)"
  (cd web && npm install --no-audit --no-fund)
fi

echo "→ base de démo neuve (make demo-reset)"
make -s demo-reset >/dev/null

OUTBOX="$(pwd)/.demo-outbox"; mkdir -p "$OUTBOX"
export OIDC_DEV_LOGIN=1 ATLAS_ENV=dev EMAIL_OUTBOX_DIR="$OUTBOX" WEB_BASE_URL=http://localhost:3000

.venv/bin/uvicorn src.api.app:app --port 8000 --log-level warning &
API=$!
(cd web && npx next dev -p 3000) &
WEB=$!
trap 'kill $API $WEB 2>/dev/null; exit 0' INT TERM

until curl -s -o /dev/null http://localhost:3000/login; do sleep 1; done
cat <<MSG

  Démo prête : http://localhost:3000/login
  Choisis un persona dans l'encadré « Demo · sign in as a persona ».
  Bouton « Switch persona » en haut à droite pour changer.
  E-mails envoyés (liens magiques, message famille) : $OUTBOX
  Guide de test par persona : docs/refonte/09-tester-les-personas.md
  Ctrl-C pour tout arrêter.

MSG
wait
