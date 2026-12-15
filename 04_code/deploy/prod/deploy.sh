#!/usr/bin/env bash
# =====================================================================
# Atlas — déploiement prod EN UNE COMMANDE.
#   - crée .env depuis l'exemple si absent
#   - génère les secrets manquants (AUTH_SECRET, mots de passe, secret OIDC)
#   - SYNCHRONISE le secret OIDC realm↔.env automatiquement (fini le gotcha §4)
#   - construit le realm runtime (sans secret versionné) puis lève la stack
#
# Domaines : passe-les en variables d'env (recommandé pour Terraform/cloud-init) :
#   APP_DOMAIN=app.tondomaine AUTH_DOMAIN=auth.tondomaine ./deploy.sh
# Sinon, renseigne-les dans .env avant de relancer.
#
# Idempotent : relancer ne régénère pas les secrets déjà posés.
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")"

gen() { python3 -c 'import secrets; print(secrets.token_urlsafe(48))'; }
# clé Fernet (32 octets en base64 URL) : chiffrement des clés saisies dans l'interface
genfernet() { python3 -c 'import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())'; }

# --- 1. .env ---------------------------------------------------------
if [ ! -f .env ]; then
  echo "[deploy] .env absent → copie depuis .env.prod.example"
  cp .env.prod.example .env
fi

set_var() {  # KEY VALUE — met à jour ou ajoute KEY=VALUE dans .env
  local key="$1" val="$2"
  if grep -qE "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*|${key}=${val}|" .env && rm -f .env.bak
  else
    printf '%s=%s\n' "$key" "$val" >> .env
  fi
}
get_var() {  # en mode Vault, le fichier de secrets (en mémoire) passe avant .env
  # Valeur seule : un commentaire en fin de ligne (« KEY=   # note ») n'en fait pas partie,
  # comme pour docker compose (sinon SITE_DOMAIN vide passait pour renseigné, 2026-12-15).
  if [ -n "${SECRETS_FILE:-}" ] && grep -qE "^$1=" "$SECRETS_FILE"; then
    grep -E "^$1=" "$SECRETS_FILE" | tail -n1 | cut -d= -f2-
  else
    { grep -E "^$1=" .env || true; } | tail -n1 | cut -d= -f2- | sed -E 's/(^|[[:space:]]+)#.*$//; s/[[:space:]]+$//'
  fi
}

# --- Mode Vault (P2) : secrets lus dans OCI Vault, écrits en mémoire, jamais dans .env -------
SECRETS_FILE=""
KC_IMPORT_DIR="./keycloak/import"
if [ -n "${OCI_VAULT_ID:-}" ] || [ -f /etc/atlas/vault.conf ]; then
  echo "[deploy] mode Vault : lecture des secrets dans OCI Vault…"
  SECRETS_FILE="$(./fetch_secrets.sh)"
  KC_IMPORT_DIR="${ATLAS_RUN_DIR:-/run/atlas}/keycloak-import"   # royaumes rendus avec leurs secrets : en mémoire
fi

ensure_secret() {  # remplace si vide ou encore en placeholder __REMPLACER…
  local key="$1" cur; cur="$(get_var "$key")"
  if [ -z "$cur" ] || [[ "$cur" == __REMPLACER* ]] || [[ "$cur" == CHANGE_ME* ]]; then
    set_var "$key" "$(gen)"; echo "[deploy]   secret généré : $key"
  fi
}

# Domaines fournis via env → on les écrit dans .env.
[ -n "${APP_DOMAIN:-}" ]  && set_var APP_DOMAIN  "$APP_DOMAIN"
[ -n "${AUTH_DOMAIN:-}" ] && set_var AUTH_DOMAIN "$AUTH_DOMAIN"
[ -n "${SITE_DOMAIN:-}" ] && set_var SITE_DOMAIN "$SITE_DOMAIN"

if [ -z "$SECRETS_FILE" ]; then
echo "[deploy] génération/contrôle des secrets (sans Vault : instance d'essai seulement)…"
ensure_secret AUTH_SECRET
ensure_secret APP_DB_PASSWORD
ensure_secret KC_DB_PASSWORD
ensure_secret KC_ADMIN_PASSWORD
if [ -z "$(get_var ATLAS_SECRETS_KEY)" ] || [[ "$(get_var ATLAS_SECRETS_KEY)" == __REMPLACER* ]]; then
  set_var ATLAS_SECRETS_KEY "$(genfernet)"; echo "[deploy]   secret généré : ATLAS_SECRETS_KEY"
fi
DEMO_REALM="${ATLAS_DEMO_REALM:-$(get_var ATLAS_DEMO_REALM)}"
[ "$DEMO_REALM" = "1" ] && ensure_secret OIDC_GENERIC_CLIENT_SECRET
# Phase M (M2) : courtier des SSO d'écoles (royaume « schools ») et compte de service d'Atlas
ensure_secret OIDC_SCHOOLS_CLIENT_SECRET
ensure_secret KC_ADMIN_CLIENT_SECRET
# Mot de passe INITIAL des comptes démo Keycloak : généré par instance (jamais
# versionné — revue adversariale 2026-07-07 : l'ancien mdp statique du template,
# publié dans le repo, permettait la course au premier login). temporary:true +
# UPDATE_PASSWORD dans le realm : Keycloak force son remplacement au 1er login.
[ "$DEMO_REALM" = "1" ] && ensure_secret DEMO_ACCOUNTS_PASSWORD
else
  DEMO_REALM="${ATLAS_DEMO_REALM:-$(get_var ATLAS_DEMO_REALM)}"
  if [ "$DEMO_REALM" = "1" ]; then
    echo "[deploy] ✗ ATLAS_DEMO_REALM=1 refusé en mode Vault (production)." >&2; exit 1
  fi
