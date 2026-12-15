#!/usr/bin/env python3
"""Durées de conservation (Q59) : comptes individuels inactifs depuis 24 mois (avertis 30 jours
avant), journal d'audit au-delà de 12 mois. Voir `src/compliance/retention.py`.

  python scripts/apply_retention.py              # essai à blanc : ce qui serait fait
  python scripts/apply_retention.py --execute    # avertit, efface, purge (cron chaque nuit)
"""
import argparse
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.compliance.retention import apply  # noqa: E402
from src.db import SessionLocal, make_engine  # noqa: E402
from src.notify.email import build_email_sender  # noqa: E402
from src.notify.templates import inactivity_warning_email  # noqa: E402


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--execute", action="store_true", help="agir (sinon : essai à blanc)")
    p.add_argument("--now", help="date ISO pour un essai (défaut : maintenant)")
    a = p.parse_args()
    now = datetime.fromisoformat(a.now).replace(tzinfo=timezone.utc) if a.now else None
    link = os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/") + "/login"
    sender = build_email_sender() if a.execute else None

    def send(user, delete_on):
        subject, html, text = inactivity_warning_email(delete_on.strftime("%d %B %Y"), link)
        sender.send(to=user.email, subject=subject, html=html, text=text)

    with SessionLocal(bind=make_engine()) as s:
        rep = apply(s, now=now, execute=a.execute, send=send if a.execute else None)
        if a.execute:
            s.commit()
    mode = "fait" if a.execute else "essai à blanc"
    print(f"[retention] {mode} : {len(rep.warned)} avertis, {len(rep.erased)} effacés, "
          f"{rep.reset} revenus, {rep.audit_deleted} lignes du journal au-delà de 12 mois")


if __name__ == "__main__":
    main()
