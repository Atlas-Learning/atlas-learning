"""O1 · Écoles et pilotes (refonte D6) — vue de l'équipe Atlas (super admin).

Par organisation cliente (tenant) : écoles et pays, curriculum, étape commerciale et semaine du
pilote, élèves, usage en MAU / QAU (Q18 : enseignants, élèves, classes actifs sur 30 / 90 jours). Par pilote : critères de succès stockés (Q8 :
`organization.pilot_criteria`, liste `{label, status}`), indicateurs mesurés à côté (jamais
fusionnés avec les critères : le statut d'un critère reste une décision humaine), et un brouillon
de rapport de pilote DÉTERMINISTE (aucun LLM, invariant 2) qui ne promet aucun gain (invariant 10).
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import activity
from src.api import it_service
from src.api import leadership_service as lead
from src.api.views_service import school_framework
from src.licensing.plans import INDIVIDUAL, is_individual
from src.models.base import CheckInStatus, Role, ensure_utc, utcnow
from src.models.checkin import CheckIn
from src.models.measurement import School, Student
from src.models.org import AppUser, Classroom, Membership, Organization

STAGES = ("demo", "onboarding", "pilot", "licensed")
CRITERION_STATUSES = ("not_started", "on_track", "at_risk", "met")


class TenantError(ValueError):
    pass


def _pilot_week(org: Organization, today: date) -> Optional[dict]:
    if org.pilot_start is None:
        return None
    week = (today - org.pilot_start).days // 7 + 1
    total = None
    if org.pilot_end is not None:
        total = max(1, (org.pilot_end - org.pilot_start).days // 7 + (1 if (org.pilot_end - org.pilot_start).days % 7 else 0))
    return {"week": max(0, week), "of": total, "ended": org.pilot_end is not None and today > org.pilot_end}


def _usage(s: Session, school_ids: List[uuid.UUID], now: datetime) -> dict:
    classes = list(s.execute(select(Classroom.id).where(Classroom.school_id.in_(school_ids),
                                                        Classroom.deleted_at.is_(None))).scalars()) if school_ids else []
    act = activity.class_activity(s, classes, now=now)
    users = activity.active_users(s, school_ids, now=now)
    return {"classes": {"mau": len(act["month"]), "qau": len(act["quarter"]), "total": len(classes)},
            "teachers": users["teachers"], "students": users["students"]}


PUBLIC_MAIL = frozenset({"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com",
                         "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "msn.com"})


def individuals_summary(s: Session, *, top: int = 20) -> dict:
    """K2 : enseignants individuels (offre Atlas One). Plusieurs inscrits d'un même domaine d'école
    sont un signal commercial : on les compte par domaine, hors messageries publiques. Aucun
    résultat d'élève, aucun détail par personne."""
    emails = [e for (e,) in s.execute(
        select(AppUser.email).join(Membership, Membership.user_id == AppUser.id)
        .join(School, School.id == Membership.school_id)
        .join(Organization, Organization.id == School.organization_id)
        .where(Membership.role == Role.TEACHER, Organization.org_type == INDIVIDUAL,
               Organization.deleted_at.is_(None), AppUser.deleted_at.is_(None))).all()]
    by_domain: dict = {}
    for e in emails:
        d = e.rsplit("@", 1)[-1].lower()
        if d not in PUBLIC_MAIL:
            by_domain[d] = by_domain.get(d, 0) + 1
    ranked = sorted(((d, n) for d, n in by_domain.items() if n >= 2), key=lambda x: (-x[1], x[0]))[:top]
    return {"teachers": len(emails), "by_domain": [{"domain": d, "teachers": n} for d, n in ranked]}


def tenant_rows(s: Session, *, now: Optional[datetime] = None) -> List[dict]:
    now = ensure_utc(now) or utcnow()
    rows = []
    for org in s.execute(select(Organization).where(Organization.deleted_at.is_(None))
                         .order_by(Organization.name)).scalars():
        if is_individual(org):          # K2 : les espaces personnels ne sont pas des écoles en pilote
            continue
        schools = list(s.execute(select(School).where(School.organization_id == org.id, School.deleted_at.is_(None))
                                 .order_by(School.name)).scalars())
        sids = [sc.id for sc in schools]
        n_students = len(s.execute(select(Student.id).where(Student.school_id.in_(sids),
                                                            Student.deleted_at.is_(None))).scalars().all()) if sids else 0
        fw = school_framework(s, sids[0]) if sids else None
        rows.append({
            "organization_id": str(org.id), "name": org.name, "domain": org.domain,
            "schools": [{"school_id": str(sc.id), "name": sc.name, "country": sc.country} for sc in schools],
            "curriculum": None if fw is None else {"key": fw.key, "name_en": fw.name_en, "name_ar": fw.name_ar},
            "stage": org.stage, "plan_label": org.plan_label,
            "pilot": _pilot_week(org, now.date()),
            "n_students": n_students, "seats": org.seats,
            "usage": _usage(s, sids, now),
            "n_criteria": len(org.pilot_criteria or []),
        })
    return rows


