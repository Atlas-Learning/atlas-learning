"""Direction : preuves par niveau (écran D1) et classes / licences (écran D2) — refonte D2.

Invariant 4 (« pas de classement d'enseignants ») : rien ici ne renvoie de RÉSULTAT par
enseignant ni par classe. Les résultats (déblocages, compétences mesurées, causes communes,
effet des leçons) sont agrégés PAR NIVEAU ; l'adoption (enseignants actifs) est un TOTAL d'école ;
seul l'USAGE (statut d'installation, dernier check-in) est donné par classe (écran D2).

Définitions :
- usage (Q18, tranché le 2026-12-12) : MAU / QAU, voir `src/api/activity.py` (enseignants, élèves
  et classes actifs sur 30 et 90 jours) — une seule définition pour tous les écrans ;
- boucle bouclée : action faite dont le re-check ciblé est clos pendant la fenêtre (01-produit) ;
- déblocage mesuré : preuve `unlocked` dont le re-check est clos pendant la fenêtre ;
- cause commune d'un niveau : racine présente dans les plans de la fenêtre d'au moins deux
  classes du niveau (ou de l'unique classe d'un niveau à une classe), la plus fréquente.
"""
from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.restitution.mastery import rel as _rel
from src.api import activity
from src.api import subjects_scope as scope
from src.api import department_service as dept
from src.api.views_service import school_framework
from src.licensing.service import seat_usage
from src.models.base import CheckInKind, CheckInStatus, PlanActionStatus, ProofOutcome, ensure_utc, utcnow
from src.models.checkin import CheckIn
from src.models.competency import Competency
from src.models.department import DepartmentDecision
from src.models.lesson import MiniLesson
from src.models.measurement import Response, School, Student, StudentCompetencyAbility
from src.models.org import Classroom, Organization, StudentClassroom, TeacherClassroom
from src.models.plan import PlanAction, PlanActionMember, Proof, WeeklyPlan
from src.restitution.diagnosis import MASTERY_ELO

CONFIDENCE_THRESHOLD = 0.5


def _window(since: Optional[date], until: Optional[date], default_days: int) -> Tuple[datetime, datetime]:
    end = until or utcnow().date()
    start = since or (end - timedelta(days=default_days))
    if start > end:
        start, end = end, start
    return (datetime(start.year, start.month, start.day, tzinfo=timezone.utc),
            datetime(end.year, end.month, end.day, tzinfo=timezone.utc) + timedelta(days=1))


def _between(dt: Optional[datetime], lo: datetime, hi: datetime) -> bool:
    return dt is not None and lo <= ensure_utc(dt) < hi


def _live_classes(s: Session, school_id: uuid.UUID, subject: Optional[str] = None) -> List[Classroom]:
    q = select(Classroom).where(Classroom.school_id == school_id, Classroom.deleted_at.is_(None))
    if subject:   # point 13 : une matière à la fois (les classes portent leur matière depuis F4)
        q = q.where(Classroom.subject == subject)
    return list(s.execute(q.order_by(Classroom.grade, Classroom.name, Classroom.id)).scalars())


def _students_of(s: Session, class_ids: List[uuid.UUID]) -> Dict[uuid.UUID, Set[uuid.UUID]]:
    out: Dict[uuid.UUID, Set[uuid.UUID]] = {cid: set() for cid in class_ids}
    if not class_ids:
        return out
    live = set(s.execute(select(Student.id).where(Student.deleted_at.is_(None))).scalars())
    for sid, cid in s.execute(select(StudentClassroom.student_id, StudentClassroom.classroom_id)
                              .where(StudentClassroom.classroom_id.in_(class_ids))).all():
        if sid in live:
            out[cid].add(sid)
    for sid, cid in s.execute(select(Student.id, Student.classroom_id).where(
            Student.classroom_id.in_(class_ids), Student.deleted_at.is_(None))).all():
        out[cid].add(sid)
    return out


