#!/usr/bin/env bash
# =====================================================================
# Atlas — crée dans OCI Vault les secrets GÉNÉRÉS (P2), une seule fois.
# À lancer depuis OCI Cloud Shell (CLI déjà authentifiée), pas depuis la VM : la VM ne fait que lire.
#
#   OCI_VAULT_ID=... OCI_COMPARTMENT_ID=... OCI_KEY_ID=<clé maîtresse HSM> ./init_vault_secrets.sh
#
# Ne remplace jamais un secret existant. Les secrets fournis par un tiers (Google, Microsoft,
# SMTP, Stripe…) se créent ensuite dans la console, sous le NOM de la variable.
# À la fin, copier AUTH_SECRET et ATLAS_SECRETS_KEY dans ton gestionnaire de mots de passe :
# ce sont les seuls irrécupérables (le second déchiffre des données en base).
# =====================================================================
set -euo pipefail
: "${OCI_VAULT_ID:?}" "${OCI_COMPARTMENT_ID:?}" "${OCI_KEY_ID:?}"
OCI="${OCI_CLI:-oci}"

gen()       { python3 -c 'import secrets; print(secrets.token_urlsafe(48))'; }
genfernet() { python3 -c 'import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())'; }

existing="$("$OCI" vault secret list --compartment-id "$OCI_COMPARTMENT_ID" --vault-id "$OCI_VAULT_ID" --all \
            --lifecycle-state ACTIVE --query 'data[]."secret-name"' --raw-output --output json \
            | python3 -c 'import json,sys; print("\n".join(json.load(sys.stdin)))')"

create() {  # NOM VALEUR
  if grep -qx "$1" <<< "$existing"; then echo "  = $1 (déjà là, inchangé)"; return; fi
  "$OCI" vault secret create-base64 --compartment-id "$OCI_COMPARTMENT_ID" --vault-id "$OCI_VAULT_ID" \
    --key-id "$OCI_KEY_ID" --secret-name "$1" --secret-content-content "$(printf '%s' "$2" | base64 -w0)" >/dev/null
  echo "  + $1"
}

echo "[vault] secrets générés :"
create AUTH_SECRET "$(gen)"
create ATLAS_SECRETS_KEY "$(genfernet)"
create APP_DB_PASSWORD "$(gen)"
create KC_DB_PASSWORD "$(gen)"
create KC_ADMIN_PASSWORD "$(gen)"
create OIDC_SCHOOLS_CLIENT_SECRET "$(gen)"
create KC_ADMIN_CLIENT_SECRET "$(gen)"
echo "[vault] à créer dans la console quand tu les as : OIDC_GOOGLE_*, OIDC_MICROSOFT_*, SMTP_USERNAME, SMTP_PASSWORD, STRIPE_*"
