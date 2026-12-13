"""G1 · Vue multi-écoles d'un groupe scolaire (refonte D3).

Par école : curriculum affiché, niveaux présents sur Atlas, classes actives (adoption par école),
élèves, déblocages mesurés et déblocages PAR ÉLÈVE, causes racines de ses plans. Puis les causes
communes ENTRE écoles. La comparaison se fait sur le graphe de compétences commun (déblocages,
causes racines), jamais sur des scores bruts de curriculum : deux écoles en curriculums différents
se comparent sur les mêmes compétences.

Aucun résultat par classe ni par enseignant (invariant 4) : tout est agrégé par école.
"""
from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from datetime import date
from typing import Dict, List, Optional, Set

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import leadership_service as lead
from src.api.views_service import school_framework
from src.models.base import PlanActionStatus
from src.models.competency import Competency
from src.models.measurement import School
from src.models.org import Classroom, Organization
from src.models.plan import PlanAction, PlanActionMember, WeeklyPlan


def _school_roots(s: Session, school_id: uuid.UUID, since: date, until: date, subject: str = "MATH") -> Counter:
    """Racine → élèves distincts bloqués, sur les plans actifs de l'école dans la fenêtre (classes
    de la matière)."""
    cls_ids = list(s.execute(select(Classroom.id).where(Classroom.school_id == school_id,
                                                        Classroom.subject == subject)).scalars())
    plans = [p.id for p in s.execute(select(WeeklyPlan).where(WeeklyPlan.school_id == school_id,
                                                              WeeklyPlan.classroom_id.in_(cls_ids))).scalars()
             if since <= p.week_start <= until] if cls_ids else []
    if not plans:
        return Counter()
    actions = list(s.execute(select(PlanAction).where(PlanAction.plan_id.in_(plans),
                                                      PlanAction.status != PlanActionStatus.DISMISSED)).scalars())
    if not actions:
        return Counter()
    root_of = {a.id: a.root_cause_competency_id for a in actions}
    students: Dict[uuid.UUID, Set[uuid.UUID]] = defaultdict(set)
    for m in s.execute(select(PlanActionMember).where(PlanActionMember.action_id.in_(list(root_of)))).scalars():
        if not m.removed_by_teacher:
            students[root_of[m.action_id]].add(m.student_id)
    return Counter({rid: len(v) for rid, v in students.items() if v})


def _org_subjects(s: Session, school_ids) -> List[dict]:
    from src.api import subjects_scope as scope
    seen = {}
    for sid in school_ids:
        for x in scope.school_subjects(s, sid):
            seen[x["code"]] = x
    return sorted(seen.values(), key=lambda x: (x["code"] != "MATH", x["code"]))


def organization_overview(s: Session, organization_id: uuid.UUID, *, since: Optional[date] = None,
                          until: Optional[date] = None, window_days: int = 90, subject: Optional[str] = None) -> dict:
    from src.api import subjects_scope as scope
    subject = scope.norm(subject)
    org = s.get(Organization, organization_id)
    schools = list(s.execute(select(School).where(School.organization_id == organization_id,
                                                  School.deleted_at.is_(None)).order_by(School.name)).scalars())
    comps = {c.id: c for c in s.execute(select(Competency).where(Competency.subject == subject)).scalars()}
    rows: List[dict] = []
    roots_by_school: Dict[uuid.UUID, Counter] = {}
    window = None
    for sch in schools:
        ev = lead.school_evidence(s, sch.id, since=since, until=until, window_days=window_days, subject=subject)
        window = ev["window"]
        lo, hi = date.fromisoformat(ev["window"]["since"]), date.fromisoformat(ev["window"]["until"])
        roots = _school_roots(s, sch.id, lo, hi, subject)
        roots_by_school[sch.id] = roots
        grades = [g["grade"] for g in ev["grades"]]
        n_students = sum(g["n_students"] for g in ev["grades"])
        fw = school_framework(s, sch.id)
        rows.append({
            "school_id": str(sch.id),
            "name": sch.name,
            "country": sch.country,
            "curriculum": None if fw is None else {"key": fw.key, "name_en": fw.name_en, "name_ar": fw.name_ar},
            "grades": grades,
            "classes_total": sum(g["classes_total"] for g in ev["grades"]),
            "classes_active": sum(g["classes_active"] for g in ev["grades"]),            # ce mois (MAU)
            "classes_active_quarter": sum(g["classes_active_quarter"] for g in ev["grades"]),
            "teachers": ev["teachers"], "students": ev["students"],                     # {mau, qau, total}
            "n_students": n_students,
            "unlocks": ev["unlocks"],
            # déblocages par élève : sur le graphe commun ; None tant qu'aucune boucle n'a été bouclée
            "unlocks_per_student": round(ev["unlocks"] / n_students, 2) if n_students and ev["loops_closed"] else None,
            "loops_closed": ev["loops_closed"],
            "root_causes": [lead._comp(comps.get(rid)) for rid, _ in
                            sorted(roots.items(), key=lambda kv: (-kv[1], comps[kv[0]].code if kv[0] in comps else ""))[:3]],
        })

    # Causes communes : racines présentes dans au moins deux écoles.
    presence: Dict[uuid.UUID, Set[uuid.UUID]] = defaultdict(set)
    weight: Counter = Counter()
    for sid, roots in roots_by_school.items():
        for rid, n in roots.items():
            presence[rid].add(sid)
            weight[rid] += n
    common = []
    for rid, sids in presence.items():
        if len(sids) < 2:
            continue
        curricula = {(r["curriculum"] or {}).get("key", "ATLAS") for r in rows if r["school_id"] in {str(x) for x in sids}}
        common.append({"root_cause": lead._comp(comps.get(rid)), "school_ids": sorted(str(x) for x in sids),
                       "n_schools": len(sids), "n_curricula": len(curricula), "students": weight[rid]})
    common.sort(key=lambda c: (-c["n_schools"], -c["students"], c["root_cause"]["code"] if c["root_cause"] else ""))
    return {
        "organization_id": str(organization_id),
        "subject": subject,
        "subjects": _org_subjects(s, [sch.id for sch in schools]),
        "name": org.name if org else None,
        "window": window,
        "schools": rows,
        "common_causes": common,
        "totals": {"schools": len(rows), "students": sum(r["n_students"] for r in rows),
                   "classes_active": sum(r["classes_active"] for r in rows),
                   "classes_total": sum(r["classes_total"] for r in rows),
                   "unlocks": sum(r["unlocks"] for r in rows),
                   "teachers_active": {k: sum(r["teachers"][k] for r in rows) for k in ("mau", "qau", "total")},
                   "students_active": {k: sum(r["students"][k] for r in rows) for k in ("mau", "qau", "total")}},
    }
