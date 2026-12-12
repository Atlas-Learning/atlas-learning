"""Fixture commune aux tests de la phase D (département, direction, groupe, famille, ops).

Deux organisations, trois écoles :
- org A « Groupe A » : école A1 (4A, 4B, 4C en grade 4 ; 5A en grade 5), école A2 (4X) ;
- org B : école B1 (4Z).

Plans actifs en novembre 2026 sur les classes de grade 4 de A1, avec des membres, une action faite
avec re-check clos (preuves : 2 débloqués sur 3 re-mesurés, 1 absent) et une action faite avec
re-check planifié. Comptes : enseignants de 4A et 4B, coordinateur grade 4 de A1, direction A1,
admin IT org A, groupe org A, coordinateur grade 4 de B1, parent d'un élève de 4A, super admin.
"""
import sys
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from src.api.app import app, get_db
from src.models import department as _dep  # noqa: F401  (enregistre toutes les tables)
from src.models.base import (
    AnswerFormat, Base, CheckInKind, CheckInStatus, CompetencyStatus, EdgeType, ItemStatus, MemberSource,
    PlanActionKind, PlanActionStatus, PlanConfidence, PlanStatus, ProofOutcome, Role, Subject, WeightSource,
)
from src.models.checkin import CheckIn
from src.models.competency import Competency, CompetencyPrerequisite
from src.models.item import Item
from src.models.measurement import Response, School, Student, StudentCompetencyAbility
from src.models.org import (
    AppUser, Classroom, DeptLeadScope, Membership, Organization, ParentStudent, StudentClassroom,
    TeacherClassroom,
)
from src.models.plan import PlanAction, PlanActionMember, Proof, WeeklyPlan
from src.rbac.auth import make_token

NOV = date(2026, 11, 1)


def auth(uid):
    return {"Authorization": f"Bearer {make_token(str(uid))}"}


def _dt(y, m, d, h=10):
    return datetime(y, m, d, h, tzinfo=timezone.utc)


