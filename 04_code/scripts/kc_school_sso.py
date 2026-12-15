#!/usr/bin/env python3
"""Brancher le SSO d'une école sur le courtier Keycloak, côté équipe Atlas (phase M — `docs/refonte/25-sso-ecoles.md`).

Le chemin normal est l'écran de l'admin IT de l'école (IT > Sign-in, M3) : déclarer le fournisseur,
l'essayer avec son propre compte, puis l'activer. Cet outil sert à l'équipe Atlas (accompagnement,
reprise) et passe par le MÊME service (`src/onboarding/school_sso_setup.py`) : la connexion apparaît
dans l'écran de l'IT, au statut « à essayer ».

  # organisation et domaines prouvés seulement
  scripts/kc_school_sso.py --org <id>
  # école en OIDC (Keycloak, Entra, Okta, ADFS en OIDC…)
  scripts/kc_school_sso.py --org <id> --oidc https://idp.school.ae/.well-known/openid-configuration \\
      --client-id atlas --client-secret-env SCHOOL_IDP_SECRET
  # école en SAML 2.0 (ADFS, Shibboleth, Okta, Google Workspace SAML…)
  scripts/kc_school_sso.py --org <id> --saml https://idp.school.ae/metadata.xml
  # activer sans essai par l'IT (à éviter ; l'école l'a demandé par écrit) : --activate-without-test

Variables : KC_ADMIN_BASE_URL, KC_ADMIN_CLIENT_SECRET (et KC_SCHOOLS_REALM, KC_ADMIN_CLIENT_ID).
Le secret du client OIDC de l'école est lu dans une variable d'environnement, jamais en argument,
et part directement dans Keycloak : Atlas ne le garde pas.
"""
from __future__ import annotations

import argparse
import os
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.audit import log_action  # noqa: E402
from src.models.org import Organization  # noqa: E402
from src.onboarding import domains as dom  # noqa: E402
from src.onboarding import school_sso_setup as setup  # noqa: E402
from src.rbac.keycloak_admin import KeycloakAdmin, KeycloakError  # noqa: E402


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--org", required=True, help="identifiant de l'organisation Atlas")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--oidc", help="URL de découverte OIDC de l'école")
    g.add_argument("--saml", help="URL des métadonnées SAML de l'école")
    ap.add_argument("--client-id", help="OIDC : identifiant du client créé chez l'école pour Atlas")
    ap.add_argument("--client-secret-env", help="OIDC : variable d'environnement qui porte le secret")
    ap.add_argument("--domain", help="domaine orienté vers ce fournisseur (défaut : le principal)")
    ap.add_argument("--activate-without-test", action="store_true",
                    help="oriente le domaine tout de suite, sans essai par l'IT de l'école (journalisé)")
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
        if not (a.oidc or a.saml):
            return 0
        if a.oidc and (not a.client_id or not a.client_secret_env or not os.environ.get(a.client_secret_env)):
            print("OIDC : --client-id et --client-secret-env (variable remplie) sont requis", file=sys.stderr)
            return 2
        protocol = "oidc" if a.oidc else "saml"
        row = setup.save(s, org, protocol=protocol, domain=domain, source_url=a.oidc or a.saml,
                         client_id=a.client_id if a.oidc else None,
                         client_secret=os.environ.get(a.client_secret_env or "") if a.oidc else None)
        log_action(s, action="sso.setup_save", resource_type="organization", resource_id=org.id,
                   details={"protocol": protocol, "domain": domain, "via": "script"})
        if a.activate_without_test:
            setup.activate(s, org, row, without_test=True)
            log_action(s, action="sso.setup_activate", resource_type="organization", resource_id=org.id,
                       details={"protocol": protocol, "domain": domain, "via": "script", "untested": True})
            print(f"fournisseur {protocol.upper()} {row.idp_alias} lié, orientation : {domain} (sans essai)")
        else:
            print(f"fournisseur {protocol.upper()} {row.idp_alias} lié, à essayer puis activer par l'IT (IT > Sign-in)")
        s.commit()
        return 0
    except setup.SetupError as e:
        s.rollback()
        print(f"refusé : {e.reason} {e.detail}".rstrip(), file=sys.stderr)
        return 1
    except KeycloakError as e:
        print(f"Keycloak : {e}", file=sys.stderr)
        return 1
    finally:
        s.close()
        kc.close()


if __name__ == "__main__":
    sys.exit(main())
