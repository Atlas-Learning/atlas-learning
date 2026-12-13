"""Logique de session adaptative (Epic 4, T4.3) — réutilise T4.1/T4.2/T3.4.

Testable sans HTTP. Les endpoints FastAPI (app.py) ne font qu'appeler ces fonctions.
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.audit import log_action
from src.engine.selection import CompetencyState, ItemRef, select_next
from src.engine.service import ELO_START, on_response
from src.engine.stopping import StopConfig, should_stop
from src.items.quarantine import active_pool
from src.models.base import EdgeType, ResponseLanguage, ensure_utc, utcnow
from src.models.competency import Competency, CompetencyPrerequisite
from src.models.item import Item
from src.models.measurement import Response, StudentCompetencyAbility
from src.models.session import AssessmentSession


class AlreadyAnswered(Exception):
    """Item déjà répondu dans cette session (anti double-comptage, AC5)."""


class SessionCompleted(Exception):
    """Session terminée : toute nouvelle réponse est refusée (409 côté API).

    Contrairement à next_item (qui répond {done: true} — contrat de FIN de flux),
    accepter un POST de réponse ici bougerait l'Elo HORS du flux adaptatif, alors que
    l'arrêt a été décidé par should_stop (revue 2026-07-08).
    """


# Namespace UUIDv5 du projet pour dériver un response_id DÉTERMINISTE de
# (session_id, item_id) : rejouer le même submit (double-clic, retry réseau) produit
# le MÊME id, que le moteur reconnaît → son idempotence par response_id devient
# effective de bout en bout (revue 2026-07-07).
RESPONSE_ID_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "atlas-learning/response")


def _public_content(content: Optional[dict]) -> Optional[dict]:
    """Contenu SANS la clé de correction (jamais envoyée au client)."""
    if not content:
        return content
    return {k: v for k, v in content.items() if k != "answer"}


def grade_answer(item: Item, selected: str, lang: str = "en") -> bool:
    """Correction CÔTÉ SERVEUR : compare la réponse choisie à la clé de l'item."""
    content = item.content_ar if (lang == "ar" and item.content_ar) else item.content_en
    return selected is not None and selected == content.get("answer")


def start_session(
    s: Session, *, student_id: uuid.UUID, school_id: uuid.UUID,
    target_competency_ids: Optional[List] = None, locale: str = "en", subject: str = "MATH",
) -> AssessmentSession:
    # Locale validée ICI aussi (fonction appelable hors HTTP) : une valeur hors enum
    # ne serait rejetée que par Postgres — trop tard, et jamais sur SQLite (dev/CI).
    try:
        loc = ResponseLanguage(locale)
    except ValueError:
        raise ValueError(f"locale invalide : {locale!r} (attendu 'en' ou 'ar')")
    sess = AssessmentSession(
        student_id=student_id, school_id=school_id,
        target_competency_ids=[str(c) for c in target_competency_ids] if target_competency_ids else None,
        locale=loc, subject=subject,
    )
    s.add(sess)
    s.flush()  # pour disposer de sess.id
    log_action(s, action="session.create", school_id=school_id, resource_type="session",
               resource_id=sess.id, details={"student_id": str(student_id), "locale": loc.value})
    s.commit()
    return sess


def _seen_item_ids(s: Session, session_id) -> set:
    rows = s.execute(select(Response.item_id).where(Response.session_id == session_id)).scalars().all()
    return set(rows)


GRADE_BAND_BELOW, GRADE_BAND_ABOVE = 2, 1


def session_grade(s: Session, session: AssessmentSession) -> Optional[int]:
    """Niveau de référence d'une session : la classe du check-in, sinon celle du devoir, sinon
    la classe principale de l'élève. None si inconnu (pas de filtre)."""
    from src.models.checkin import CheckIn
    from src.models.homework import Homework
    from src.models.measurement import Student
    from src.models.org import Classroom
    cls_id = None
    if session.checkin_id:
        ci = s.get(CheckIn, session.checkin_id)
        cls_id = ci.classroom_id if ci else None
    if cls_id is None and session.homework_id:
        hw = s.get(Homework, session.homework_id)
        cls_id = hw.classroom_id if hw else None
    if cls_id is None:
        st = s.get(Student, session.student_id)
        cls_id = st.classroom_id if st else None
    cls = s.get(Classroom, cls_id) if cls_id else None
    return cls.grade if cls is not None and cls.grade is not None else None


def grade_band_ids(s: Session, session: AssessmentSession) -> Optional[set]:
    g = session_grade(s, session)
    if g is None:
        return None
    return set(s.execute(select(Competency.id).where(
        Competency.subject == (session.subject or "MATH"),
        Competency.grade >= g - GRADE_BAND_BELOW, Competency.grade <= g + GRADE_BAND_ABOVE)).scalars())


