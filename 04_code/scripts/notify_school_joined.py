"""K11 : prévient les enseignants individuels dont l'école vient de devenir cliente. À lancer une
fois le domaine de l'organisation renseigné. Rejouable : personne n'est prévenu deux fois.

    .venv/bin/python scripts/notify_school_joined.py --domain alnoor.example [--dry-run]
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from src.db import make_engine  # noqa: E402
from src.models.org import AppUser, Organization  # noqa: E402
from src.notify.email import build_email_sender  # noqa: E402
from src.onboarding import school_link  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--domain", required=True, help="domaine de l'organisation cliente")
    ap.add_argument("--dry-run", action="store_true", help="compte sans écrire ni envoyer")
    args = ap.parse_args()
    with Session(bind=make_engine()) as s:
        org = s.execute(select(Organization).where(Organization.domain == args.domain.strip().lower())).scalar_one_or_none()
        if org is None:
            print("organisation introuvable pour ce domaine")
            return 1
        if args.dry_run:
            users = s.execute(select(AppUser).where(AppUser.email.like(f"%@{org.domain}"))).scalars().all()
            print(f"{org.name} : {sum(1 for u in users if school_link.offer(s, u)['available'])} enseignant(s) à prévenir")
            return 0
        n = school_link.notify(s, org, build_email_sender(), os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/"))
    print(f"{org.name} : {n} enseignant(s) prévenu(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