def build():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    event.listen(engine, "connect", lambda c, r: c.execute("PRAGMA foreign_keys=ON"))
    Base.metadata.create_all(engine)
    s = Session(bind=engine)

    org_a, org_b = Organization(name="Groupe A", seats=60), Organization(name="Groupe B")
    s.add_all([org_a, org_b]); s.flush()
    a1 = School(name="A1", organization_id=org_a.id, country="AE")
    a2 = School(name="A2", organization_id=org_a.id, country="SA")
    b1 = School(name="B1", organization_id=org_b.id)
    s.add_all([a1, a2, b1]); s.flush()
    c4a, c4b, c4c = (Classroom(school_id=a1.id, name=n, grade=4) for n in ("4A", "4B", "4C"))
    c5a = Classroom(school_id=a1.id, name="5A", grade=5)
    c4x = Classroom(school_id=a2.id, name="4X", grade=4)
    c4z = Classroom(school_id=b1.id, name="4Z", grade=4)
    s.add_all([c4a, c4b, c4c, c5a, c4x, c4z]); s.flush()

    def comp(code, grade, en, ar):
        c = Competency(code=code, label_en=en, label_ar=ar, subject=Subject.MATH, grade=grade,
                       difficulty_prior=1500.0, status=CompetencyStatus.ACTIVE)
        s.add(c); s.flush()
        return c
    R3 = comp("M.G3.R", 3, "Multiplication facts", "حقائق الضرب")
    R4 = comp("M.G4.EQ", 4, "Equivalent fractions", "الكسور المتكافئة")
    B4 = comp("M.G4.ADD", 4, "Add unlike fractions", "جمع الكسور المختلفة")
    F4 = comp("M.G4.FAC", 4, "Find factors", "إيجاد العوامل")
    s.add_all([CompetencyPrerequisite(source_id=R4.id, target_id=B4.id, edge_type=EdgeType.HARD,
                                      correlation_strength=0.8, weight_source=WeightSource.EXPERT),
               CompetencyPrerequisite(source_id=R3.id, target_id=F4.id, edge_type=EdgeType.HARD,
                                      correlation_strength=0.8, weight_source=WeightSource.EXPERT)])
    item = Item(competency_id=R4.id, content_en={"stem": "q", "options": ["1", "2"], "answer": "1"},
                answer_format=AnswerFormat.MCQ, difficulty_prior=1500.0, status=ItemStatus.ACTIVE, ar_validated=True)
    s.add(item); s.flush()

    def students(school, cls, n, prefix):
        out = []
        for i in range(n):
            st = Student(school_id=school.id, classroom_id=cls.id, external_ref=f"{prefix}-{i:02d}")
            s.add(st); s.flush()
            s.add(StudentClassroom(student_id=st.id, classroom_id=cls.id)); out.append(st)
        return out
    st4a, st4b, st4c = students(a1, c4a, 6, "4A"), students(a1, c4b, 5, "4B"), students(a1, c4c, 4, "4C")
    st5a, st4x, st4z = students(a1, c5a, 3, "5A"), students(a2, c4x, 4, "4X"), students(b1, c4z, 3, "4Z")

    def user(email):
        u = AppUser(email=email); s.add(u); s.flush()
        return u
    t4a, t4b, t4x = user("t4a@a1.io"), user("t4b@a1.io"), user("t4x@a2.io")
    lead, ped, it, ga, lead_b, parent, sup = (user(e) for e in (
        "lead@a1.io", "ped@a1.io", "it@a.io", "ga@a.io", "lead@b1.io", "parent@x.io", "ops@atlas.io"))
    m_lead = Membership(user_id=lead.id, role=Role.DEPT_LEAD, school_id=a1.id)
    m_lead_b = Membership(user_id=lead_b.id, role=Role.DEPT_LEAD, school_id=b1.id)
    s.add_all([m_lead, m_lead_b]); s.flush()
    s.add_all([
        Membership(user_id=t4a.id, role=Role.TEACHER, school_id=a1.id), TeacherClassroom(user_id=t4a.id, classroom_id=c4a.id),
        Membership(user_id=t4b.id, role=Role.TEACHER, school_id=a1.id), TeacherClassroom(user_id=t4b.id, classroom_id=c4b.id),
        Membership(user_id=t4x.id, role=Role.TEACHER, school_id=a2.id), TeacherClassroom(user_id=t4x.id, classroom_id=c4x.id),
        DeptLeadScope(membership_id=m_lead.id, grade=4), DeptLeadScope(membership_id=m_lead_b.id, grade=4),
        Membership(user_id=ped.id, role=Role.PED_ADMIN, school_id=a1.id),
        Membership(user_id=it.id, role=Role.IT_ADMIN, organization_id=org_a.id),
        Membership(user_id=ga.id, role=Role.GROUP_ADMIN, organization_id=org_a.id),
        Membership(user_id=parent.id, role=Role.PARENT, organization_id=org_a.id),
        ParentStudent(user_id=parent.id, student_id=st4a[0].id, source="staff"),
        Membership(user_id=sup.id, role=Role.SUPER_ADMIN),
    ])

    def plan(cls, week, school=a1):
        p = WeeklyPlan(school_id=school.id, classroom_id=cls.id, week_start=week, status=PlanStatus.ACTIVE,
                       generated_at=_dt(week.year, week.month, week.day))
        s.add(p); s.flush()
        return p

    def action(p, rank, root, blocked, members, status=PlanActionStatus.PROPOSED, done_at=None,
               confidence=PlanConfidence.MEASURED):
        a = PlanAction(plan_id=p.id, school_id=p.school_id, kind=PlanActionKind.RETEACH, rank=rank,
                       root_cause_competency_id=root.id, blocked_competency_id=blocked.id, confidence=confidence,
                       because_en="because", because_ar="لأن", status=status, done_at=done_at)
        s.add(a); s.flush()
        for st in members:
            s.add(PlanActionMember(action_id=a.id, student_id=st.id, school_id=p.school_id, source=MemberSource.ATLAS))
        return a

    # Novembre : R4 dans les 3 classes (racine commune), R3 surtout en 4C (racine d'un niveau inférieur).
    p4a, p4b, p4c = plan(c4a, date(2026, 11, 2)), plan(c4b, date(2026, 11, 9)), plan(c4c, date(2026, 11, 2))
    a_done = action(p4a, 1, R4, B4, st4a[:3], PlanActionStatus.DONE, _dt(2026, 11, 4))
    action(p4b, 1, R4, B4, st4b[:2])
    action(p4c, 1, R4, B4, st4c[:1])
    a_sched = action(p4c, 2, R3, F4, st4c[1:4], PlanActionStatus.DONE, _dt(2026, 11, 12),
                     confidence=PlanConfidence.PARTLY_ESTIMATED)
    action(p4b, 2, R3, F4, st4b[2:3], PlanActionStatus.DISMISSED)   # abandonnée : ne compte pas
    # Octobre (mois précédent) : R4 bloquait 5 élèves de 4A.
    p_oct = plan(c4a, date(2026, 10, 12))
    action(p_oct, 1, R4, B4, st4a[:5])
    # Une autre école du groupe : plan en novembre (ne doit jamais fuiter dans A1).
    action(plan(c4x, date(2026, 11, 2), school=a2), 1, R4, B4, st4x[:2])

    # Re-check clos de l'action faite (preuves) et re-check planifié de l'autre.
    rc = CheckIn(school_id=a1.id, classroom_id=c4a.id, created_by=t4a.id, kind=CheckInKind.TARGETED,
                 plan_action_id=a_done.id, code="1234", status=CheckInStatus.CLOSED,
                 opened_at=_dt(2026, 11, 6), closed_at=_dt(2026, 11, 6, 11))
    s.add(rc)
    s.add(CheckIn(school_id=a1.id, classroom_id=c4c.id, created_by=t4a.id, kind=CheckInKind.TARGETED,
                  plan_action_id=a_sched.id, code="----", status=CheckInStatus.SCHEDULED, opened_at=_dt(2026, 11, 12)))
    s.flush()
    for st, outcome in zip(st4a[:3], (ProofOutcome.UNLOCKED, ProofOutcome.UNLOCKED, ProofOutcome.NOT_RECHECKED)):
        after = None if outcome == ProofOutcome.NOT_RECHECKED else 1600.0
        s.add(Proof(action_id=a_done.id, student_id=st.id, school_id=a1.id, competency_id=R4.id,
                    before_elo=1300.0, before_confidence=0.8, after_elo=after, after_confidence=0.8 if after else None,
                    outcome=outcome, recheck_checkin_id=rc.id, computed_at=_dt(2026, 11, 6, 11)))
    for st in st4c[1:4]:
        s.add(Proof(action_id=a_sched.id, student_id=st.id, school_id=a1.id, competency_id=R3.id,
                    before_elo=1250.0, before_confidence=0.3, outcome=ProofOutcome.NOT_RECHECKED,
                    computed_at=_dt(2026, 11, 12)))

    # Réponses de novembre (couverture : R4 et B4 mesurées en grade 4) et une d'octobre.
    for st, comp_, when in ((st4a[0], R4, _dt(2026, 11, 3)), (st4b[0], B4, _dt(2026, 11, 10)),
                            (st4c[0], F4, _dt(2026, 10, 20))):
        s.add(Response(school_id=a1.id, student_id=st.id, item_id=item.id, competency_id=comp_.id,
                       is_correct=False, created_at=when))
    # Abilities (mesuré) pour la vue famille et les agrégats.
    for st, comp_, elo in ((st4a[0], R4, 1600.0), (st4a[0], B4, 1350.0), (st4a[1], R4, 1620.0)):
        s.add(StudentCompetencyAbility(student_id=st.id, competency_id=comp_.id, school_id=a1.id,
                                       ability_elo=elo, confidence=0.8, n_direct=4, last_measured_at=_dt(2026, 11, 6)))
    s.commit()
    app.dependency_overrides[get_db] = lambda: s
    ids = dict(
        org_a=org_a.id, org_b=org_b.id, a1=a1.id, a2=a2.id, b1=b1.id,
        c4a=c4a.id, c4b=c4b.id, c4c=c4c.id, c5a=c5a.id, c4x=c4x.id, c4z=c4z.id,
        R3=R3.id, R4=R4.id, B4=B4.id, F4=F4.id,
        t4a=t4a.id, t4b=t4b.id, t4x=t4x.id, lead=lead.id, ped=ped.id, it=it.id, ga=ga.id, lead_b=lead_b.id,
        parent=parent.id, sup=sup.id, child=st4a[0].id, st4z=st4z[0].id,
        a_done=a_done.id, a_sched=a_sched.id,
    )
    return TestClient(app), ids, s


def teardown():
    app.dependency_overrides.clear()