fi
# --- 2. garde-fou domaines ------------------------------------------
APP_D="$(get_var APP_DOMAIN)"; AUTH_D="$(get_var AUTH_DOMAIN)"
if [[ "$APP_D" == *atlas.example ]] || [[ "$AUTH_D" == *atlas.example ]]; then
  echo "[deploy] ✗ Domaines encore en exemple ($APP_D / $AUTH_D)." >&2
  echo "         Renseigne APP_DOMAIN et AUTH_DOMAIN (env ou .env) puis relance." >&2
  exit 1
fi

# --- 3. realm runtime (secrets + domaine injectés, jamais versionnés) --
echo "[deploy] génération du realm Keycloak runtime…"
umask 077
mkdir -p "$KC_IMPORT_DIR"
umask 022
if [ "$DEMO_REALM" = "1" ]; then
  # Instance de démonstration SEULEMENT : royaume « atlas » et ses comptes démo (TOTP obligatoire).
  OIDC_SECRET="$(get_var OIDC_GENERIC_CLIENT_SECRET)"
  DEMO_PASSWORD="$(get_var DEMO_ACCOUNTS_PASSWORD)"
  sed -e "s|CHANGE_ME_atlas_kc_client_secret|${OIDC_SECRET}|" \
      -e "s|CHANGE_ME_demo_password|${DEMO_PASSWORD}|g" \
      -e "s|CHANGE_ME_app_domain|${APP_D}|g" \
    keycloak/atlas-realm.template.json > "$KC_IMPORT_DIR"/atlas-realm.json
  set_var OIDC_GENERIC_CLIENT_ID atlas-web
  set_var OIDC_GENERIC_ISSUER "https://${AUTH_D}/realms/atlas"
  echo "[deploy]   → $KC_IMPORT_DIR/atlas-realm.json (démonstration)"
else
  # Production : aucun royaume de démonstration, aucun compte démo.
  rm -f "$KC_IMPORT_DIR"/atlas-realm.json
  set_var OIDC_GENERIC_CLIENT_ID ""
  set_var OIDC_GENERIC_CLIENT_SECRET ""
  set_var OIDC_GENERIC_ISSUER ""
fi
mkdir -p site          # P3b : export statique du site public, déposé par la CI
mkdir -p caddy-sites   # blocs Caddy du site public, seulement si SITE_DOMAIN est renseigné
if [ -n "$(get_var SITE_DOMAIN)" ]; then cp site.caddy caddy-sites/site.caddy; else rm -f caddy-sites/site.caddy; fi
# Phase M (M2) : royaume « schools » (organisations, courtier SAML / OIDC des écoles)
python3 - "$(get_var OIDC_SCHOOLS_CLIENT_SECRET)" "$(get_var KC_ADMIN_CLIENT_SECRET)" "https://${APP_D}" "$KC_IMPORT_DIR" <<'PY'
import sys
tpl = open("keycloak/schools-realm.template.json").read()
out = (tpl.replace("${ATLAS_SCHOOLS_CLIENT_SECRET}", sys.argv[1]).replace("${ATLAS_KC_ADMIN_SECRET}", sys.argv[2])
          .replace("${APP_URL}", sys.argv[3]))
import os
open(os.path.join(sys.argv[4], "schools-realm.json"), "w").write(out)
PY
echo "[deploy]   → $KC_IMPORT_DIR/schools-realm.json"
# Keycloak tourne sous l'uid 1000 dans son image : il doit pouvoir lire le dossier d'import, et
# lui seul. Sans ça, « directory not found » au démarrage (premier déploiement, 2026-12-15).
# En mode Vault, /run/atlas passe en 711 : traversable, non listable ; secrets.env reste en 600 root.
if [ "$(id -u)" = 0 ]; then
  chown -R 1000:1000 "$KC_IMPORT_DIR"
  chmod 700 "$KC_IMPORT_DIR"
  chmod 600 "$KC_IMPORT_DIR"/*.json
  [ -n "$SECRETS_FILE" ] && chmod 711 "$(dirname "$KC_IMPORT_DIR")"
fi

# --- 4. build + up ---------------------------------------------------
echo "[deploy] docker compose up -d --build…"
ENV_ARGS=(--env-file .env)
[ -n "$SECRETS_FILE" ] && ENV_ARGS+=(--env-file "$SECRETS_FILE")
KC_IMPORT_DIR="$KC_IMPORT_DIR" docker compose "${ENV_ARGS[@]}" -f docker-compose.yml up -d --build

echo ""
echo "[deploy] ✓ stack lancée. Suivi des migrations + provision :"
echo "         docker compose logs -f backend"
echo "[deploy]   App : https://${APP_D}   ·   Auth : https://${AUTH_D}/admin"
if [ "$DEMO_REALM" = "1" ]; then
  echo "[deploy]   Comptes démo : admin@/prof@/parent@demo.atlas (mdp initial = DEMO_ACCOUNTS_PASSWORD, changé au 1er login)"
fi
echo "[deploy]   Données démo côté app : PROVISION_ON_BOOT=0 par défaut → mettre 1 dans .env pour les semer (cf. README §3)"
