"""Console IT (refonte D5, écrans I1 et I2) — logique testable sans HTTP.

I1 · SSO et roster : fournisseurs OIDC activés (configuration d'environnement, émetteur masqué),
avertissements de synchronisation ACTIONNABLES calculés depuis l'état réel du tenant (élèves sans
classe, enseignants hors domaine autorisé, classes sans niveau, dernière synchronisation en
erreur ou bloquée par le garde-fou de désactivation).

I2 · Données et conformité : où et quoi (région d'hébergement, données collectées et non
collectées, aucun modèle d'IA sur les données d'élève au runtime — invariant 2), rétention
RÉELLE (plafond juridique de `scripts/purge_retention.py`, pas un choix libre), legal holds,
export et effacement par élève, documents fournisseurs (à rédiger, Q10).
"""
from __future__ import annotations

import os
import re
import uuid
from typing import Dict, List, Optional

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from src.models.base import Role, ensure_utc
from src.models.checkin import CheckIn
from src.models.measurement import Response, School, Student, StudentCompetencyAbility
from src.models.org import (
    TenantIntegration,
    AppUser, Classroom, Membership, Organization, ParentStudent, RosterRun, StudentClassroom, TeacherClassroom,
)
from src.models.item import SchoolItemResponse
from src.models.plan import PlanActionMember, Proof
from src.models.session import AssessmentSession
from src.rbac import oidc

# Mêmes valeurs que scripts/purge_retention.py (plafond juridique, avis 2026-07-08).
DEFAULT_RETENTION_DAYS = 30
MAX_RETENTION_DAYS = 30

# Région d'hébergement : tranchée dans le PRD (01_strategie/PRD-Atlas-Learning.md, « Hébergement :
# Oracle Cloud (OCI), région UAE ») et confirmée le 2026-12-12.
HOSTING_REGION = {"en": "United Arab Emirates (Oracle Cloud)", "ar": "الإمارات العربية المتحدة (Oracle Cloud)"}

# Données collectées / non collectées : liste FERMÉE, alignée sur le modèle (pas de nom stocké :
# l'élève est identifié par l'e-mail scolaire et la référence du roster).
# Refonte G0 (Q26) : le prénom vient de l'IdP de l'école ; le nom de famille n'est jamais gardé.
COLLECTED = ["school_email", "first_name", "roster_reference", "class", "answers", "skill_estimates"]
NOT_COLLECTED = ["surname", "photos", "audio", "location", "free_text_chat"]

# Droit applicable par pays de l'école. [À CLARIFIER] relecture juridique avant affichage client.
APPLICABLE_LAW = {
    "AE": {"en": "Federal Decree-Law No. 45 of 2021 (PDPL)", "ar": "المرسوم بقانون اتحادي رقم 45 لسنة 2021"},
    "SA": {"en": "Personal Data Protection Law (PDPL)", "ar": "نظام حماية البيانات الشخصية"},
}

# Documents fournisseurs : contenu à rédiger hors code (Q10). L'écran affiche « à venir ».
VENDOR_DOCUMENTS = ["dpa", "third_party_risk", "security_overview", "parent_consent"]


def _domain_of(email: str) -> str:
    return email.rsplit("@", 1)[-1].lower() if "@" in email else ""


def _school_ids(s: Session, org: Organization) -> List[uuid.UUID]:
    return list(s.execute(select(School.id).where(School.organization_id == org.id,
                                                  School.deleted_at.is_(None))).scalars())


# --- I1 -----------------------------------------------------------------------------------

def sso_status() -> dict:
    """Fournisseurs OIDC activés par l'environnement. L'émetteur est masqué (seul l'hôte et le
    chemin final restent lisibles). Atlas ne stocke aucun mot de passe ; la MFA reste à l'IdP."""
    providers = []
    for key in oidc.enabled_providers():
        issuer = oidc._issuer_for(key) or ""
        masked = re.sub(r"(https?://[^/]+/)([^/]+)(/.*)?", lambda m: m.group(1) + "••••" + (m.group(3) or ""), issuer)
        providers.append({"key": key, "issuer": masked or None})
    return {"providers": providers, "stores_passwords": False, "mfa": "identity_provider"}


