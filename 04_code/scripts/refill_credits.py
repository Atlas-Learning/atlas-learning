"""Recharge mensuelle des crédits IA (phase K, K6). À lancer le 1er de chaque mois, peu après
minuit à l'heure des Émirats (cron : `5 20 28-31 * *` en UTC, le script ne fait rien si le mois
n'a pas changé). Sans effet la seconde fois : une clé unique par compte et par mois.

Le forfait est aussi écrit à la première lecture du solde : ce script garantit seulement que la
ligne « crédits du mois » porte la date du 1er, même pour un compte qui ne s'est pas connecté.

    .venv/bin/python scripts/refill_credits.py [--dry-run]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy.orm import Session  # noqa: E402

from src.api import credits_service  # noqa: E402
from src.db import make_engine  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="compte sans écrire")
    args = ap.parse_args()
    with Session(bind=make_engine()) as s:
        n = credits_service.refill_all(s)
        if args.dry_run:
            s.rollback()
        else:
            s.commit()
    print(f"{credits_service.period_of()} : {n} forfait(s) {'à écrire' if args.dry_run else 'écrit(s)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
