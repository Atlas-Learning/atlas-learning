"""Refonte D4 — résumé famille (écran P1) et message mensuel opt-in.

« Fait quand » : débloqué ce mois, en cours, activité de 5 min, EN/AR, aucun classement ; envoi
mensuel par `src/notify/`, opt-in de l'école. RBAC : parent lié, enseignant de l'élève (aperçu
E6), jamais un autre parent ni une autre école (invariant 7).
"""
import json
from datetime import date, datetime, timezone

from src.api.family_service import family_summary
from src.models.measurement import School
from src.notify import family as family_mail
from src.notify.email import FakeEmailSender
from tests.phase_d_fixtures import auth, build, teardown


def test_summary_unlocked_this_month_working_on_and_no_comparison():
    client, ids, s = build()
    try:
        r = client.get(f"/students/{ids['child']}/family-summary?month=2026-11", headers=auth(ids["parent"]))
        assert r.status_code == 200
        body = r.json()
        assert body["school_name"] == "A1" and body["month"] == "2026-11"
        # preuve unlocked (re-check clos le 6 novembre) sur la racine R4
        unlocked = body["unlocked_this_month"]
        assert [(u["code"], u["source"]) for u in unlocked] == [("M.G4.EQ", "after_lesson")]
        w = body["working_on"]
        assert w["root_cause"]["code"] == "M.G4.ADD" and w["class_grade"] == 4 and w["expected_now"] is True
        assert w["home_activity"] is None or w["home_activity"]["minutes"] == 5
        assert body["term_unlocked"] in (0, 1)        # dépend de l'horloge (fenêtre de 90 jours)
        # ni note, ni rang, ni moyenne, ni autre élève
        raw = json.dumps(body)
        for k in ("rank", "percentile", "mean", "average", "class_avg", "score"):
            assert k not in raw
        assert body["note"].startswith("Sent by the school once a month")
        # octobre : rien de débloqué
        oct_ = client.get(f"/students/{ids['child']}/family-summary?month=2026-10", headers=auth(ids["parent"])).json()
        assert oct_["unlocked_this_month"] == []
    finally:
        teardown()


def test_summary_rbac():
    client, ids, _ = build()
    try:
        url = f"/students/{ids['child']}/family-summary"
        for who in ("parent", "t4a", "ped", "lead", "sup"):
            assert client.get(url, headers=auth(ids[who])).status_code == 200, who
        for who in ("t4b", "ga", "lead_b", "t4x"):
            assert client.get(url, headers=auth(ids[who])).status_code == 403, who
        assert client.get(f"/students/{ids['st4z']}/family-summary", headers=auth(ids["parent"])).status_code == 403
        assert client.get(url + "?month=bad", headers=auth(ids["parent"])).status_code == 400
    finally:
        teardown()


def test_monthly_send_is_opt_in_due_once_and_idempotent():
    client, ids, s = build()
    try:
        sender = FakeEmailSender()
        # A1 : AE → lundi 7 h Dubaï. Lundi 7 décembre 2026, 03:00 UTC = 07:00 Dubaï, premier lundi du mois.
        now = datetime(2026, 12, 7, 3, 0, tzinfo=timezone.utc)
        rep = family_mail.send_due(s, sender, now=now, web_base="http://w")
        assert rep.sent == [] and rep.skipped_opt_out >= 1                 # pas d'opt-in : rien
        s.get(School, ids["a1"]).family_mail_enabled = True
        s.commit()
        rep = family_mail.send_due(s, sender, now=now, web_base="http://w")
        assert rep.sent == ["parent@x.io"] and len(sender.sent) == 1
        msg = sender.sent[0]
        assert "2026-11" in msg["subject"] and "No grades" in msg["html"] and 'dir="rtl"' in msg["html"]
        assert f"http://w/parent/{ids['child']}" in msg["html"]
        s.commit()
        again = family_mail.send_due(s, sender, now=now, web_base="http://w")
        assert again.sent == [] and again.skipped_already == 1             # idempotent
        # deuxième lundi du mois : pas le créneau
        assert family_mail.send_due(s, sender, now=datetime(2026, 12, 14, 3, tzinfo=timezone.utc),
                                    web_base="http://w").due_schools == []
    finally:
        teardown()


def test_settings_toggle_and_admin_trigger():
    client, ids, s = build()
    try:
        url = f"/schools/{ids['a1']}/settings"
        assert client.get(url, headers=auth(ids["ped"])).json()["family_mail_enabled"] is False
        r = client.patch(url, json={"family_mail_enabled": True}, headers=auth(ids["ped"]))
        assert r.status_code == 200 and r.json()["family_mail_enabled"] is True
        assert client.patch(url, json={"family_mail_enabled": True}, headers=auth(ids["t4a"])).status_code == 403
        from src.api.routers.family import get_family_sender
        from src.api.app import app
        fake = FakeEmailSender()
        app.dependency_overrides[get_family_sender] = lambda: fake
        r = client.post(f"/admin/notify/family-update?dry_run=true&school_id={ids['a1']}", headers=auth(ids["sup"]))
        assert r.status_code == 200 and r.json()["recipients"] == ["parent@x.io"] and fake.sent == []
        assert client.post("/admin/notify/family-update", headers=auth(ids["ped"])).status_code == 403
    finally:
        teardown()


def test_ai_import_setting_is_off_by_default_and_it_admin_only():
    """Q24 (G5) : l'import IA des documents de l'école est désactivé par défaut et ne se règle
    que dans les paramètres de l'admin IT (ou par le super admin) ; jamais pour une autre école."""
    client, ids, s = build()
    try:
        url = f"/schools/{ids['a1']}/settings"
        assert client.get(url, headers=auth(ids["it"])).json()["ai_import_enabled"] is False
        # la direction règle le message famille, pas l'IA
        assert client.patch(url, json={"ai_import_enabled": True}, headers=auth(ids["ped"])).status_code == 403
        assert client.patch(url, json={"ai_import_enabled": True}, headers=auth(ids["t4a"])).status_code == 403
        r = client.patch(url, json={"ai_import_enabled": True}, headers=auth(ids["it"]))
        assert r.status_code == 200 and r.json()["ai_import_enabled"] is True
        assert s.get(School, ids["a1"]).ai_import_enabled is True
        # isolation tenant : l'admin IT de l'organisation A ne touche pas une école d'une autre organisation
        assert client.patch(f"/schools/{ids['b1']}/settings", json={"ai_import_enabled": True},
                            headers=auth(ids["it"])).status_code == 403
        assert client.patch(url, json={"ai_import_enabled": False}, headers=auth(ids["sup"])).json()["ai_import_enabled"] is False
    finally:
        teardown()