def roster_warnings(s: Session, org: Organization) -> dict:
    sids = _school_ids(s, org)
    warnings: List[dict] = []
    # 1. élèves vivants sans aucune classe (ni principale, ni inscription)
    if sids:
        students = s.execute(select(Student).where(Student.school_id.in_(sids), Student.deleted_at.is_(None))).scalars().all()
        enrolled = set(s.execute(select(StudentClassroom.student_id).where(
            StudentClassroom.student_id.in_([st.id for st in students]))).scalars()) if students else set()
        no_class = [st for st in students if st.classroom_id is None and st.id not in enrolled]
        if no_class:
            warnings.append({"kind": "students_without_class", "count": len(no_class), "action": "review_roster"})
        # 2. classes vivantes sans niveau (le coordinateur ne les voit pas)
        no_grade = s.execute(select(Classroom).where(Classroom.school_id.in_(sids), Classroom.deleted_at.is_(None),
                                                     Classroom.grade.is_(None))).scalars().all()
        if no_grade:
            warnings.append({"kind": "classes_without_grade", "count": len(no_grade), "action": "set_grade",
                             "classes": [{"classroom_id": str(c.id), "name": c.name, "school_id": str(c.school_id)}
                                         for c in no_grade[:20]]})
    # 3. enseignants dont l'e-mail sort du domaine autorisé de l'organisation
    from src.onboarding.domains import verified_domains
    doms = [d.lower() for d in verified_domains(s, org)]
    if doms:
        scope = [Membership.organization_id == org.id] + ([Membership.school_id.in_(sids)] if sids else [])
        teacher_ids = set(s.execute(select(Membership.user_id).where(
            Membership.role == Role.TEACHER, or_(*scope))).scalars())
        outside = [u for u in (s.get(AppUser, uid) for uid in teacher_ids)
                   if u is not None and u.deleted_at is None and _domain_of(u.email) not in doms]
        if outside:
            warnings.append({"kind": "teachers_outside_domain", "count": len(outside), "action": "check_domains"})
    # 4. dernière synchronisation
    last = s.execute(select(RosterRun).where(RosterRun.organization_id == org.id)
                     .order_by(RosterRun.started_at.desc()).limit(1)).scalar_one_or_none()
    if last is not None:
        if last.status == "blocked":
            warnings.append({"kind": "sync_blocked", "count": last.pending_deactivations, "action": "approve_deactivations"})
        elif last.status == "error" or last.error_count:
            warnings.append({"kind": "sync_errors", "count": last.error_count or 1, "action": "retry_sync",
                             "summary": last.summary})
    # 5. H29 (retours test 2026-12) : une synchronisation qui a échoué avant de créer un passage
    #    (fournisseur injoignable) laisse l'intégration en erreur — c'est aussi un avertissement.
    integ = s.execute(select(TenantIntegration).where(TenantIntegration.organization_id == org.id)).scalars().first()
    if integ is not None and integ.status == "error" and not any(w["kind"] == "sync_errors" for w in warnings):
        warnings.append({"kind": "sync_errors", "count": 1, "action": "retry_sync", "summary": integ.last_error})
    blocking = {"sync_blocked", "sync_errors"}
    return {"warnings": warnings, "blocking": any(w["kind"] in blocking for w in warnings),
            "allowed_domains": doms,
            "last_run": None if last is None else {
                "status": last.status, "started_at": ensure_utc(last.started_at).isoformat() if last.started_at else None,
                "created": last.created_count, "updated": last.updated_count, "errors": last.error_count}}


# --- I2 -----------------------------------------------------------------------------------

def retention_days() -> int:
    try:
        configured = int(os.environ.get("RETENTION_DAYS", DEFAULT_RETENTION_DAYS))
    except ValueError:
        configured = DEFAULT_RETENTION_DAYS
    return max(0, min(configured, MAX_RETENTION_DAYS))


def data_governance(s: Session, org: Organization) -> dict:
    schools = s.execute(select(School).where(School.organization_id == org.id, School.deleted_at.is_(None))
                        .order_by(School.name)).scalars().all()
    sids = [sc.id for sc in schools]
    held_students = s.execute(select(Student.id).where(Student.school_id.in_(sids), Student.legal_hold.is_not(None))
                              ).scalars().all() if sids else []
    countries = sorted({sc.country for sc in schools if sc.country})
    return {
        "organization": {"id": str(org.id), "name": org.name},
        "hosting_region": HOSTING_REGION,
        "collected": COLLECTED,
        "not_collected": NOT_COLLECTED,
        "ai_on_student_data": "none_at_runtime",
        "audit_log": "append_only",
        "applicable_law": [{"country": c, **APPLICABLE_LAW[c]} for c in countries if c in APPLICABLE_LAW],
        "retention": {"days_after_leaving": retention_days(), "max_days": MAX_RETENTION_DAYS,
                      "legal_hold_students": len(held_students),
                      "legal_hold_schools": [{"school_id": str(sc.id), "name": sc.name}
                                             for sc in schools if sc.legal_hold is not None]},
        "documents": [{"key": k, "status": "to_be_written"} for k in VENDOR_DOCUMENTS],
    }


