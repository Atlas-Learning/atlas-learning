"""Revue de département (refonte D1, écran C1) — logique testable sans HTTP.

Le coordinateur maths (`dept_lead`) relit, pour UN niveau de SON école et UN mois :

1. **Causes racines communes × classes** : à partir des plans actifs du mois (B2), nombre d'élèves
   DISTINCTS bloqués par chaque cause racine, par classe. Le « pattern » qui aide à lire la ligne
   est calculé de façon déterministe (toutes les classes → problème de progression ; une classe
   concentre ≥ 60 % → traité dans cette classe ; racine d'un niveau inférieur → à remonter à
   l'équipe de ce niveau). Le texte est rendu par l'UI (i18n EN/AR), jamais par un LLM.
2. **Actions menées et effet mesuré** : actions marquées faites dans le mois, par leçon et par
   classe, avec la preuve (B4) — **jamais de nom d'enseignant** (invariant 4 : on montre l'effet
   d'une leçon dans une classe, on ne classe pas des personnes).
3. **Décision du mois**, et la décision précédente avec son effet : élèves bloqués par la racine
   visée au mois de la décision vs ce mois, déblocages mesurés sur cette racine ce mois.

Toutes les valeurs « bloqué » viennent des plans (cause racine = diagnostic existant). Rien n'est
estimé ici au-delà de ce que le plan porte déjà (`confidence` des actions remontée par ligne).
"""
from __future__ import annotations

import uuid
from collections import Counter
from datetime import date, datetime, timezone
from typing import Dict, Iterable, List, Optional, Set, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.base import (
    CheckInStatus, PlanActionStatus, PlanConfidence, PlanStatus, ProofOutcome, ensure_utc, utcnow,
)
from src.models.checkin import CheckIn
from src.models.competency import Competency
from src.models.department import DepartmentDecision
from src.models.lesson import MiniLesson
from src.models.measurement import Response, Student
from src.models.org import Classroom, StudentClassroom
from src.models.plan import PlanAction, PlanActionMember, Proof, WeeklyPlan

# Une classe « concentre » une cause racine si elle porte au moins cette part des élèves bloqués.
CONCENTRATION_SHARE = 0.6


class DepartmentError(ValueError):
    pass


# --- mois -------------------------------------------------------------------------------

def parse_month(value: Optional[str], *, today: Optional[date] = None) -> date:
    """'YYYY-MM' (ou 'YYYY-MM-DD') → 1er du mois. None → mois courant (UTC)."""
    if not value:
        d = today or utcnow().date()
        return date(d.year, d.month, 1)
    try:
        parts = value.split("-")
        y, m = int(parts[0]), int(parts[1])
        return date(y, m, 1)
    except (ValueError, IndexError):
        raise DepartmentError("month : format YYYY-MM attendu")


def next_month(m: date) -> date:
    return date(m.year + (m.month == 12), 1 if m.month == 12 else m.month + 1, 1)


def prev_month(m: date) -> date:
    return date(m.year - (m.month == 1), 12 if m.month == 1 else m.month - 1, 1)


def _month_key(m: date) -> str:
    return f"{m.year:04d}-{m.month:02d}"


def _dt(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, tzinfo=timezone.utc)


def _in_month(dt: Optional[datetime], m: date) -> bool:
    if dt is None:
        return False
    dt = ensure_utc(dt)
    return _dt(m) <= dt < _dt(next_month(m))


# --- périmètre --------------------------------------------------------------------------

def grade_classes(s: Session, school_id: uuid.UUID, grade: int, subject: Optional[str] = None) -> List[Classroom]:
    q = select(Classroom).where(Classroom.school_id == school_id, Classroom.grade == grade, Classroom.deleted_at.is_(None))
    if subject:   # point 13 : une matière à la fois
        q = q.where(Classroom.subject == subject)
    return list(s.execute(q.order_by(Classroom.name, Classroom.id)).scalars())


def _students_by_class(s: Session, classes: List[Classroom]) -> Dict[uuid.UUID, Set[uuid.UUID]]:
    ids = [c.id for c in classes]
    out: Dict[uuid.UUID, Set[uuid.UUID]] = {cid: set() for cid in ids}
    if not ids:
        return out
    live = set(s.execute(select(Student.id).where(Student.deleted_at.is_(None))).scalars())
    for sid, cid in s.execute(select(StudentClassroom.student_id, StudentClassroom.classroom_id)
                              .where(StudentClassroom.classroom_id.in_(ids))).all():
        if sid in live:
            out[cid].add(sid)
    for sid, cid in s.execute(select(Student.id, Student.classroom_id)
                              .where(Student.classroom_id.in_(ids), Student.deleted_at.is_(None))).all():
        out[cid].add(sid)
    return out


