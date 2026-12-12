"""Cron HORAIRE : message famille mensuel aux écoles qui l'ont activé (refonte D4).

Part le premier jour de semaine réglé du mois (créneau du message hebdomadaire B6) et résume le
mois écoulé. Idempotent (journal d'audit par parent, élève et mois). Usage :
  python scripts/send_family_update.py [--dry-run] [--now 2026-12-07T03:00:00Z] [--school <uuid>]
Variables : WEB_BASE_URL (liens), SMTP_* / POSTMARK_TOKEN / EMAIL_FROM (sender ; sinon Noop).
"""
import argparse
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.db import SessionLocal, make_engine
from src.notify.email import build_email_sender
from src.notify.family import send_due


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--now", help="instant UTC ISO 8601 (défaut : maintenant)")
    p.add_argument("--school", help="forcer l'envoi pour cette école (UUID), quel que soit le créneau")
    args = p.parse_args()
    now = datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else datetime.now(timezone.utc)
    web_base = os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")
    with SessionLocal(bind=make_engine()) as s:
        rep = send_due(s, build_email_sender(), now=now, web_base=web_base, dry_run=args.dry_run,
                       force_school_id=uuid.UUID(args.school) if args.school else None)
        if not args.dry_run:
            s.commit()
    tag = "[dry-run] " if args.dry_run else ""
    print(f"{tag}{rep.checked_schools} écoles, {len(rep.due_schools)} au créneau, {len(rep.sent)} e-mail(s), "
          f"{rep.skipped_already} déjà envoyé(s), {rep.skipped_opt_out} école(s) sans opt-in")
    for e in rep.sent:
        print(f"  → {e}")


if __name__ == "__main__":
    main()
