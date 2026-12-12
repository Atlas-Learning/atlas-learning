"""P1 · Prochaine étape côté famille (refonte D4) — logique pure, réutilisée par l'écran parent,
l'aperçu sur la fiche élève (E6) et le message mensuel (`src/notify/family.py`).

Règles produit (01-produit) : sans note, sans comparaison, sans classement ; une activité de
5 minutes ; bilingue. On montre :
- **débloqué ce mois** : preuves `unlocked` (re-mesure après une leçon) dont le re-check est clos
  dans le mois, puis les compétences MESURÉES et maîtrisées pour la première fois ce mois-ci ;
- **en cours** : la cause racine prioritaire du diagnostic, avec « attendu à ce stade du niveau »
  (compétence du niveau de la classe ou au-delà) ou « une étape d'un niveau antérieur », et si
  l'enseignant y travaille en classe cette semaine (membre actif d'une action du plan) ;
- **5 minutes à la maison** : un énoncé validé de la banque (sans la réponse), sinon rien ;
- **ce trimestre** : nombre de compétences débloquées (90 jours).

Aucune donnée d'autres élèves (pas de moyenne de classe, pas de rang).
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional, Set

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import department_service as dept
from src.api.plan_service import week_start_of
from src.api.views_service import _home_activity, student_profile
from src.models.base import CheckInStatus, PlanActionStatus, PlanStatus, ProofOutcome, ensure_utc, utcnow
from src.models.checkin import CheckIn
from src.models.competency import Competency
from src.models.measurement import School, Student, StudentCompetencyAbility
from src.models.org import Classroom
from src.models.plan import PlanAction, PlanActionMember, Proof, WeeklyPlan
from src.restitution.diagnosis import MASTERY_ELO

CONFIDENCE_THRESHOLD = 0.5
HOME_MINUTES = 5
TERM_DAYS = 90


def _comp(c: Competency) -> dict:
    return {"competency_id": str(c.id), "code": c.code, "label_en": c.label_en, "label_ar": c.label_ar,
            "grade": c.grade}


def _unlocked_proofs(s: Session, student_id: uuid.UUID, lo: datetime, hi: datetime) -> List[uuid.UUID]:
    """Compétences débloquées après une leçon (preuve unlocked), re-check clos dans [lo, hi)."""
    out: List[uuid.UUID] = []
    for pr in s.execute(select(Proof).where(Proof.student_id == student_id,
                                            Proof.outcome == ProofOutcome.UNLOCKED)).scalars():
        ci = s.get(CheckIn, pr.recheck_checkin_id) if pr.recheck_checkin_id else None
        at = ensure_utc(ci.closed_at) if ci is not None and ci.status == CheckInStatus.CLOSED and ci.closed_at else None
        if at is not None and lo <= at < hi and pr.competency_id not in out:
            out.append(pr.competency_id)
    return out


def _newly_mastered(s: Session, student_id: uuid.UUID, lo: datetime, hi: datetime) -> List[uuid.UUID]:
    """Compétences mesurées (réponses directes, confiance ≥ 0,5) et maîtrisées, dont la dernière
    mesure tombe dans la fenêtre. Approximation de « maîtrisée ce mois-ci » : l'historique Elo
    n'est pas conservé ligne à ligne. [À CLARIFIER] si la famille ne doit voir que les preuves."""
    out = []
    for ab in s.execute(select(StudentCompetencyAbility).where(StudentCompetencyAbility.student_id == student_id)).scalars():
        if (ab.n_direct > 0 and ab.confidence >= CONFIDENCE_THRESHOLD and ab.ability_elo >= MASTERY_ELO
                and ab.last_measured_at is not None and lo <= ensure_utc(ab.last_measured_at) < hi):
            out.append(ab.competency_id)
    return out


def _class_grade(s: Session, st: Student) -> Optional[int]:
    if st.classroom_id is None:
        return None
    cls = s.get(Classroom, st.classroom_id)
    return cls.grade if cls is not None else None


def _in_class_this_week(s: Session, student_id: uuid.UUID, root_id: uuid.UUID, today: date) -> bool:
    week = week_start_of(today)
    plans = [p.id for p in s.execute(select(WeeklyPlan).where(WeeklyPlan.status == PlanStatus.ACTIVE,
                                                              WeeklyPlan.week_start >= week - timedelta(days=7),
                                                              WeeklyPlan.week_start <= week)).scalars()]
    if not plans:
        return False
    for a in s.execute(select(PlanAction).where(PlanAction.plan_id.in_(plans),
                                                PlanAction.root_cause_competency_id == root_id,
                                                PlanAction.status != PlanActionStatus.DISMISSED)).scalars():
        m = s.get(PlanActionMember, (a.id, student_id))
        if m is not None and not m.removed_by_teacher:
            return True
    return False


def family_summary(s: Session, student_id: uuid.UUID, *, month: Optional[date] = None,
                   today: Optional[date] = None) -> dict:
    st = s.get(Student, student_id)
    today = today or utcnow().date()
    m = month or dept.parse_month(None, today=today)
    lo = datetime(m.year, m.month, 1, tzinfo=timezone.utc)
    hi = datetime(dept.next_month(m).year, dept.next_month(m).month, 1, tzinfo=timezone.utc)
    comps = {c.id: c for c in s.execute(select(Competency)).scalars()}

    after_lesson = _unlocked_proofs(s, student_id, lo, hi)
    measured = [cid for cid in _newly_mastered(s, student_id, lo, hi) if cid not in after_lesson]
    unlocked = ([{**_comp(comps[c]), "source": "after_lesson"} for c in after_lesson if c in comps]
                + [{**_comp(comps[c]), "source": "measured"} for c in measured if c in comps])

    term_lo = datetime.combine(today - timedelta(days=TERM_DAYS), datetime.min.time(), tzinfo=timezone.utc)
    term_hi = datetime.combine(today + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    term: Set[uuid.UUID] = set(_unlocked_proofs(s, student_id, term_lo, term_hi)) | set(
        _newly_mastered(s, student_id, term_lo, term_hi))

    profile = student_profile(s, student_id)
    working = None
    if profile["diagnoses"]:
        top = profile["diagnoses"][0]
        root = next((c for c in comps.values() if c.code == top["root_cause"]), None)
        gap = next((c for c in comps.values() if c.code == top["gap"]), None)
        if root is not None:
            grade = _class_grade(s, st) if st is not None else None
            activity = _home_activity(s, root.code)
            working = {
                "root_cause": _comp(root),
                "shows_in": _comp(gap) if gap is not None and gap.id != root.id else None,
                "class_grade": grade,
                # « attendu à ce stade » : la compétence est du niveau de la classe (ou au-delà)
                "expected_now": grade is None or root.grade >= grade,
                "in_class_this_week": _in_class_this_week(s, student_id, root.id, today),
                "home_activity": None if activity is None else {**activity, "minutes": HOME_MINUTES},
            }
    school = s.get(School, st.school_id) if st is not None else None
    return {
        "student_id": str(student_id),
        "school_name": school.name if school else None,
        "month": f"{m.year:04d}-{m.month:02d}",
        "unlocked_this_month": unlocked,
        "working_on": working,
        "term_unlocked": len(term),
        "note": "Sent by the school once a month. No grades, no comparisons with other children.",
    }