def _month_plans(s: Session, class_ids: Iterable[uuid.UUID], m: date) -> List[WeeklyPlan]:
    ids = list(class_ids)
    if not ids:
        return []
    return list(s.execute(select(WeeklyPlan).where(
        WeeklyPlan.classroom_id.in_(ids), WeeklyPlan.status == PlanStatus.ACTIVE,
        WeeklyPlan.week_start >= m, WeeklyPlan.week_start < next_month(m))).scalars())


def _active_members(s: Session, action_ids: List[uuid.UUID]) -> Dict[uuid.UUID, Set[uuid.UUID]]:
    out: Dict[uuid.UUID, Set[uuid.UUID]] = {aid: set() for aid in action_ids}
    if not action_ids:
        return out
    for mem in s.execute(select(PlanActionMember).where(PlanActionMember.action_id.in_(action_ids))).scalars():
        if not mem.removed_by_teacher:
            out[mem.action_id].add(mem.student_id)
    return out


def _comp_payload(c: Optional[Competency]) -> Optional[dict]:
    if c is None:
        return None
    return {"competency_id": str(c.id), "code": c.code, "label_en": c.label_en, "label_ar": c.label_ar,
            "grade": c.grade}


# --- causes racines ---------------------------------------------------------------------

def blocked_by_root(s: Session, classes: List[Classroom], m: date) -> Dict[uuid.UUID, Dict[uuid.UUID, Set[uuid.UUID]]]:
    """{root_id: {classroom_id: {student_id}}} sur les plans actifs du mois (actions non abandonnées)."""
    plans = _month_plans(s, [c.id for c in classes], m)
    if not plans:
        return {}
    class_of_plan = {p.id: p.classroom_id for p in plans}
    actions = list(s.execute(select(PlanAction).where(
        PlanAction.plan_id.in_(list(class_of_plan)), PlanAction.status != PlanActionStatus.DISMISSED)).scalars())
    members = _active_members(s, [a.id for a in actions])
    out: Dict[uuid.UUID, Dict[uuid.UUID, Set[uuid.UUID]]] = {}
    for a in actions:
        cell = out.setdefault(a.root_cause_competency_id, {}).setdefault(class_of_plan[a.plan_id], set())
        cell |= members[a.id]
    return out


def root_cause_rows(s: Session, classes: List[Classroom], m: date, grade: int) -> List[dict]:
    plans = _month_plans(s, [c.id for c in classes], m)
    if not plans:
        return []
    class_of_plan = {p.id: p.classroom_id for p in plans}
    actions = list(s.execute(select(PlanAction).where(
        PlanAction.plan_id.in_(list(class_of_plan)), PlanAction.status != PlanActionStatus.DISMISSED)).scalars())
    members = _active_members(s, [a.id for a in actions])
    cells: Dict[uuid.UUID, Dict[uuid.UUID, Set[uuid.UUID]]] = {}
    blocked_weight: Dict[uuid.UUID, Counter] = {}
    estimated: Dict[uuid.UUID, bool] = {}
    for a in actions:
        mem = members[a.id]
        if not mem:
            continue
        root = a.root_cause_competency_id
        cells.setdefault(root, {}).setdefault(class_of_plan[a.plan_id], set()).update(mem)
        blocked_weight.setdefault(root, Counter())[a.blocked_competency_id] += len(mem)
        estimated[root] = estimated.get(root, False) or a.confidence == PlanConfidence.PARTLY_ESTIMATED
    comps = {c.id: c for c in s.execute(select(Competency).where(Competency.id.in_(
        list(cells) + [b for w in blocked_weight.values() for b in w]))).scalars()} if cells else {}
    name_of = {c.id: c.name for c in classes}
    rows = []
    for root, per_class in cells.items():
        counts = {str(c.id): len(per_class.get(c.id, ())) for c in classes}
        total = sum(counts.values())
        # compétence bloquée la plus fréquente (poids = membres), départage stable par code
        blocked_id = sorted(blocked_weight[root].items(),
                            key=lambda kv: (-kv[1], comps[kv[0]].code if kv[0] in comps else str(kv[0])))[0][0]
        present = [c for c in classes if counts[str(c.id)] > 0]
        top = max(classes, key=lambda c: (counts[str(c.id)], -classes.index(c)))
        if len(classes) <= 1:
            pattern = "single_class"
        elif len(present) == len(classes):
            pattern = "all_classes"
        elif total and counts[str(top.id)] / total >= CONCENTRATION_SHARE:
            pattern = "concentrated"
        else:
            pattern = "spread"
        root_c = comps.get(root)
        rows.append({
            "root_cause": _comp_payload(root_c),
            "blocked": _comp_payload(comps.get(blocked_id)),
            "counts": counts,
            "total": total,
            "pattern": pattern,
            "concentrated_in": name_of[top.id] if pattern == "concentrated" else None,
            "earlier_grade": root_c.grade if root_c is not None and root_c.grade < grade else None,
            "measured": not estimated.get(root, False),
        })
    rows.sort(key=lambda r: (-r["total"], r["root_cause"]["code"] if r["root_cause"] else ""))
    return rows