def _build(s: Session, session: AssessmentSession):
    """Construit candidats, états, items, prérequis HARD pour la sélection."""
    items_db = active_pool(s)
    # Défense en profondeur (Q10) : en session ARABE, seuls les items dont l'arabe est VALIDÉ
    # par le linguiste sont servables. `promote_to_active` l'exige déjà, mais un signalement
    # ultérieur repose ar_validated=False : l'item ne doit plus sortir en arabe.
    if ResponseLanguage(session.locale) == ResponseLanguage.AR:
        # Décision du 2026-12-13 : l'arabe provisoire des banques de matières est servi aussi.
        items_db = [it for it in items_db if it.content_ar and (it.ar_validated or it.ar_provisional)]
    # F4 : seules les compétences de la matière de la session sont proposées (le moteur, lui, ne
    # connaît pas les matières : on filtre ses entrées ici).
    subject_ids = set(s.execute(select(Competency.id).where(
        Competency.subject == (session.subject or "MATH"))).scalars())
    items_db = [it for it in items_db if it.competency_id in subject_ids]
    by_comp = {}
    for it in items_db:
        by_comp.setdefault(it.competency_id, []).append(it)

    candidate_ids = set(by_comp)
    if session.target_competency_ids:
        targets = {uuid.UUID(c) if isinstance(c, str) else c for c in session.target_competency_ids}
        candidate_ids &= targets
    else:
        # Phase H (maths K-12) : sans compétences visées, la session reste dans la bande de niveaux
        # de la classe — deux niveaux en dessous, un au-dessus (une 4e : G2–G5).
        band = grade_band_ids(s, session)
        if band is not None:
            candidate_ids &= band

    abilities = {
        a.competency_id: a
        for a in s.execute(
            select(StudentCompetencyAbility).where(StudentCompetencyAbility.student_id == session.student_id)
        ).scalars()
    }

    def state(cid) -> CompetencyState:
        a = abilities.get(cid)
        if a is None:
            return CompetencyState(cid, ELO_START, 0.0, 0)
        return CompetencyState(cid, a.ability_elo, a.confidence, a.n_direct)

    hard_prereqs = {}
    for e in s.execute(
        select(CompetencyPrerequisite).where(CompetencyPrerequisite.edge_type == EdgeType.HARD)
    ).scalars():
        hard_prereqs.setdefault(e.target_id, []).append(e.source_id)

    candidates = [state(cid) for cid in candidate_ids]
    referenced = set(candidate_ids)
    for cid in candidate_ids:
        referenced.update(hard_prereqs.get(cid, []))
    states_by_id = {cid: state(cid) for cid in referenced}

    items = [ItemRef(it.id, it.competency_id, it.difficulty_elo, "active") for it in items_db]
    return candidates, states_by_id, items, hard_prereqs


def _finish(s: Session, session: AssessmentSession, reason: str) -> dict:
    session.status = "completed"
    session.stop_reason = reason
    session.ended_at = utcnow()
    s.commit()
    return {"done": True, "reason": reason}


def _homework_config(s: Session, session: AssessmentSession) -> StopConfig:
    """F3 : un devoir maison s'arrête au nombre de questions demandé, pas à la confiance ni au
    temps (l'élève répond quand il veut, chez lui)."""
    from src.models.homework import Homework  # import local : évite un cycle au chargement
    hw = s.get(Homework, session.homework_id)
    n = hw.n_questions if hw is not None else StopConfig().max_items
    return StopConfig(confidence_threshold=2.0, max_items=n, max_time_s=float("inf"))


# H9 (retours test 2026-12, décision D2) : un check-in s'arrête dès que le moteur est assez sûr,
# ou au plus tard à 15 questions ou 12 minutes ; l'élève voit ce maximum.
CHECKIN_STOP = StopConfig(confidence_threshold=StopConfig().confidence_threshold, max_items=15, max_time_s=720.0)


def session_config(s: Session, session: AssessmentSession) -> StopConfig:
    if session.homework_id is not None:
        return _homework_config(s, session)
    if session.checkin_id is not None:
        return CHECKIN_STOP
    return StopConfig()