def list_students(s: Session, org: Organization, *, q: Optional[str] = None, limit: int = 50) -> List[dict]:
    """Élèves vivants du tenant, identifiés comme le roster les identifie (e-mail scolaire,
    référence) — pour choisir l'élève à exporter ou effacer. Aucun résultat d'apprentissage."""
    sids = _school_ids(s, org)
    if not sids:
        return []
    schools = {sc.id: sc.name for sc in s.execute(select(School).where(School.id.in_(sids))).scalars()}
    classes = {c.id: c.name for c in s.execute(select(Classroom).where(Classroom.school_id.in_(sids))).scalars()}
    out = []
    needle = (q or "").strip().lower()
    for st in s.execute(select(Student).where(Student.school_id.in_(sids), Student.deleted_at.is_(None))
                        .order_by(Student.external_ref, Student.id)).scalars():
        email = None
        if st.user_id:
            u = s.get(AppUser, st.user_id)
            email = u.email if u is not None else None
        label = email or st.external_ref or str(st.id)
        if needle and needle not in label.lower() and needle not in (st.external_ref or "").lower() \
                and needle not in (st.first_name or "").lower():
            continue
        out.append({"student_id": str(st.id), "label": label, "external_ref": st.external_ref,
                    "first_name": st.first_name,
                    "school": schools.get(st.school_id), "class": classes.get(st.classroom_id),
                    "legal_hold": st.legal_hold is not None})
        if len(out) >= limit:
            break
    return out


def export_student(s: Session, student: Student) -> dict:
    """Export des données d'UN élève (portabilité, droit d'accès) : tout ce qu'Atlas détient sur
    lui, sans données d'autres élèves."""
    user = s.get(AppUser, student.user_id) if student.user_id else None
    classes = set(s.execute(select(StudentClassroom.classroom_id).where(StudentClassroom.student_id == student.id)).scalars())
    if student.classroom_id:
        classes.add(student.classroom_id)
    responses = s.execute(select(Response).where(Response.student_id == student.id).order_by(Response.created_at)).scalars().all()
    abilities = s.execute(select(StudentCompetencyAbility).where(StudentCompetencyAbility.student_id == student.id)).scalars().all()
    sessions = s.execute(select(AssessmentSession).where(AssessmentSession.student_id == student.id)).scalars().all()
    members = s.execute(select(PlanActionMember).where(PlanActionMember.student_id == student.id)).scalars().all()
    proofs = s.execute(select(Proof).where(Proof.student_id == student.id)).scalars().all()
    guardians = s.execute(select(ParentStudent).where(ParentStudent.student_id == student.id)).scalars().all()
    exit_answers = s.execute(select(SchoolItemResponse).where(SchoolItemResponse.student_id == student.id)
                             .order_by(SchoolItemResponse.created_at)).scalars().all()

    def iso(dt):
        return ensure_utc(dt).isoformat() if dt else None
    return {
        "student": {"id": str(student.id), "school_id": str(student.school_id), "external_ref": student.external_ref,
                    "first_name": student.first_name, "email": user.email if user else None, "classroom_ids": sorted(str(c) for c in classes),
                    "legal_hold": iso(student.legal_hold)},
        "responses": [{"item_id": str(r.item_id), "competency_id": str(r.competency_id), "is_correct": r.is_correct,
                       "selected": r.selected, "language": r.language.value, "created_at": iso(r.created_at)}
                      for r in responses],
        "skill_estimates": [{"competency_id": str(a.competency_id), "ability_elo": a.ability_elo,
                             "confidence": a.confidence, "n_direct": a.n_direct, "measured": a.n_direct > 0,
                             "last_measured_at": iso(a.last_measured_at)} for a in abilities],
        "sessions": [{"id": str(x.id), "checkin_id": str(x.checkin_id) if x.checkin_id else None} for x in sessions],
        "plan_groups": [{"action_id": str(m.action_id), "source": m.source.value, "removed_by_teacher": m.removed_by_teacher,
                         "observed_error": m.observed_error} for m in members],
        "proofs": [{"action_id": str(p.action_id), "competency_id": str(p.competency_id), "before_elo": p.before_elo,
                    "after_elo": p.after_elo, "outcome": p.outcome.value} for p in proofs],
        "guardians": [str(g.user_id) for g in guardians],
        # Refonte E2 : réponses aux questions de sortie (items d'école), hors mesure.
        "exit_answers": [{"item_id": str(r.item_id), "is_correct": r.is_correct, "selected": r.selected,
                          "created_at": iso(r.created_at)} for r in exit_answers],
        # Phase I (I4) : réponses aux évaluations de l'enseignant, hors mesure Atlas.
        "sequence_answers": _sequence_answers(s, student.id, iso),
    }


def _sequence_answers(s, student_id, iso) -> list:
    from src.models.sequence import SequenceAnswer
    rows = s.execute(select(SequenceAnswer).where(SequenceAnswer.student_id == student_id)
                     .order_by(SequenceAnswer.answered_at)).scalars()
    return [{"sequence_id": str(r.sequence_id), "item_id": str(r.item_id), "position": r.position,
             "selected": r.selected, "is_correct": r.is_correct, "answered_at": iso(r.answered_at)} for r in rows]
