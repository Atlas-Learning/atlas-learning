#!/usr/bin/env python3
"""Brancher le SSO d'une école sur le courtier Keycloak (phase M, M2 — `docs/refonte/25-sso-ecoles.md`).

Synchronise l'organisation Atlas dans le royaume `schools` (alias = identifiant Atlas, domaines
PROUVÉS chez Atlas), puis, si demandé, crée le fournisseur d'identité de l'école et le lie à
l'organisation avec l'orientation par domaine d'e-mail.

  # organisation et domaines seulement
  scripts/kc_school_sso.py --org <id>
  # école en OIDC (Keycloak, Entra, Okta, ADFS en OIDC…)
  scripts/kc_school_sso.py --org <id> --oidc https://idp.school.ae/.well-known/openid-configuration \\
      --client-id atlas --client-secret-env SCHOOL_IDP_SECRET
  # école en SAML 2.0 (ADFS, Shibboleth, Okta, Google Workspace SAML…)
  scripts/kc_school_sso.py --org <id> --saml https://idp.school.ae/metadata.xml

Variables : KC_ADMIN_BASE_URL, KC_ADMIN_CLIENT_SECRET (et KC_SCHOOLS_REALM, KC_ADMIN_CLIENT_ID).
Le secret du client OIDC de l'école est lu dans une variable d'environnement, jamais en argument.
"""
from __future__ import annotations

import argparse
import os
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.models.org import Organization  # noqa: E402
from src.onboarding import domains as dom  # noqa: E402
from src.rbac.keycloak_admin import KeycloakAdmin, KeycloakError  # noqa: E402


def idp_alias(org_id: uuid.UUID, kind: str) -> str:
    return f"school-{str(org_id)[:8]}-{kind}"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--org", required=True, help="identifiant de l'organisation Atlas")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--oidc", help="URL de découverte OIDC de l'école")
    g.add_argument("--saml", help="URL des métadonnées SAML de l'école")
    ap.add_argument("--client-id", help="OIDC : identifiant du client créé chez l'école pour Atlas")
    ap.add_argument("--client-secret-env", help="OIDC : variable d'environnement qui porte le secret")
    ap.add_argument("--domain", help="domaine orienté vers ce fournisseur (défaut : le principal)")
    a = ap.parse_args(argv)

    kc = KeycloakAdmin.from_env()
    if kc is None:
        print("KC_ADMIN_BASE_URL et KC_ADMIN_CLIENT_SECRET sont requis", file=sys.stderr)
        return 2
    from src.db import SessionLocal, make_engine
    s = SessionLocal(bind=make_engine())
    try:
        org = s.get(Organization, uuid.UUID(a.org))
        if org is None or org.deleted_at is not None:
            print("organisation introuvable", file=sys.stderr)
            return 2
        doms = dom.verified_domains(s, org)
        if not doms:
            print("aucun domaine prouvé : prouvez d'abord un domaine (IT > Sign-in)", file=sys.stderr)
            return 2
        domain = dom.clean(a.domain) if a.domain else doms[0]
        if domain not in doms:
            print(f"{domain} n'est pas un domaine prouvé de cette organisation", file=sys.stderr)
            return 2
        kc_org = kc.ensure_org(str(org.id), org.name, doms)
        print(f"organisation Keycloak : {kc_org['id']} ({', '.join(doms)})")
        if a.oidc:
            if not a.client_id or not a.client_secret_env or not os.environ.get(a.client_secret_env):
                print("OIDC : --client-id et --client-secret-env (variable remplie) sont requis", file=sys.stderr)
                return 2
            alias = idp_alias(org.id, "oidc")
            kc.ensure_idp(alias, "oidc", org.name, {
                "issuer": "", "useDiscovery": "true", "metadataDescriptorUrl": a.oidc,
                **_oidc_endpoints(a.oidc),
                "clientId": a.client_id, "clientSecret": os.environ[a.client_secret_env],
                "clientAuthMethod": "client_secret_post", "defaultScope": "openid email profile",
                "pkceEnabled": "true", "pkceMethod": "S256", "validateSignature": "true", "useJwksUrl": "true",
            })
            kc.link_idp(kc_org, alias, domain)
            print(f"fournisseur OIDC {alias} lié, orientation : {domain}")
        if a.saml:
            alias = idp_alias(org.id, "saml")
            cfg = kc.import_saml_metadata(a.saml)
            cfg.update({"nameIDPolicyFormat": "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
                        "principalType": "SUBJECT", "postBindingResponse": "true", "postBindingAuthnRequest": "true",
                        "wantAssertionsSigned": "true", "metadataDescriptorUrl": a.saml})
            kc.ensure_idp(alias, "saml", org.name, cfg)
            kc.ensure_saml_attribute_mappers(alias)
            kc.link_idp(kc_org, alias, domain)
            print(f"fournisseur SAML {alias} lié, orientation : {domain}")
        return 0
    except KeycloakError as e:
        print(f"Keycloak : {e}", file=sys.stderr)
        return 1
    finally:
        s.close()
        kc.close()


def _oidc_endpoints(discovery_url: str) -> dict:
    import httpx
    d = httpx.get(discovery_url, timeout=10).json()
    return {"issuer": d["issuer"], "authorizationUrl": d["authorization_endpoint"], "tokenUrl": d["token_endpoint"],
            "jwksUrl": d["jwks_uri"], "userInfoUrl": d.get("userinfo_endpoint", ""),
            "logoutUrl": d.get("end_session_endpoint", "")}


if __name__ == "__main__":
    sys.exit(main())
