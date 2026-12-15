"""Q59 : durées de conservation appliquées par le code (conditions, §7)."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.compliance import retention
from src.models.audit import AuditLog
from src.models.identity import AuthSession, TermsAcceptance
from src.models.measurement import School
from src.models.org import AppUser
from src.onboarding import individual as ind
from tests.phase_d_fixtures import build, teardown

NOW = datetime.now(timezone.utc)


def _teacher(s, email, last):
    u = ind.create_teacher(s, email=email, accepted_version=ind.TERMS_VERSION, first_name="T", lang="en", via="test")
    s.flush()
    for t in s.execute(select(TermsAcceptance).where(TermsAcceptance.user_id == u.id)).scalars():
        t.accepted_at = last
    s.commit()
    return u


def test_inactive_individual_account_is_warned_then_erased_and_a_return_cancels(monkeypatch):
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    client, ids, s = build()
    try:
        old = _teacher(s, "old@gmail.com", NOW - timedelta(days=710))
        back = _teacher(s, "back@gmail.com", NOW - timedelta(days=710))
        fresh = _teacher(s, "fresh@gmail.com", NOW - timedelta(days=100))
        sent = []
        rep = retention.apply(s, now=NOW, execute=True, send=lambda u, d: sent.append((u.email, d)))
        s.commit()
        assert sorted(e for e, _ in sent) == ["back@gmail.com", "old@gmail.com"] and rep.erased == []
        assert all(d >= NOW + timedelta(days=30) for _, d in sent)
        # « back » se reconnecte : l'avertissement est annulé
        s.add(AuthSession(user_id=back.id, token_hash="h" * 64, method="oidc:google", created_at=NOW + timedelta(days=5),
                          last_used_at=NOW + timedelta(days=5), expires_at=NOW + timedelta(days=40), idle_seconds=3600))
        s.commit()
        rep = retention.apply(s, now=NOW + timedelta(days=31), execute=True, send=lambda u, d: None)
        s.commit()
        assert rep.erased == [str(old.id)] and rep.reset == 1
        s.expire_all()
        assert s.get(AppUser, old.id) is None and s.get(AppUser, back.id).retention_warned_at is None
        assert s.get(AppUser, fresh.id) is not None
        erased = [a for a in s.execute(select(AuditLog).where(AuditLog.action == "account.deleted")).scalars()]
        assert erased and erased[-1].details["reason"] == "inactive_24_months"
    finally:
        teardown()


def test_dry_run_changes_nothing_and_audit_log_kept_12_months_except_legal_hold(monkeypatch):
    monkeypatch.setenv("ATLAS_SIGNUP_OPEN", "1")
    client, ids, s = build()
    try:
        _teacher(s, "old@gmail.com", NOW - timedelta(days=800))
        held = s.get(School, ids["a1"])
        held.legal_hold = NOW
        s.add_all([AuditLog(action="x.old", created_at=NOW - timedelta(days=400)),
                   AuditLog(action="x.held", school_id=held.id, created_at=NOW - timedelta(days=400)),
                   AuditLog(action="x.recent", created_at=NOW - timedelta(days=10))])
        s.commit()
        rep = retention.apply(s, now=NOW, execute=False)
        assert len(rep.warned) == 1 and rep.audit_deleted >= 1      # x.old et les traces anciennes du jeu d'essai
        s.expire_all()
        assert s.execute(select(AppUser).where(AppUser.email == "old@gmail.com")).scalar_one().retention_warned_at is None
        retention.apply(s, now=NOW, execute=True, send=lambda u, d: None)
        s.commit()
        left = {a.action for a in s.execute(select(AuditLog).where(AuditLog.action.like("x.%"))).scalars()}
        assert left == {"x.held", "x.recent"}
    finally:
        teardown()