def _comp(c: Optional[Competency]) -> Optional[dict]:
    if c is None:
        return None
    return {"competency_id": str(c.id), "code": c.code, "label_en": c.label_en, "label_ar": c.label_ar, "grade": c.grade}


# --- D1 · preuves par niveau --------------------------------------------------------------

def loop_counts(s: Session, school_id: uuid.UUID, *, since: Optional[date] = None,
                until: Optional[date] = None, window_days: int = 90) -> dict:
    """Boucles bouclées, déblocages et élèves re-mesurés de TOUTES les classes de l'école, toutes
    matières (retours test 3 : indicateurs du pilote). Même règle que `school_evidence`, sans les
    calculs par niveau (une seule passe au lieu d'une par matière)."""
    lo, hi = _window(since, until, window_days)
    plans = {p.id: p for p in s.execute(select(WeeklyPlan).where(WeeklyPlan.school_id == school_id)).scalars()}
    actions = {a.id: a for a in s.execute(select(PlanAction).where(PlanAction.plan_id.in_(list(plans)))).scalars()} if plans else {}
    closed = set()
    for c in s.execute(select(CheckIn).where(CheckIn.school_id == school_id, CheckIn.kind == CheckInKind.TARGETED,
                                             CheckIn.status == CheckInStatus.CLOSED)).scalars():
        at = ensure_utc(c.closed_at) if c.closed_at else None
        a = actions.get(c.plan_action_id) if c.plan_action_id else None
        if at and a is not None and lo <= at < hi and a.status == PlanActionStatus.DONE:
            closed.add(a.id)
    unlocks = rechecked = 0
    if closed:
        for pr in s.execute(select(Proof).where(Proof.action_id.in_(list(closed)))).scalars():
            unlocks += int(pr.outcome == ProofOutcome.UNLOCKED)
            rechecked += int(pr.outcome != ProofOutcome.NOT_RECHECKED)
    return {"loops_closed": len(closed), "unlocks": unlocks, "rechecked": rechecked}


