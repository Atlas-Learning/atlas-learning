"""Q18 (tranché le 2026-12-12) — MAU / QAU : une seule définition de l'usage pour tous les écrans."""
from datetime import datetime, timezone

from src.api import activity
from src.audit import log_action
from tests.phase_d_fixtures import build, teardown


def test_mau_qau_teachers_students_and_classes():
    client, ids, s = build()
    try:
        nov11 = datetime(2026, 11, 11, tzinfo=timezone.utc)
        u = activity.active_users(s, [ids["a1"]], now=nov11)
        # t4a a ouvert un check-in le 6/11 ; élèves : réponses du 20/10, du 3/11 et du 10/11 (toutes < 30 jours)
        assert u["teachers"] == {"mau": 1, "qau": 1, "total": 2}
        assert u["students"] == {"mau": 3, "qau": 3, "total": 18}
        # une action journalisée suffit à rendre un enseignant actif (t4b corrige un groupe)
        log_action(s, action="plan_action.members", school_id=ids["a1"], user_id=ids["t4b"])
        s.commit()
        now = datetime.now(timezone.utc)
        assert activity.active_users(s, [ids["a1"]], now=now)["teachers"]["mau"] >= 1
        # 25 janvier : plus personne en MAU ; QAU = réponses de novembre (celle du 20/10 a plus de 90 jours)
        later = activity.active_users(s, [ids["a1"]], now=datetime(2027, 1, 25, tzinfo=timezone.utc))
        assert later["students"]["mau"] == 0 and later["students"]["qau"] == 2
        cls = activity.class_activity(s, [ids["c4a"], ids["c4b"]], now=nov11)
        assert cls["month"] == {ids["c4a"]} and cls["quarter"] == {ids["c4a"]}
    finally:
        teardown()