def next_item(s: Session, session: AssessmentSession, config: StopConfig = StopConfig()) -> dict:
    if session.status == "completed":
        return {"done": True, "reason": session.stop_reason}
    if config == StopConfig():
        config = session_config(s, session)

    candidates, states_by_id, items, hard_prereqs = _build(s, session)
    seen = _seen_item_ids(s, session.id)
    n_served = len(seen)
    # ensure_utc : started_at relu de SQLite est naïf (convention UTC) → sans
    # normalisation, la soustraction aware − naïf lèverait TypeError.
    elapsed = (utcnow() - ensure_utc(session.started_at)).total_seconds()
    decision = should_stop([c.confidence for c in candidates], n_served, elapsed, config)
    if decision.stop:
        return _finish(s, session, decision.reason)

    # Une session n'accepte qu'UNE réponse par item (contrainte unique, AlreadyAnswered) : on ne
    # propose donc au moteur que les items pas encore servis. Sans ce filtre, le repli « tout vu
    # → répétition » de pick_item servait un item déjà répondu et l'élève restait bloqué (409).
    # Une compétence épuisée sort des candidats ; plus rien → arrêt standard « no_items ».
    fresh_items = [it for it in items if it.item_id not in seen]
    comp, item_id = select_next(candidates, fresh_items, seen,
                                hard_prereqs=hard_prereqs, states_by_id=states_by_id)
    if item_id is None:
        return _finish(s, session, "no_items")

    item = s.get(Item, item_id)
    return {
        "done": False,
        "session_id": str(session.id),
        "competency_id": str(comp),
        "item_id": str(item.id),
        "answer_format": item.answer_format.value,
        "content_en": _public_content(item.content_en),       # sans la clé de correction
        "content_ar": _public_content(item.content_ar),       # peut être None (AR non traduit)
        # H9/H10 : position et maximum annoncé à l'élève (« Question 6 sur 15 au plus »)
        "position": n_served + 1,
        "max_items": config.max_items,
        "fixed_length": session.homework_id is not None,
    }


def submit_response(
    s: Session, session: AssessmentSession, *, item_id: uuid.UUID,
    is_correct: bool, response_time_ms: Optional[int] = None,
    config: StopConfig = StopConfig(), selected: Optional[str] = None,
) -> dict:
    # Session terminée → refus AVANT tout effet (revue 2026-07-08) : sans cette garde,
    # un client pouvait POSTer des réponses après l'arrêt et bouger l'Elo hors flux.
    if session.status != "active":
        raise SessionCompleted(str(session.id))
    # Garde rapide (non atomique) : rejette le double-submit déjà commité.
    if item_id in _seen_item_ids(s, session.id):
        raise AlreadyAnswered(str(item_id))
    # response_id déterministe : le rejeu du même (session, item) produit le même id
    # → le moteur le reconnaît et ne réapplique RIEN (plus de uuid4 neuf à chaque appel).
    response_id = uuid.uuid5(RESPONSE_ID_NAMESPACE, f"{session.id}:{item_id}")
    def _apply():
        return on_response(
            s, student_id=session.student_id, item_id=item_id, is_correct=is_correct,
            school_id=session.school_id, session_id=session.id,
            response_time_ms=response_time_ms, response_id=response_id,
            language=session.locale,   # C-0 : la Response porte la langue de SA session
            selected=selected,         # Q16 : option choisie (analyse des distracteurs)
            source="home" if session.homework_id else "class",   # F3 / Q23
        )

    try:
        resp = _apply()
    except IntegrityError:
        # on_response a déjà fait le rollback complet. DEUX causes distinctes
        # (revue adversariale 2026-07-07) — les confondre perdait des réponses :
        #   1. double-submit : la PK du response_id déterministe / la contrainte unique
        #      (session_id, item_id) a rejeté le doublon → la Response EXISTE déjà
        #      (commitée par la transaction gagnante) → même contrat que la garde : 409 ;
        #   2. création CONCURRENTE d'une ligne ability manquante (PK composite
        #      student/competency, cf. engine/service.py) : la Response n'a PAS été
        #      enregistrée — un 409 la perdrait silencieusement. La transaction adverse
        #      a commité la ligne → on REJOUE une fois (le SELECT FOR UPDATE verrouille
        #      désormais la ligne existante).
        if s.get(Response, response_id) is not None:
            raise AlreadyAnswered(str(item_id))
        try:
            resp = _apply()
        except IntegrityError:
            # Le rejeu perd à son tour : si la Response existe maintenant, c'est un
            # vrai double-submit (409) ; sinon on laisse remonter (500 honnête,
            # le client peut rejouer) plutôt que de prétendre à un doublon.
            if s.get(Response, response_id) is not None:
                raise AlreadyAnswered(str(item_id))
            raise
    # Rejeu passé SOUS la garde (course) : on_response a reconnu le response_id existant
    # et n'a RIEN réappliqué (attribut transitoire `replayed`, cf. engine/service.py).
    # Sans ce test, on ré-émettait une 2e entrée AuditLog 'response.submit' et on
    # répondait 200 — alors que le même rejeu plus tard donne 409 (sémantique de replay
    # non déterministe, revue 2026-07-08) → 409 uniforme, zéro audit dupliqué.
    if getattr(resp, "replayed", False):
        raise AlreadyAnswered(str(item_id))
    log_action(s, action="response.submit", school_id=session.school_id, resource_type="response",
               resource_id=resp.id, details={"student_id": str(session.student_id),
                                             "item_id": str(item_id), "correct": is_correct})
    s.commit()
    return next_item(s, session, config)