def school_evidence(s: Session, school_id: uuid.UUID, *, since: Optional[date] = None,
                    until: Optional[date] = None, window_days: int = 90, subject: Optional[str] = None) -> dict:
    lo, hi = _window(since, until, window_days)
    subject = scope.norm(subject)
    classes = _live_classes(s, school_id, subject)
    class_ids = [c.id for c in classes]
    grade_of = {c.id: c.grade for c in classes}
    students_of = _students_of(s, class_ids)

    checkins = list(s.execute(select(CheckIn).where(CheckIn.school_id == school_id,
                                                    CheckIn.classroom_id.in_(class_ids))).scalars()) if class_ids else []

    # Usage (MAU / QAU, Q18) mesuré à la fin de la fenêtre ; adoption en total d'école uniquement.
    ref = min(utcnow(), hi)
    cls_act = activity.class_activity(s, class_ids, now=ref)
    users = activity.active_users(s, [school_id], now=ref)

    # Plans, actions, preuves de l'école (classes de la matière).
    plans = {p.id: p for p in s.execute(select(WeeklyPlan).where(WeeklyPlan.school_id == school_id,
                                                                 WeeklyPlan.classroom_id.in_(class_ids))).scalars()} if class_ids else {}
    actions = list(s.execute(select(PlanAction).where(PlanAction.plan_id.in_(list(plans))))
                   .scalars()) if plans else []
    action_by_id = {a.id: a for a in actions}
    recheck_closed: Dict[uuid.UUID, datetime] = {}
    for c in checkins:
        if c.kind == CheckInKind.TARGETED and c.plan_action_id and c.status == CheckInStatus.CLOSED and c.closed_at:
            recheck_closed[c.plan_action_id] = ensure_utc(c.closed_at)
    closed_in_window = {aid for aid, at in recheck_closed.items()
                        if lo <= at < hi and aid in action_by_id and action_by_id[aid].status == PlanActionStatus.DONE}
    proofs = list(s.execute(select(Proof).where(Proof.action_id.in_(list(closed_in_window)))).scalars()) if closed_in_window else []

    def grade_of_action(a: PlanAction) -> Optional[int]:
        p = plans.get(a.plan_id)
        return grade_of.get(p.classroom_id) if p else None

    unlocks_by_grade: Counter = Counter()
    rechecked_by_grade: Counter = Counter()
    for pr in proofs:
        g = grade_of_action(action_by_id[pr.action_id])
        if pr.outcome == ProofOutcome.UNLOCKED:
            unlocks_by_grade[g] += 1
        if pr.outcome != ProofOutcome.NOT_RECHECKED:
            rechecked_by_grade[g] += 1

    # Causes communes par niveau (plans de la fenêtre, actions non abandonnées, membres actifs).
    window_plans = {pid for pid, p in plans.items()
                    if p.classroom_id in grade_of and lo.date() <= p.week_start < hi.date()}
    root_classes: Dict[int, Dict[uuid.UUID, Set[uuid.UUID]]] = defaultdict(lambda: defaultdict(set))
    root_students: Dict[int, Counter] = defaultdict(Counter)
    members: Dict[uuid.UUID, int] = Counter()
    wp_actions = [a for a in actions if a.plan_id in window_plans and a.status != PlanActionStatus.DISMISSED]
    if wp_actions:
        for m in s.execute(select(PlanActionMember).where(
                PlanActionMember.action_id.in_([a.id for a in wp_actions]))).scalars():
            if not m.removed_by_teacher:
                members[m.action_id] += 1
    # H5 (retours test 2026-12) : la cause commune se lit sur les plans des 30 derniers jours de
    # la fenêtre (la situation actuelle), et seulement à défaut sur toute la fenêtre.
    recent_from = (hi - timedelta(days=activity.MONTH_DAYS)).date()
    recent_classes: Dict[int, Dict[uuid.UUID, Set[uuid.UUID]]] = defaultdict(lambda: defaultdict(set))
    recent_students: Dict[int, Counter] = defaultdict(Counter)
    for a in wp_actions:
        if not members[a.id]:
            continue
        cls_id = plans[a.plan_id].classroom_id
        g = grade_of[cls_id]
        root_classes[g][a.root_cause_competency_id].add(cls_id)
        root_students[g][a.root_cause_competency_id] += members[a.id]
        if plans[a.plan_id].week_start >= recent_from:
            recent_classes[g][a.root_cause_competency_id].add(cls_id)
            recent_students[g][a.root_cause_competency_id] += members[a.id]

    comps = {c.id: c for c in s.execute(select(Competency).where(Competency.subject == subject)).scalars()}
    skills_by_grade: Dict[int, Set[uuid.UUID]] = defaultdict(set)
    for c in comps.values():
        skills_by_grade[c.grade].add(c.id)

    # Compétences mesurées (réponses dans la fenêtre) par niveau de classe.
    measured_by_grade: Dict[int, Set[uuid.UUID]] = defaultdict(set)
    student_grades: Dict[uuid.UUID, Set[int]] = defaultdict(set)
    for cid, sids in students_of.items():
        for sid in sids:
            student_grades[sid].add(grade_of[cid])
    if student_grades:
        for sid, comp_id, created in s.execute(select(Response.student_id, Response.competency_id, Response.created_at)
                                               .where(Response.school_id == school_id)).all():
            if sid in student_grades and _between(created, lo, hi):
                for g in student_grades[sid]:
                    if comp_id in skills_by_grade.get(g, ()):
                        measured_by_grade[g].add(comp_id)

    grades = sorted({g for g in grade_of.values() if g is not None})
    by_grade = []
    for g in grades:
        cls_g = [c for c in classes if c.grade == g]
        need = 1 if len(cls_g) == 1 else 2
        candidates = [(rid, len(cls_set), recent_students[g][rid]) for rid, cls_set in recent_classes[g].items()
                      if len(cls_set) >= need]
        cause_recent = bool(candidates)
        if not candidates:
            candidates = [(rid, len(cls_set), root_students[g][rid]) for rid, cls_set in root_classes[g].items()
                          if len(cls_set) >= need]
        candidates.sort(key=lambda x: (-x[1], -x[2], comps[x[0]].code if x[0] in comps else ""))
        by_grade.append({
            "grade": g,
            "classes_total": len(cls_g),
            "classes_active": sum(1 for c in cls_g if c.id in cls_act["month"]),
            "classes_active_quarter": sum(1 for c in cls_g if c.id in cls_act["quarter"]),
            "n_students": len(set().union(*[students_of[c.id] for c in cls_g])) if cls_g else 0,
            "skills_measured": len(measured_by_grade[g]),
            "skills_total": len(skills_by_grade.get(g, ())),
            "unlocks": unlocks_by_grade[g],
            "rechecked": rechecked_by_grade[g],
            "common_cause": _comp(comps.get(candidates[0][0])) if candidates else None,
            "common_cause_recent": cause_recent,
        })

    return {
        "school_id": str(school_id),
        "subject": subject, "subjects": scope.school_subjects(s, school_id),     # point 13
        "school_name": (s.get(School, school_id).name if s.get(School, school_id) else None),   # H34
        "organization_id": (str(s.get(School, school_id).organization_id)
                            if s.get(School, school_id) and s.get(School, school_id).organization_id else None),
        "window": {"since": lo.date().isoformat(), "until": (hi - timedelta(days=1)).date().isoformat()},
        "teachers": users["teachers"],          # {mau, qau, total}
        "students": users["students"],          # {mau, qau, total}
        "loops_closed": len(closed_in_window),
        "unlocks": sum(unlocks_by_grade.values()),
        "rechecked": sum(rechecked_by_grade.values()),
        "grades": by_grade,
        "definitions": {
            "mau": "active in the last 30 days (teachers: check-in or recorded action; students: answered)",
            "qau": "active in the last 90 days",
            "loop_closed": "action taught, then targeted re-check closed in the window",
            "unlock": "re-measured after the lesson: root skill now mastered with confidence >= 0.5",
        },
    }


