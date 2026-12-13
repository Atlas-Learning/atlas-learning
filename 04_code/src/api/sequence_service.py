"""Séquences de l'enseignant (phase I, I4). Évaluation composée par l'enseignant avec ses
exercices d'école, dans son ordre ; résultats dans le dossier de l'élève, hors mesures Atlas.

Le moteur n'est jamais appelé : pas de `AssessmentSession`, pas de `Response`, pas de mise à
jour de maîtrise ni de difficulté (décision 6 du 2026-12-13).
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import school_items_service as items_svc
from src.api.display import student_display_name
from src.api.views_service import _class_student_ids
from src.audit import log_action
from src.items import school_checks
from src.models.base import ItemOrigin, ItemStatus, utcnow
from src.models.competency import Competency
from src.models.item import Item
from src.models.measurement import Student
from src.models.org import Classroom
from src.models.sequence import SequenceAnswer, TeacherSequence
from src.rbac.authz import UserContext

MAX_ITEMS = 40


class SequenceError(ValueError):
    pass


# --- création ----------------------------------------------------------------------------

def create(s: Session, ctx: UserContext, cls: Classroom, *, title: str, item_ids: List[uuid.UUID],
           student_ids: Optional[List[uuid.UUID]] = None, due_on: Optional[date] = None,
           note: Optional[str] = None) -> TeacherSequence:
    title = (title or "").strip()
    if not title:
        raise SequenceError("donnez un titre à l'évaluation")
    ids = list(dict.fromkeys(item_ids or []))          # ordre gardé, doublons retirés
    if not ids:
        raise SequenceError("choisissez au moins un exercice")
    if len(ids) > MAX_ITEMS:
        raise SequenceError(f"{MAX_ITEMS} exercices au plus")
    for iid in ids:
        if not usable(s, ctx, cls, s.get(Item, iid)):
            raise SequenceError("exercice indisponible : vos exercices, ceux partagés avec vous, ou la banque Atlas de la matière")
    members = _class_student_ids(s, cls.id)
    chosen = None
    if student_ids:
        chosen = [str(x) for x in dict.fromkeys(student_ids)]
        if not {uuid.UUID(x) for x in chosen} <= members:
            raise SequenceError("élève hors de cette classe")
    if due_on is not None and due_on < date.today():
        raise SequenceError("échéance dans le passé")
    seq = TeacherSequence(school_id=cls.school_id, classroom_id=cls.id, created_by=ctx.user_id, title=title[:120],
                          item_ids=[str(i) for i in ids], student_ids=chosen, due_on=due_on,
                          note=((note or "").strip()[:280] or None))
    s.add(seq)
    s.flush()
    log_action(s, action="sequence.create", school_id=cls.school_id, user_id=ctx.user_id,
               resource_type="teacher_sequence", resource_id=seq.id,
               details={"classroom_id": str(cls.id), "n_items": len(ids), "targeted": bool(chosen)})
    return seq


def usable(s: Session, ctx: UserContext, cls: Classroom, it: Optional[Item]) -> bool:
    """Exercice utilisable dans une séquence : exercice d'école visible par l'enseignant, ou
    question EN MESURE de la banque Atlas dans la matière de la classe (décision du 2026-12-13).
    Dans une séquence, même une question de banque ne compte pas dans la mesure."""
    if it is None or it.deleted_at is not None:
        return False
    if it.origin == ItemOrigin.SCHOOL:
        return it.status == ItemStatus.CLASS_USE and items_svc.can_see(s, ctx, it)
    if it.status != ItemStatus.ACTIVE:
        return False
    comp = s.get(Competency, it.competency_id)
    return comp is not None and (comp.subject or "MATH") == (cls.subject or "MATH")


def bank_items(s: Session, cls: Classroom, competency_id: uuid.UUID, limit: int = 40) -> List[dict]:
    comp = s.get(Competency, competency_id)
    if comp is None or (comp.subject or "MATH") != (cls.subject or "MATH"):
        return []
    rows = s.execute(select(Item).where(Item.competency_id == comp.id, Item.status == ItemStatus.ACTIVE,
                                        Item.origin != ItemOrigin.SCHOOL, Item.deleted_at.is_(None))
                     .order_by(Item.difficulty_prior, Item.id).limit(limit)).scalars()
    return [{"id": str(it.id), "stem": (it.content_en or {}).get("stem", ""), "answer_format": it.answer_format.value,
             "has_figure": bool((it.content_en or {}).get("figure")), "source": "atlas"} for it in rows]


def assigned_ids(s: Session, seq: TeacherSequence) -> set:
    members = _class_student_ids(s, seq.classroom_id)
    if seq.student_ids:
        return {uuid.UUID(x) for x in seq.student_ids} & members
    return members


def is_open(seq: TeacherSequence) -> bool:
    return seq.cancelled_at is None and seq.closed_at is None


# --- lecture -----------------------------------------------------------------------------

def _answers(s: Session, seq: TeacherSequence) -> List[SequenceAnswer]:
    return list(s.execute(select(SequenceAnswer).where(SequenceAnswer.sequence_id == seq.id)).scalars())


def _status(n_done: int, n_items: int) -> str:
    return "done" if n_done >= n_items else ("in_progress" if n_done else "not_started")


def summary(s: Session, seq: TeacherSequence) -> dict:
    who = assigned_ids(s, seq)
    ans = [a for a in _answers(s, seq) if a.student_id in who]
    n = len(seq.item_ids)
    per: Dict[uuid.UUID, int] = {}
    for a in ans:
        per[a.student_id] = per.get(a.student_id, 0) + 1
    return {
        "id": str(seq.id), "classroom_id": str(seq.classroom_id), "title": seq.title, "n_items": n,
        "due_on": seq.due_on.isoformat() if seq.due_on else None, "note": seq.note,
        "targeted": bool(seq.student_ids), "n_assigned": len(who),
        "n_done": sum(1 for v in per.values() if v >= n),
        "n_started": sum(1 for v in per.values() if 0 < v < n),
        "pct_correct": round(100 * sum(1 for a in ans if a.is_correct) / len(ans)) if ans else None,
        "status": "cancelled" if seq.cancelled_at else ("closed" if seq.closed_at else "open"),
        "created_at": seq.created_at.isoformat() if seq.created_at else None,
        "counts_in_mastery": False,
    }


def _stem(it: Optional[Item]) -> str:
    return (it.content_en or {}).get("stem", "") if it else ""


def detail(s: Session, seq: TeacherSequence) -> dict:
    who = assigned_ids(s, seq)
    ans = [a for a in _answers(s, seq) if a.student_id in who]
    items = {str(i): s.get(Item, uuid.UUID(i)) for i in seq.item_ids}
    by_student: Dict[uuid.UUID, Dict[str, bool]] = {}
    for a in ans:
        by_student.setdefault(a.student_id, {})[str(a.item_id)] = a.is_correct
    students = []
    for sid in who:
        st = s.get(Student, sid)
        got = by_student.get(sid, {})
        students.append({
            "student_id": str(sid), "display_name": student_display_name(st),
            "status": _status(len(got), len(seq.item_ids)),
            "n_answered": len(got), "n_correct": sum(1 for v in got.values() if v),
            "answers": [got.get(i) for i in seq.item_ids],          # None = pas encore répondu
        })
    students.sort(key=lambda r: ({"done": 0, "in_progress": 1, "not_started": 2}[r["status"]], r["display_name"] or ""))
    from src.api.suspect_service import suspicions
    flags = suspicions(s, [it for it in items.values() if it is not None])
    item_rows = []
    for pos, i in enumerate(seq.item_ids):
        got = [a.is_correct for a in ans if str(a.item_id) == i]
        it = items[i]
        item_rows.append({"item_id": i, "position": pos + 1, "stem": _stem(it),
                          "answer_format": it.answer_format.value if it else None,
                          "n_answers": len(got), "pct_correct": round(100 * sum(got) / len(got)) if got else None,
                          "source": "school" if it is not None and it.origin == ItemOrigin.SCHOOL else "atlas",
                          "suspect": flags.get(i)})
    return dict(summary(s, seq), students=students, items=item_rows)


# --- élève -------------------------------------------------------------------------------

def for_student(s: Session, st: Student) -> List[dict]:
    live = set(s.execute(select(Classroom.id).where(Classroom.school_id == st.school_id,
                                                    Classroom.deleted_at.is_(None))).scalars())
    rows = s.execute(select(TeacherSequence).where(TeacherSequence.school_id == st.school_id,
                                                   TeacherSequence.cancelled_at.is_(None))
                     .order_by(TeacherSequence.created_at.desc())).scalars()
    rows = [x for x in rows if x.classroom_id in live]
    out = []
    for seq in rows:
        if st.id not in assigned_ids(s, seq):
            continue
        n = len(seq.item_ids)
        done = len(list(s.execute(select(SequenceAnswer.id).where(SequenceAnswer.sequence_id == seq.id,
                                                                  SequenceAnswer.student_id == st.id)).scalars()))
        status = _status(done, n)
        if status == "done" and not is_open(seq):
            continue
        if seq.closed_at is not None and status != "done":
            continue
        out.append({"id": str(seq.id), "title": seq.title, "n_items": n, "n_answered": done, "status": status,
                    "due_on": seq.due_on.isoformat() if seq.due_on else None, "note": seq.note})
    return out


def _content_for(it: Item, lang: str) -> tuple:
    use_ar = lang == "ar" and bool(it.content_ar)
    c = it.content_ar if use_ar else it.content_en
    return {k: v for k, v in (c or {}).items() if k != "answer"}, ("ar" if use_ar else "en")


def next_question(s: Session, seq: TeacherSequence, st: Student, lang: str = "en") -> dict:
    """Prochaine question dans l'ordre de l'enseignant (sans la réponse), ou fin."""
    if st.id not in assigned_ids(s, seq) or seq.cancelled_at is not None:
        raise SequenceError("not_assigned")
    seen = {str(x) for x in s.execute(select(SequenceAnswer.item_id).where(
        SequenceAnswer.sequence_id == seq.id, SequenceAnswer.student_id == st.id)).scalars()}
    n = len(seq.item_ids)
    for pos, i in enumerate(seq.item_ids):
        if i in seen:
            continue
        if seq.closed_at is not None:
            break
        it = s.get(Item, uuid.UUID(i))
        if it is None or it.deleted_at is not None:
            continue
        content, language = _content_for(it, lang)
        return {"done": False, "sequence_id": str(seq.id), "title": seq.title, "item_id": i, "position": pos + 1,
                "total": n, "answer_format": it.answer_format.value, "content": content, "language": language,
                "counts_in_mastery": False}
    return {"done": True, "sequence_id": str(seq.id), "title": seq.title, "total": n, "n_answered": len(seen),
            "counts_in_mastery": False}


def answer(s: Session, seq: TeacherSequence, st: Student, *, item_id: uuid.UUID, given: str) -> None:
    if st.id not in assigned_ids(s, seq) or seq.cancelled_at is not None:
        raise SequenceError("not_assigned")
    if seq.closed_at is not None:
        raise SequenceError("closed")
    if str(item_id) not in seq.item_ids:
        raise SequenceError("question hors de cette évaluation")
    if s.execute(select(SequenceAnswer.id).where(SequenceAnswer.sequence_id == seq.id, SequenceAnswer.student_id == st.id,
                                                 SequenceAnswer.item_id == item_id)).first():
        raise SequenceError("already_answered")
    it = s.get(Item, item_id)
    ok = school_checks.is_correct(it.answer_format.value, (it.content_en or {}).get("answer", ""), given)
    s.add(SequenceAnswer(sequence_id=seq.id, student_id=st.id, item_id=item_id,
                         position=seq.item_ids.index(str(item_id)) + 1, selected=(given or "")[:200], is_correct=ok))
    if it.origin == ItemOrigin.SCHOOL and it.status == ItemStatus.CLASS_USE:
        it.n_responses = (it.n_responses or 0) + 1     # compteur du seuil Q7, comme une question de sortie


# --- dossier de l'élève ------------------------------------------------------------------

def student_record(s: Session, st: Student) -> List[dict]:
    """Évaluations de l'enseignant dans le dossier de l'élève (fiche, export) : score par séquence,
    jamais mélangé à la maîtrise Atlas."""
    seq_ids = set(s.execute(select(SequenceAnswer.sequence_id).where(SequenceAnswer.student_id == st.id)).scalars())
    out = []
    for sid in seq_ids:
        seq = s.get(TeacherSequence, sid)
        if seq is None or seq.cancelled_at is not None:
            continue
        ans = list(s.execute(select(SequenceAnswer).where(SequenceAnswer.sequence_id == sid,
                                                           SequenceAnswer.student_id == st.id)).scalars())
        last = max(a.answered_at for a in ans)
        out.append({"sequence_id": str(sid), "title": seq.title, "classroom_id": str(seq.classroom_id),
                    "n_items": len(seq.item_ids), "n_answered": len(ans), "n_correct": sum(1 for a in ans if a.is_correct),
                    "last_answer_at": last.isoformat() if last else None, "counts_in_mastery": False})
    out.sort(key=lambda r: r["last_answer_at"] or "", reverse=True)
    return out


def close(s: Session, seq: TeacherSequence, actor: Optional[uuid.UUID]) -> None:
    seq.closed_at = utcnow()
    log_action(s, action="sequence.close", school_id=seq.school_id, user_id=actor,
               resource_type="teacher_sequence", resource_id=seq.id, details={})


def cancel(s: Session, seq: TeacherSequence, actor: Optional[uuid.UUID]) -> None:
    seq.cancelled_at = utcnow()
    log_action(s, action="sequence.cancel", school_id=seq.school_id, user_id=actor,
               resource_type="teacher_sequence", resource_id=seq.id, details={})