# --- actions et effet -------------------------------------------------------------------

def _effect(s: Session, a: PlanAction) -> dict:
    recheck = s.execute(select(CheckIn).where(CheckIn.plan_action_id == a.id)
                        .order_by(CheckIn.opened_at.desc())).scalars().first()
    proofs = list(s.execute(select(Proof).where(Proof.action_id == a.id)).scalars())
    unlocked = sum(1 for p in proofs if p.outcome == ProofOutcome.UNLOCKED)
    rechecked = sum(1 for p in proofs if p.outcome != ProofOutcome.NOT_RECHECKED)
    if recheck is None or recheck.status != CheckInStatus.CLOSED:
        state = "recheck_scheduled"
    elif rechecked == 0:
        state = "not_rechecked"
    else:
        state = "measured"
    return {"state": state, "unlocked": unlocked, "rechecked": rechecked, "members": len(proofs)}


def actions_taken(s: Session, classes: List[Classroom], m: date) -> List[dict]:
    """Actions marquées faites dans le mois (par leçon et par classe). Aucun nom d'enseignant."""
    ids = [c.id for c in classes]
    if not ids:
        return []
    plans = {p.id: p for p in s.execute(select(WeeklyPlan).where(WeeklyPlan.classroom_id.in_(ids))).scalars()}
    if not plans:
        return []
    done = [a for a in s.execute(select(PlanAction).where(
        PlanAction.plan_id.in_(list(plans)), PlanAction.status == PlanActionStatus.DONE)).scalars()
        if _in_month(a.done_at, m)]
    name_of = {c.id: c.name for c in classes}
    comp_ids = {a.root_cause_competency_id for a in done}
    comps = {c.id: c for c in s.execute(select(Competency).where(Competency.id.in_(list(comp_ids)))).scalars()} if comp_ids else {}
    lesson_ids = {a.lesson_id for a in done if a.lesson_id}
    lessons = {l.id: l for l in s.execute(select(MiniLesson).where(MiniLesson.id.in_(list(lesson_ids)))).scalars()} if lesson_ids else {}
    out = []
    for a in sorted(done, key=lambda a: (ensure_utc(a.done_at), str(a.id))):
        lesson = lessons.get(a.lesson_id) if a.lesson_id else None
        root = comps.get(a.root_cause_competency_id)
        out.append({
            "action_id": str(a.id),
            "classroom_id": str(plans[a.plan_id].classroom_id),
            "classroom_name": name_of.get(plans[a.plan_id].classroom_id),
            "lesson": None if lesson is None else {"lesson_id": str(lesson.id), "title_en": lesson.title_en,
                                                   "title_ar": lesson.title_ar},
            "root_cause": _comp_payload(root),
            "done_at": ensure_utc(a.done_at).isoformat(),
            "effect": _effect(s, a),
        })
    return out


# --- couverture du mois -----------------------------------------------------------------

def skills_measured(s: Session, student_ids: Set[uuid.UUID], m: date, grade: int, subject: str = "MATH") -> dict:
    grade_ids = set(s.execute(select(Competency.id).where(Competency.grade == grade,
                                                          Competency.subject == subject)).scalars())
    measured: Set[uuid.UUID] = set()
    if student_ids and grade_ids:
        for cid, created in s.execute(select(Response.competency_id, Response.created_at).where(
                Response.student_id.in_(list(student_ids)), Response.competency_id.in_(list(grade_ids)))).all():
            if _in_month(created, m):
                measured.add(cid)
    return {"measured": len(measured), "total": len(grade_ids)}


# --- décisions --------------------------------------------------------------------------

def decision_payload(s: Session, d: DepartmentDecision) -> dict:
    root = s.get(Competency, d.root_cause_competency_id) if d.root_cause_competency_id else None
    return {"id": str(d.id), "school_id": str(d.school_id), "grade": d.grade, "month": _month_key(d.month),
            "text": d.text, "root_cause": _comp_payload(root), "subject": d.subject or "MATH",
            "created_at": ensure_utc(d.created_at).isoformat() if d.created_at else None}


def decisions(s: Session, school_id: uuid.UUID, grade: Optional[int] = None,
              subject: Optional[str] = None) -> List[DepartmentDecision]:
    q = select(DepartmentDecision).where(DepartmentDecision.school_id == school_id)
    if grade is not None:
        q = q.where(DepartmentDecision.grade == grade)
    if subject:
        q = q.where(DepartmentDecision.subject == subject)
    return list(s.execute(q.order_by(DepartmentDecision.month.desc(), DepartmentDecision.created_at.desc())).scalars())