def pilot_payload(s: Session, org: Organization, *, now: Optional[datetime] = None) -> dict:
    now = ensure_utc(now) or utcnow()
    schools = list(s.execute(select(School).where(School.organization_id == org.id, School.deleted_at.is_(None))
                             .order_by(School.name)).scalars())
    since = org.pilot_start
    # le brouillon de rapport détaille la matière principale par niveau ; les indicateurs comptent
    # toutes les matières (retours test 3 : le pilote ne comptait que les maths), en une passe.
    evidence = [lead.school_evidence(s, sc.id, since=since, until=now.date(), window_days=90) for sc in schools]
    counts = [lead.loop_counts(s, sc.id, since=since, until=now.date(), window_days=90) for sc in schools]
    loops = sum(c["loops_closed"] for c in counts)
    unlocks = sum(c["unlocks"] for c in counts)
    rechecked = sum(c["rechecked"] for c in counts)
    usage = _usage(s, [sc.id for sc in schools], now)
    warnings = it_service.roster_warnings(s, org)
    indicators = {
        "usage": usage, "loops_closed": loops, "unlocks": unlocks, "rechecked": rechecked,
        "it_warnings": len(warnings["warnings"]), "it_blocking": warnings["blocking"],
        "window": {"since": (since or (now.date() - timedelta(days=90))).isoformat(), "until": now.date().isoformat()},
    }
    return {
        "organization_id": str(org.id), "name": org.name,
        "stage": org.stage, "plan_label": org.plan_label,
        "pilot_start": org.pilot_start.isoformat() if org.pilot_start else None,
        "pilot_end": org.pilot_end.isoformat() if org.pilot_end else None,
        "pilot": _pilot_week(org, now.date()),
        "criteria": list(org.pilot_criteria or []),
        "indicators": indicators,
        "report_draft": report_draft(org, schools, indicators, evidence),
    }


def report_draft(org: Organization, schools: List[School], ind: dict, evidence: List[dict]) -> str:
    """Brouillon de rapport de pilote, déterministe, en anglais (langue de travail commerciale).
    Uniquement des comptes mesurés et leur définition ; aucune promesse de gain (invariant 10)."""
    lines = [f"# Pilot report (draft) — {org.name}", ""]
    # retours test 4 : dates lisibles, sigles expliqués, pluriels justes
    def day(d) -> str:
        return f"{d.day} {d.strftime('%B %Y')}"
    if org.pilot_start:
        lines.append(f"Pilot period: {day(org.pilot_start)} to {day(org.pilot_end) if org.pilot_end else 'ongoing'}.")
    lines.append(f"Schools: {', '.join(sc.name for sc in schools) or 'none'}.")
    u = ind["usage"]
    lines += ["", "## Use (active this month / this quarter)",
              f"- Teachers: {u['teachers']['mau']} this month, {u['teachers']['qau']} this quarter, of {u['teachers']['total']}.",
              f"- Students: {u['students']['mau']} this month, {u['students']['qau']} this quarter, of {u['students']['total']}.",
              f"- Classes with a check-in: {u['classes']['mau']} this month, {u['classes']['qau']} this quarter, "
              f"of {u['classes']['total']}.",
              "", "## Measured loops",
              f"- Loops closed (lesson taught, then targeted re-check): {ind['loops_closed']}.",
              f"- Students who unlocked the root skill after a lesson, among those re-checked: "
              f"{ind['unlocks']} of {ind['rechecked']}."]
    by_grade = {}
    for e in evidence:
        for g in e["grades"]:
            agg = by_grade.setdefault(g["grade"], {"unlocks": 0, "causes": set()})
            agg["unlocks"] += g["unlocks"]
            if g["common_cause"]:
                agg["causes"].add(g["common_cause"]["label_en"])
    if by_grade:
        lines += ["", "## By grade (main subject of each school)"]
        for g in sorted(by_grade):
            causes = ", ".join(sorted(by_grade[g]["causes"])) or "none flagged"
            lines.append(f"- Grade {g}: {by_grade[g]['unlocks']} unlocks measured; common cause: {causes}.")
    if org.pilot_criteria:
        lines += ["", "## Success criteria"]
        for c in org.pilot_criteria:
            lines.append(f"- {c.get('label', '')}: {c.get('status', 'not_started').replace('_', ' ')}.")
    lines += ["", "## Limits",
              "- Counts are measured on this pilot only; validation is still synthetic. No efficacy gain is claimed.",
              "- No result is reported by teacher.",
              f"- IT: {ind['it_warnings']} roster {'warning' if ind['it_warnings'] == 1 else 'warnings'} open"
              + (" (blocking)." if ind["it_blocking"] else ".")]
    return "\n".join(lines)


def update_pilot(org: Organization, data: dict) -> Organization:
    if "stage" in data:
        if data["stage"] is not None and data["stage"] not in STAGES:
            raise TenantError(f"stage : attendu parmi {', '.join(STAGES)}")
        org.stage = data["stage"]
    if "plan_label" in data:
        org.plan_label = (data["plan_label"] or "").strip() or None
    for k in ("pilot_start", "pilot_end"):
        if k in data:
            setattr(org, k, data[k])
    if org.pilot_start and org.pilot_end and org.pilot_end < org.pilot_start:
        raise TenantError("pilot_end avant pilot_start")
    if "pilot_criteria" in data:
        crit = data["pilot_criteria"] or []
        clean = []
        for c in crit:
            label = (c.get("label") or "").strip()
            status = c.get("status") or "not_started"
            if not label:
                raise TenantError("critère sans libellé")
            if status not in CRITERION_STATUSES:
                raise TenantError(f"statut de critère : attendu parmi {', '.join(CRITERION_STATUSES)}")
            clean.append({"label": label[:300], "status": status})
        if len(clean) > 12:
            raise TenantError("12 critères au plus")
        org.pilot_criteria = clean
    return org