def evidence_pack(s: Session, school_id: uuid.UUID, *, since: Optional[date] = None,
                  until: Optional[date] = None, window_days: int = 90, subject: Optional[str] = None) -> dict:
    """Pack de preuves exportable (D1) : par niveau, jamais par classe ni par enseignant.

    - growth : par compétence et niveau, part des élèves mesurés qui la maîtrisent, avec la
      fourchette (bande de confiance) et la part seulement estimée ;
    - lessons : chaque leçon enseignée pour une racine, agrégée par niveau, et son effet mesuré ;
    - decisions : décisions de département de la fenêtre ;
    - coverage : compétences mesurées vs seulement estimées, par niveau.
    """
    subject = scope.norm(subject)
    base = school_evidence(s, school_id, since=since, until=until, window_days=window_days, subject=subject)
    lo, hi = _window(since, until, window_days)
    classes = _live_classes(s, school_id, subject)
    grade_of = {c.id: c.grade for c in classes}
    students_of = _students_of(s, [c.id for c in classes])
    grade_of_student: Dict[uuid.UUID, Set[int]] = defaultdict(set)
    for cid, sids in students_of.items():
        for sid in sids:
            if grade_of[cid] is not None:
                grade_of_student[sid].add(grade_of[cid])
    comps = {c.id: c for c in s.execute(select(Competency).where(Competency.subject == subject)).scalars()}

    # growth + coverage (état courant des estimations ; mesuré = confiance ≥ 0,5 et réponses directes)
    cell: Dict[Tuple[int, uuid.UUID], Dict[str, int]] = defaultdict(lambda: {"measured": 0, "mastered": 0, "estimated": 0})
    for ab in s.execute(select(StudentCompetencyAbility).where(StudentCompetencyAbility.school_id == school_id)).scalars():
        for g in grade_of_student.get(ab.student_id, ()):
            comp = comps.get(ab.competency_id)
            if comp is None or comp.grade != g:
                continue
            c = cell[(g, ab.competency_id)]
            if ab.n_direct > 0 and ab.confidence >= CONFIDENCE_THRESHOLD:
                c["measured"] += 1
                c["mastered"] += int(_rel(s, ab.competency_id, ab.ability_elo) >= MASTERY_ELO)
            else:
                c["estimated"] += 1
    growth = []
    coverage: Dict[int, Dict[str, int]] = defaultdict(lambda: {"measured": 0, "estimated_only": 0, "not_measured": 0})
    for g in sorted({gr for gr in grade_of.values() if gr is not None}):
        for comp in sorted((c for c in comps.values() if c.grade == g), key=lambda c: c.code):
            c = cell.get((g, comp.id))
            if c and c["measured"]:
                rate = c["mastered"] / c["measured"]
                half = min(0.5, 1.0 / (c["measured"] ** 0.5) / 2)       # bande indicative ∝ 1/√n
                growth.append({"grade": g, "competency": _comp(comp), "n_measured": c["measured"],
                               "n_estimated": c["estimated"], "mastery_rate": round(rate, 2),
                               "range": [round(max(0.0, rate - half), 2), round(min(1.0, rate + half), 2)]})
                coverage[g]["measured"] += 1
            elif c and c["estimated"]:
                coverage[g]["estimated_only"] += 1
            else:
                coverage[g]["not_measured"] += 1

    # leçons enseignées par niveau × racine × leçon (jamais par classe)
    plans = {p.id: p for p in s.execute(select(WeeklyPlan).where(WeeklyPlan.school_id == school_id,
                                                                 WeeklyPlan.classroom_id.in_(list(grade_of)))).scalars()} if grade_of else {}
    done = [a for a in s.execute(select(PlanAction).where(PlanAction.plan_id.in_(list(plans)),
                                                          PlanAction.status == PlanActionStatus.DONE)).scalars()
            if _between(a.done_at, lo, hi)] if plans else []
    lessons = {l.id: l for l in s.execute(select(MiniLesson)).scalars()}
    agg: Dict[Tuple[int, uuid.UUID, Optional[uuid.UUID]], Dict[str, int]] = defaultdict(
        lambda: {"taught": 0, "unlocked": 0, "rechecked": 0})
    for a in done:
        g = grade_of.get(plans[a.plan_id].classroom_id)
        if g is None:
            continue
        k = (g, a.root_cause_competency_id, a.lesson_id)
        agg[k]["taught"] += 1
        for pr in s.execute(select(Proof).where(Proof.action_id == a.id)).scalars():
            agg[k]["unlocked"] += int(pr.outcome == ProofOutcome.UNLOCKED)
            agg[k]["rechecked"] += int(pr.outcome != ProofOutcome.NOT_RECHECKED)
    lesson_rows = []
    for (g, root, lid), v in sorted(agg.items(), key=lambda kv: (kv[0][0], comps[kv[0][1]].code if kv[0][1] in comps else "")):
        l = lessons.get(lid) if lid else None
        lesson_rows.append({"grade": g, "root_cause": _comp(comps.get(root)),
                            "lesson": None if l is None else {"title_en": l.title_en, "title_ar": l.title_ar},
                            **v})

    decisions = [d for d in s.execute(select(DepartmentDecision).where(DepartmentDecision.school_id == school_id,
                                                                       DepartmentDecision.subject == subject)
                                      .order_by(DepartmentDecision.month, DepartmentDecision.created_at)).scalars()
                 if lo.date() <= d.month < hi.date() or (d.month <= lo.date() < dept.next_month(d.month))]
    school = s.get(School, school_id)
    return {
        **base,
        "school_name": school.name if school else None,
        "generated_at": utcnow().isoformat(),
        "growth": growth,
        "lessons": lesson_rows,
        "decisions": [dept.decision_payload(s, d) for d in decisions],
        "coverage": [{"grade": g, **v} for g, v in sorted(coverage.items())],
        "notice": "Evidence to support self-evaluation. Atlas reports evidence; it does not give an inspection "
                  "judgement. Validation is still synthetic: no efficacy figure is claimed.",
    }


