"""Point 13 : les vues d'école, la fiche élève et le message famille se lisent matière par
matière (maths par défaut) depuis que maths et sciences coexistent."""
from datetime import date

from src.api import department_service as dept
from src.api import leadership_service as lead
from src.api import views_service
from src.models.base import CompetencyStatus, PlanActionKind, PlanActionStatus, PlanConfidence, PlanStatus, Subject
from src.models.competency import Competency
from src.models.measurement import StudentCompetencyAbility
from src.models.org import Classroom, StudentClassroom
from src.models.plan import PlanAction, PlanActionMember, WeeklyPlan
from src.models.base import MemberSource
from tests.phase_d_fixtures import auth, build, teardown


def _science(s, ids):
    sci = Classroom(school_id=ids["a1"], name="4A Science", grade=4, subject="SCI")
    s.add(sci); s.flush()
    comp = Competency(code="SCI.G4.TEST", label_en="Name states of matter", label_ar="حالات المادة", subject="SCI",
                      grade=4, difficulty_prior=1500.0, status=CompetencyStatus.ACTIVE)
    s.add(comp); s.flush()
    s.add(StudentClassroom(student_id=ids["child"], classroom_id=sci.id))
    p = WeeklyPlan(school_id=ids["a1"], classroom_id=sci.id, week_start=date(2026, 11, 9), status=PlanStatus.ACTIVE)
    s.add(p); s.flush()
    a = PlanAction(plan_id=p.id, school_id=ids["a1"], kind=PlanActionKind.RETEACH, rank=1, root_cause_competency_id=comp.id,
                   blocked_competency_id=comp.id, confidence=PlanConfidence.MEASURED, because_en="b", because_ar="ب",
                   status=PlanActionStatus.PROPOSED)
    s.add(a); s.flush()
    s.add(PlanActionMember(action_id=a.id, student_id=ids["child"], school_id=ids["a1"], source=MemberSource.ATLAS))
    s.add(StudentCompetencyAbility(student_id=ids["child"], competency_id=comp.id, school_id=ids["a1"],
                                   ability_elo=1200.0, confidence=0.7, n_direct=3))
    s.commit()
    return sci, comp


def test_school_views_are_read_one_subject_at_a_time():
    client, ids, s = build()
    try:
        sci, comp = _science(s, ids)
        math_ev = lead.school_evidence(s, ids["a1"], since=date(2026, 10, 1), until=date(2026, 12, 31))
        sci_ev = lead.school_evidence(s, ids["a1"], since=date(2026, 10, 1), until=date(2026, 12, 31), subject="SCI")
        assert math_ev["subject"] == "MATH" and {x["code"] for x in math_ev["subjects"]} == {"MATH", "SCI"}
        grades = lambda ev: {g["grade"] for g in ev["grades"]}
        assert grades(sci_ev) == {4} and 5 not in grades(sci_ev)            # seule la 4A Science
        rev = dept.department_review(s, ids["a1"], 4, date(2026, 11, 1), "SCI")
        assert [c["name"] for c in rev["classes"]] == ["4A Science"]
        assert "4A Science" not in [c["name"] for c in dept.department_review(s, ids["a1"], 4, date(2026, 11, 1))["classes"]]
        ov = views_service.school_overview(s, ids["a1"])
        assert "4A Science" not in [c["name"] for c in ov["classes"]]
        assert [c["name"] for c in views_service.school_overview(s, ids["a1"], "SCI")["classes"]] == ["4A Science"]
        # décisions par matière
        d = dept.record_decision(s, school_id=ids["a1"], grade=4, month=date(2026, 11, 1), text="Sciences : revoir",
                                 root_cause_competency_id=None, by=ids["lead"], subject="SCI")
        s.commit()
        assert d in dept.decisions(s, ids["a1"], 4, "SCI") and d not in dept.decisions(s, ids["a1"], 4, "MATH")
        # fiche élève : matière demandée, liste des matières de l'élève
        prof = views_service.student_profile(s, ids["child"], "SCI")
        assert prof["subject"] == "SCI" and {c["code"] for c in prof["competencies"]} == {"SCI.G4.TEST"}
        assert "SCI.G4.TEST" not in {c["code"] for c in views_service.student_profile(s, ids["child"])["competencies"]}
        assert {x["code"] for x in prof["subjects"]} == {"MATH", "SCI"}
    finally:
        teardown()


def test_subject_param_keeps_tenant_isolation():
    client, ids, s = build()
    try:
        _science(s, ids)
        # la direction d'une autre organisation n'accède pas aux preuves, même par matière
        assert client.get(f"/schools/{ids['a1']}/evidence?subject=SCI", headers=auth(ids["lead_b"])).status_code == 403
        assert client.get(f"/schools/{ids['a1']}/evidence?subject=SCI", headers=auth(ids["ped"])).status_code == 200
        r = client.get(f"/schools/{ids['a1']}/department-review?grade=4&subject=SCI", headers=auth(ids["lead"]))
        assert r.status_code == 200 and r.json()["subject"] == "SCI"
        assert client.get(f"/schools/{ids['a1']}/department-review?grade=4&subject=SCI", headers=auth(ids["lead_b"])).status_code == 403
        ok = client.post(f"/schools/{ids['a1']}/department-decisions", headers=auth(ids["lead"]),
                         json={"grade": 4, "text": "Sciences", "subject": "sci"})
        assert ok.status_code == 201 and ok.json()["subject"] == "SCI"
        fam = client.get(f"/students/{ids['child']}/family-summary?subject=SCI", headers=auth(ids["parent"]))
        assert fam.status_code == 200 and fam.json()["subject"] == "SCI"
        assert client.get(f"/students/{ids['child']}/family-summary?subject=SCI", headers=auth(ids["t4x"])).status_code == 403
        assert client.get(f"/organizations/{ids['org_a']}/overview?subject=SCI", headers=auth(ids["ga"])).json()["subject"] == "SCI"
    finally:
        teardown()
