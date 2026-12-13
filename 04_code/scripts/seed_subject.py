"""Charge une banque de matière (data/subjects/<CODE>.json) en base.

    .venv/bin/python scripts/seed_subject.py --subject SCI [--dry-run]
    .venv/bin/python scripts/seed_subject.py --list

Idempotent : compétences et prérequis mis à jour, questions nouvelles créées en `ai_generated`,
questions modifiées dans la banque → nouvelle version. Voir src/items/subject_seed.py.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.db import SessionLocal, make_engine  # noqa: E402
from src.items import subject_bank  # noqa: E402
from src.items.subject_seed import seed_subject  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--subject", help="code de la banque (ex. SCI)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--list", action="store_true", help="banques disponibles")
    a = ap.parse_args()
    if a.list or not a.subject:
        print("Banques :", ", ".join(subject_bank.available_banks()) or "aucune")
        return
    with SessionLocal(bind=make_engine()) as s:
        rep = seed_subject(s, a.subject, dry_run=a.dry_run)
    print(json.dumps({"dry_run": a.dry_run, **rep.as_dict()}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