# --- D2 · classes et licences (usage seulement) -------------------------------------------

def classes_usage(s: Session, school_id: uuid.UUID, *, now: Optional[datetime] = None) -> dict:
    now = ensure_utc(now) or utcnow()
    month = now - timedelta(days=activity.MONTH_DAYS)
    quarter = now - timedelta(days=activity.QUARTER_DAYS)
    school = s.get(School, school_id)
    org = s.get(Organization, school.organization_id) if school and school.organization_id else None
    classes = _live_classes(s, school_id)
    class_ids = [c.id for c in classes]
    students_of = _students_of(s, class_ids)
    teachers_of: Dict[uuid.UUID, int] = Counter()
    if class_ids:
        for (cid,) in s.execute(select(TeacherClassroom.classroom_id).where(TeacherClassroom.classroom_id.in_(class_ids))).all():
            teachers_of[cid] += 1
    last = activity.class_last_checkin(s, class_ids)
    rows = []
    from src.items.quarantine import subject_is_measurable
    _cache: dict = {}

    def _measurable(subj: str) -> bool:
        if subj not in _cache:
            _cache[subj] = subject_is_measurable(s, subj)
        return _cache[subj]

    for c in classes:
        lc = last.get(c.id)
        # statut d'usage (Q18) : actif ce mois (MAU), actif ce trimestre seulement (QAU), inactif
        if lc is not None and lc >= month:
            status = "active_month"
        elif lc is not None and lc >= quarter:
            status = "active_quarter"
        elif lc is not None:
            status = "inactive"
        elif not _measurable(c.subject or "MATH"):
            status = "no_measure"          # retours test 3 : matière sans question en mesure (ISL)
        elif teachers_of[c.id]:
            status = "teacher_invited"
        else:
            status = "not_started"
        rows.append({"classroom_id": str(c.id), "name": c.name, "grade": c.grade,
                     "n_students": len(students_of[c.id]),
                     "roster": "synced" if c.external_ref else "manual",
                     "status": status, "last_checkin_at": lc.isoformat() if lc else None})
    fw = school_framework(s, school_id)
    usage = seat_usage(s, org) if org is not None else {"seats": None, "used": 0, "over_by": 0, "over": False}
    # H4 : la licence est celle de l'ORGANISATION ; on dit combien d'écoles elle couvre et
    # combien d'élèves sont dans cette école-ci (avant : le total du groupe semblait être l'école).
    n_schools = (s.execute(select(func.count()).select_from(School).where(
        School.organization_id == org.id, School.deleted_at.is_(None))).scalar() or 1) if org is not None else 1
    school_used = s.execute(select(func.count()).select_from(Student).where(
        Student.school_id == school_id, Student.deleted_at.is_(None))).scalar() or 0
    return {
        "school_id": str(school_id),
        "licence": {
            **usage,
            "n_schools": n_schools, "school_used": school_used,
            "organization": org.name if org is not None else None,
            "stage": org.stage if org else None,
            "plan_label": org.plan_label if org else None,
            "pilot_start": org.pilot_start.isoformat() if org and org.pilot_start else None,
            "pilot_end": org.pilot_end.isoformat() if org and org.pilot_end else None,
            "curriculum": None if fw is None else {"key": fw.key, "name_en": fw.name_en, "name_ar": fw.name_ar},
        },
        "classes": rows,
        "counts": dict(Counter(r["status"] for r in rows)),
        "activity": activity.active_users(s, [school_id], now=now),
        "windows": {"month_days": activity.MONTH_DAYS, "quarter_days": activity.QUARTER_DAYS},
    }
