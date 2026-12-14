"""Retours du test des 11 rôles (2026-12) — lot A : les chiffres concordent d'un écran à l'autre."""
import uuid

from sqlalchemy import select

from src.api import plan_service, session_service, views_service
from src.models.homework import Homework  # noqa: F401  (enregistre le modèle)
from src.models.measurement import StudentCompetencyAbility
from src.models.session import AssessmentSession
from src.restitution import mastery
from tests.phase_d_fixtures import auth, build, teardown


def test_one_mastery_rule_for_map_profile_and_parent():
    """D1 : mesuré = réponses directes ET confiance ≥ 0,5. Une seule bonne réponse peu sûre au-dessus
    du seuil est « probablement maîtrisé » (hachuré) partout, jamais « maîtrisé »."""
    client, ids, s = build()
    try:
        st = ids["child"]
        s.add(StudentCompetencyAbility(student_id=st, competency_id=ids["F4"], school_id=ids["a1"],
                                       ability_elo=1580.0, confidence=0.3, n_direct=1))
        s.commit()
        assert mastery.state(s.get(StudentCompetencyAbility, (st, ids["F4"]))) == "estimated"
        prof = views_service.student_profile(s, st)
        f4 = next(c for c in prof["competencies"] if c["ability_elo"] == 1580.0)
        assert f4["measured"] is False and f4["mastered"] is False
        traj = views_service.student_trajectory(s, st)
        r4 = [c for c in prof["competencies"] if c["mastered"]]
        assert traj["n_mastered"] == len(r4)                       # parent = fiche
        assert traj["n_mastered_estimated"] >= 1                   # compté à part
        matrix = views_service.class_matrix(s, ids["c4a"])
        row = next(x for x in matrix["students"] if x["student_id"] == str(st))
        assert row["n_mastered"] == len(r4)                         # carte = fiche
    finally:
        teardown()


def test_priorities_use_the_plan_rule_and_explain_absence():
    """H2/H3 : une étape au plan affiche la taille du groupe du plan ; les autres, le compte en direct
    et la raison ; « Add to this week » l'ajoute, réservé à l'enseignant de la classe."""
    client, ids, s = build()
    try:
        # élèves de 4B bloqués sur R4 (prérequis) : de quoi former un groupe en direct
        from src.api.views_service import _class_student_ids
        for sid in list(_class_student_ids(s, ids["c4b"]))[:3]:
            s.merge(StudentCompetencyAbility(student_id=sid, competency_id=ids["R4"], school_id=ids["a1"],
                                             ability_elo=1300.0, confidence=0.8, n_direct=3))
            s.merge(StudentCompetencyAbility(student_id=sid, competency_id=ids["B4"], school_id=ids["a1"],
                                             ability_elo=1300.0, confidence=0.8, n_direct=3))
        s.commit()
        gaps = client.get(f"/classrooms/{ids['c4b']}/gaps", headers=auth(ids["t4b"])).json()["gaps"]
        assert gaps
        plan = plan_service.active_plan(s, ids["c4b"])
        acts = {a["root_cause"]["code"]: a for a in plan_service.plan_payload(s, plan)["actions"]}
        for g in gaps:
            if g["in_plan"]:
                assert g["student_count"] == acts[g["root_cause"]]["n_members"]
            else:
                assert g["not_in_plan_reason"] in ("plan_full", "new_since_plan")
        missing = [g for g in gaps if not g["in_plan"]]
        if missing:
            url = f"/classrooms/{ids['c4b']}/plan/actions"
            body = {"root_cause": missing[0]["root_cause"]}
            assert client.post(url, json=body, headers=auth(ids["t4a"])).status_code == 403
            assert client.post(url, json=body, headers=auth(ids["lead_b"])).status_code == 403
            r = client.post(url, json=body, headers=auth(ids["t4b"]))
            assert r.status_code == 200 and r.json()["n_members"] == missing[0]["live_count"]
            assert client.post(url, json=body, headers=auth(ids["t4b"])).status_code == 409   # déjà au plan
    finally:
        teardown()


def test_checkin_stops_at_15_and_homework_has_no_exit_question():
    client, ids, s = build()
    try:
        sess = AssessmentSession(student_id=ids["child"], school_id=ids["a1"], checkin_id=uuid.uuid4())
        cfg = session_service.session_config(s, sess)
        assert cfg.max_items == 15 and cfg.max_time_s == 720.0
        free = AssessmentSession(student_id=ids["child"], school_id=ids["a1"])
        assert session_service.session_config(s, free).max_items == 15   # retours test 3 : session libre = check-in
        from src.api.school_items_service import exit_question
        hw_sess = AssessmentSession(student_id=ids["child"], school_id=ids["a1"], homework_id=uuid.uuid4())
        assert exit_question(s, hw_sess) is None
    finally:
        teardown()
