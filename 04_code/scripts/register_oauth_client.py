"""Enregistre à la main un client du connecteur d'assistants (phase J, J6).

La plupart des assistants s'enregistrent seuls (enregistrement dynamique). Certains demandent un
identifiant de client fourni d'avance : Microsoft 365 Copilot (coffre OAuth du portail développeur),
ou Claude quand on remplit « Advanced settings ». Ce script crée ce client et affiche son
identifiant. Client public : il n'y a pas de secret, la preuve est le PKCE.

    .venv/bin/python scripts/register_oauth_client.py --name "Microsoft 365 Copilot" \\
        --redirect https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect [--dry-run]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy.orm import Session  # noqa: E402

from src.db import make_engine  # noqa: E402
from src.rbac import connector as cx  # noqa: E402


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--name", required=True, help="nom montré à l'enseignant sur l'écran d'accord")
    ap.add_argument("--redirect", action="append", required=True, help="adresse de retour (répétable, 5 au plus)")
    ap.add_argument("--dry-run", action="store_true", help="vérifie sans rien créer")
    a = ap.parse_args(argv)
    bad = [u for u in a.redirect if not cx.valid_redirect(u)]
    if bad or len(a.redirect) > cx.MAX_REDIRECTS:
        print("adresse de retour refusée (https, ou http vers localhost ; sans fragment ; 5 au plus) : " + ", ".join(bad), file=sys.stderr)
        return 2
    base = cx.public_base()
    if a.dry_run:
        print(f"[dry-run] client « {a.name} », retours : {', '.join(a.redirect)}")
        return 0
    with Session(bind=make_engine()) as s:
        client = cx.register(s, a.name, a.redirect)
        print(f"client_id       : {client.client_id}")
    print("client_secret   : aucun (client public, PKCE obligatoire)")
    print(f"authorization   : {base}/oauth/authorize")
    print(f"token           : {base}/oauth/token")
    print("scope           : exercises results")
    print(f"serveur MCP     : {cx.resource_url()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
