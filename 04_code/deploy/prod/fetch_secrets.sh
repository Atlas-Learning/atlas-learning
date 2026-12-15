#!/usr/bin/env bash
# =====================================================================
# Atlas — lit les secrets dans OCI Vault (P2, docs/refonte/23-mise-en-production.md).
#
# Écrit un fichier d'environnement en MÉMOIRE (tmpfs /run, effacé au redémarrage), lisible par
# root seulement, que deploy.sh passe à docker compose (--env-file). Aucun secret dans /opt/atlas
# ni dans le dépôt. Authentification de la VM par « instance principal » : aucune clé d'API OCI
# sur la machine (groupe dynamique + politique limitée à ce Vault).
#
#   OCI_VAULT_ID=ocid1.vault... OCI_COMPARTMENT_ID=ocid1.compartment... ./fetch_secrets.sh
#   (ou ces deux identifiants, non secrets, dans /etc/atlas/vault.conf)
#
# Chaque secret du Vault porte le NOM de la variable (AUTH_SECRET, SMTP_PASSWORD…). Seuls les
# noms de la liste ci-dessous sont lus ; les secrets obligatoires manquants font échouer.
# Sortie : chemin du fichier écrit (défaut /run/atlas/secrets.env, ATLAS_SECRETS_OUT pour changer).
# =====================================================================
set -euo pipefail

REQUIRED=(AUTH_SECRET ATLAS_SECRETS_KEY APP_DB_PASSWORD KC_DB_PASSWORD KC_ADMIN_PASSWORD
          OIDC_SCHOOLS_CLIENT_SECRET KC_ADMIN_CLIENT_SECRET)
OPTIONAL=(OIDC_GOOGLE_CLIENT_ID OIDC_GOOGLE_CLIENT_SECRET OIDC_MICROSOFT_CLIENT_ID OIDC_MICROSOFT_CLIENT_SECRET
          OIDC_CLEVER_CLIENT_ID OIDC_CLEVER_CLIENT_SECRET OIDC_CLASSLINK_CLIENT_ID OIDC_CLASSLINK_CLIENT_SECRET
          OIDC_UAEPASS_CLIENT_ID OIDC_UAEPASS_CLIENT_SECRET SMTP_USERNAME SMTP_PASSWORD
          STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET ANTHROPIC_API_KEY GROQ_API_KEY GOOGLE_SA_KEY_JSON)

[ -f /etc/atlas/vault.conf ] && . /etc/atlas/vault.conf
: "${OCI_VAULT_ID:?OCI_VAULT_ID requis (ou /etc/atlas/vault.conf)}"
: "${OCI_COMPARTMENT_ID:?OCI_COMPARTMENT_ID requis (ou /etc/atlas/vault.conf)}"
OUT="${ATLAS_SECRETS_OUT:-${ATLAS_RUN_DIR:-/run/atlas}/secrets.env}"
OCI="${OCI_CLI:-oci}"
AUTH=(--auth "${OCI_AUTH:-instance_principal}")

umask 077
mkdir -p "$(dirname "$OUT")"
tmp="$(mktemp "$(dirname "$OUT")/.secrets.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

# nom<TAB>identifiant des secrets actifs du Vault
listing="$("$OCI" vault secret list "${AUTH[@]}" --compartment-id "$OCI_COMPARTMENT_ID" --vault-id "$OCI_VAULT_ID" \
           --all --lifecycle-state ACTIVE --query 'data[].["secret-name", id]' --raw-output --output json \
           | python3 -c 'import json,sys; [print(n+"\t"+i) for n,i in json.load(sys.stdin)]')"

declare -A IDS=()
while IFS=$'\t' read -r name id; do
  [ -n "$name" ] && IDS["$name"]="$id"
done <<< "$listing"

missing=()
for name in "${REQUIRED[@]}" "${OPTIONAL[@]}"; do
  id="${IDS[$name]:-}"
  if [ -z "$id" ]; then
    for r in "${REQUIRED[@]}"; do [ "$r" = "$name" ] && missing+=("$name"); done
    continue
  fi
  value="$("$OCI" secrets secret-bundle get "${AUTH[@]}" --secret-id "$id" --stage CURRENT \
           --query 'data."secret-bundle-content".content' --raw-output | base64 -d)"
  case "$value" in *$'\n'*) echo "✗ $name contient un retour à la ligne : refusé" >&2; exit 1;; esac
  printf '%s=%s\n' "$name" "$value" >> "$tmp"
done

if [ "${#missing[@]}" -gt 0 ]; then
  echo "✗ secrets obligatoires absents du Vault : ${missing[*]}" >&2
  exit 1
fi
chmod 600 "$tmp"
mv "$tmp" "$OUT"
trap - EXIT
echo "$OUT"