def record_decision(s: Session, *, school_id: uuid.UUID, grade: int, month: date, text: str,
                    root_cause_competency_id: Optional[uuid.UUID], by: uuid.UUID,
                    subject: str = "MATH") -> DepartmentDecision:
    text = (text or "").strip()
    if not text:
        raise DepartmentError("text : la décision ne peut pas être vide")
    if len(text) > 2000:
        raise DepartmentError("text : 2000 caractères au plus")
    if root_cause_competency_id is not None and s.get(Competency, root_cause_competency_id) is None:
        raise DepartmentError("root_cause_competency_id : compétence inconnue")
    d = DepartmentDecision(school_id=school_id, grade=grade, month=date(month.year, month.month, 1), text=text,
                           root_cause_competency_id=root_cause_competency_id, created_by=by, subject=subject)
    s.add(d)
    s.flush()
    return d


def _decision_effect(s: Session, d: DepartmentDecision, classes: List[Classroom], m: date) -> Optional[dict]:
    """Effet d'une décision passée, lu au mois `m` : bloqués par la racine visée au mois de la
    décision vs au mois `m`, déblocages mesurés sur cette racine pendant `m`."""
    if d.root_cause_competency_id is None:
        return None
    root = d.root_cause_competency_id

    def n_blocked(month: date) -> int:
        per_class = blocked_by_root(s, classes, month).get(root, {})
        return len(set().union(*per_class.values())) if per_class else 0

    def n_blocked_live() -> int:
        """Retours test 3 : « bloqués maintenant » se compte comme les priorités (groupes en direct),
        pas seulement dans les plans du mois — une étape sortie du plan n'est pas « réglée »."""
        from src.api import plan_service
        from src.models.competency import Competency
        comp = s.get(Competency, root)
        if comp is None:
            return 0
        ids: Set[uuid.UUID] = set()
        for c in classes:
            live = plan_service.live_groups(s, c.id, c.subject or "MATH")
            for dft in live["drafts"]:
                if dft.root_cause == comp.code:
                    ids |= {uuid.UUID(m.student_id) for m in dft.members}
        return len(ids)

    unlocked = rechecked = 0
    for row in actions_taken(s, classes, m):
        if row["root_cause"] and row["root_cause"]["competency_id"] == str(root):
            unlocked += row["effect"]["unlocked"]
            rechecked += row["effect"]["rechecked"]
    now_month = date.today().replace(day=1)
    return {"blocked_then": n_blocked(d.month), "blocked_now": n_blocked_live() if m >= now_month else n_blocked(m),
            "unlocked": unlocked, "rechecked": rechecked}


# --- revue complète ---------------------------------------------------------------------

def available_months(s: Session, classes: List[Classroom], current: date) -> List[str]:
    ids = [c.id for c in classes]
    months = {_month_key(current)}
    if ids:
        for ws in s.execute(select(WeeklyPlan.week_start).where(WeeklyPlan.classroom_id.in_(ids))).scalars():
            months.add(_month_key(date(ws.year, ws.month, 1)))
    return sorted(months, reverse=True)


def department_review(s: Session, school_id: uuid.UUID, grade: int, m: date, subject: Optional[str] = None) -> dict:
    from src.api import subjects_scope as scope
    subject = scope.norm(subject)
    classes = grade_classes(s, school_id, grade, subject)
    by_class = _students_by_class(s, classes)
    all_students: Set[uuid.UUID] = set().union(*by_class.values()) if by_class else set()
    this_month = [d for d in decisions(s, school_id, grade, subject) if d.month == m]
    previous = next((d for d in decisions(s, school_id, grade, subject) if d.month < m), None)
    return {
        "school_id": str(school_id),
        "subject": subject, "subjects": scope.school_subjects(s, school_id),
        "grade": grade,
        "month": _month_key(m),
        "months": available_months(s, classes, parse_month(None)),
        "classes": [{"classroom_id": str(c.id), "name": c.name, "n_students": len(by_class.get(c.id, ()))}
                    for c in classes],
        "n_students": len(all_students),
        "skills": skills_measured(s, all_students, m, grade, subject),
        "root_causes": root_cause_rows(s, classes, m, grade),
        "actions": actions_taken(s, classes, m),
        "decisions": [decision_payload(s, d) for d in this_month],
        "previous_decision": None if previous is None else {
            **decision_payload(s, previous), "effect": _decision_effect(s, previous, classes, m)},
        "concentration_share": CONCENTRATION_SHARE,
    }
