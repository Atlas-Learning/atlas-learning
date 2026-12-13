"""F3 · Devoirs maison — création, suivi enseignant, liste et démarrage côté élève.

Les réponses d'un devoir passent par le même moteur que la classe et COMPTENT dans la mesure
(Q23) ; elles portent `response.source = "home"`. Le suivi enseignant donne, par élève :
pas commencé, en cours, terminé, et le nombre de bonnes réponses — comme les autres vues de la
classe (l'enseignant voit ses élèves). Aucun agrégat par enseignant (invariant 4).
"""
from __future__ import annotations

import uuid
from datetime import date
from typing import List, Optional

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from src.api.display import student_display_name
from src.api.session_service import start_session
from src.api.views_service import _class_student_ids
from src.audit import log_action
from src.models.base import utcnow
from src.models.competency import Competency
from src.models.homework import Homework
from src.models.measurement import Response, Student
from src.models.org import Classroom
from src.models.session import AssessmentSession

N_MIN, N_MAX = 3, 20


class HomeworkError(ValueError):
    pass


def create(s: Session, cls: Classroom, *, competency_ids: List[uuid.UUID], n_questions: int, due_on: date,
           student_ids: Optional[List[uuid.UUID]], note: Optional[str], actor: Optional[uuid.UUID]) -> Homework:
    if not competency_ids:
        raise HomeworkError("au moins une compétence")
    if not N_MIN <= n_questions <= N_MAX:
        raise HomeworkError(f"nombre de questions : {N_MIN} à {N_MAX}")
    if due_on < date.today():
        raise HomeworkError("l'échéance est passée")
    subject = cls.subject or "MATH"
    comps = s.execute(select(Competency.id).where(Competency.id.in_(competency_ids),
                                                  Competency.subject == subject)).scalars().all()
    if len(set(comps)) != len(set(competency_ids)):
        raise HomeworkError("compétence inconnue ou d'une autre matière que la classe")
    members = _class_student_ids(s, cls.id)
    if student_ids:
        if not set(student_ids) <= members:
            raise HomeworkError("élève hors de cette classe")
    hw = Homework(school_id=cls.school_id, classroom_id=cls.id, created_by=actor, subject=subject,
                  competency_ids=[str(c) for c in dict.fromkeys(competency_ids)], n_questions=n_questions,
                  due_on=due_on, student_ids=[str(x) for x in student_ids] if student_ids else None,
                  note=(note or "").strip()[:280] or None)
    s.add(hw); s.flush()
    log_action(s, action="homework.create", school_id=cls.school_id, user_id=actor, resource_type="homework",
               resource_id=hw.id, details={"classroom_id": str(cls.id), "n_questions": n_questions,
                                           "n_competencies": len(hw.competency_ids),
                                           "targeted": bool(student_ids)})
    return hw


def assigned_ids(s: Session, hw: Homework) -> set:
    members = _class_student_ids(s, hw.classroom_id)
    if hw.student_ids:
        return {uuid.UUID(x) for x in hw.student_ids} & members
    return members


def _sessions(s: Session, hw: Homework) -> dict:
    return {x.student_id: x for x in s.execute(select(AssessmentSession).where(AssessmentSession.homework_id == hw.id)).scalars()}


def _counts(s: Session, session_ids: List[uuid.UUID]) -> dict:
    if not session_ids:
        return {}
    rows = s.execute(select(Response.session_id, func.count(), func.sum(case((Response.is_correct, 1), else_=0)))
                     .where(Response.session_id.in_(session_ids)).group_by(Response.session_id)).all()
    return {sid: (int(n), int(c or 0)) for sid, n, c in rows}


def _labels(s: Session, ids: List[str]) -> List[dict]:
    uids = [uuid.UUID(x) for x in ids]
    by = {c.id: c for c in s.execute(select(Competency).where(Competency.id.in_(uids))).scalars()}
    return [{"id": str(c.id), "code": c.code, "label_en": c.label_en, "label_ar": c.label_ar}
            for c in (by.get(u) for u in uids) if c is not None]


def summary(s: Session, hw: Homework) -> dict:
    assigned = assigned_ids(s, hw)
    sess = {k: v for k, v in _sessions(s, hw).items() if k in assigned}
    counts = _counts(s, [x.id for x in sess.values()])
    done = sum(1 for x in sess.values() if x.status == "completed")
    answered = sum(counts.get(x.id, (0, 0))[0] for x in sess.values())
    correct = sum(counts.get(x.id, (0, 0))[1] for x in sess.values())
    return {
        "id": str(hw.id), "classroom_id": str(hw.classroom_id),
        "competencies": _labels(s, hw.competency_ids), "n_questions": hw.n_questions,
        "due_on": hw.due_on.isoformat(), "note": hw.note, "targeted": bool(hw.student_ids),
        "created_at": hw.created_at.isoformat() if hw.created_at else None,
        "cancelled": hw.cancelled_at is not None,
        "reminded_at": hw.reminded_at.isoformat() if hw.reminded_at else None,
        "n_assigned": len(assigned), "n_done": done, "n_started": len(sess) - done,
        "answered": answered, "correct": correct,
    }


def detail(s: Session, hw: Homework) -> dict:
    out = summary(s, hw)
    sess = _sessions(s, hw)
    counts = _counts(s, [x.id for x in sess.values()])
    rows = []
    for sid in sorted(assigned_ids(s, hw), key=str):
        st = s.get(Student, sid)
        x = sess.get(sid)
        n, c = counts.get(x.id, (0, 0)) if x else (0, 0)
        rows.append({"student_id": str(sid), "display_name": student_display_name(st),
                     "status": "not_started" if x is None else ("done" if x.status == "completed" else "in_progress"),
                     "answered": n, "correct": c})
    rows.sort(key=lambda r: ({"in_progress": 1, "not_started": 2, "done": 0}[r["status"]], r["display_name"] or ""))
    out["students"] = rows
    return out


def for_student(s: Session, st: Student) -> List[dict]:
    """Devoirs ouverts de l'élève (non annulés), les plus proches de l'échéance d'abord."""
    class_ids = {c for c in s.execute(select(Classroom.id).where(Classroom.deleted_at.is_(None))).scalars()}
    out = []
    for hw in s.execute(select(Homework).where(Homework.school_id == st.school_id, Homework.cancelled_at.is_(None))
                        .order_by(Homework.due_on)).scalars():
        if hw.classroom_id not in class_ids or st.id not in assigned_ids(s, hw):
            continue
        x = s.execute(select(AssessmentSession).where(AssessmentSession.homework_id == hw.id,
                                                      AssessmentSession.student_id == st.id)).scalar_one_or_none()
        n = s.execute(select(func.count()).select_from(Response).where(Response.session_id == x.id)).scalar() if x else 0
        cls = s.get(Classroom, hw.classroom_id)
        out.append({"id": str(hw.id), "classroom": cls.name if cls else None,
                    "competencies": _labels(s, hw.competency_ids), "n_questions": hw.n_questions,
                    "due_on": hw.due_on.isoformat(), "note": hw.note,
                    "reminded": hw.reminded_at is not None and (x is None or x.status != "completed"),
                    "status": "not_started" if x is None else ("done" if x.status == "completed" else "in_progress"),
                    "answered": int(n or 0), "session_id": str(x.id) if x else None})
    return out


def start(s: Session, hw: Homework, st: Student, locale: str) -> AssessmentSession:
    """Une session par élève et par devoir : reprise si elle existe, sinon création."""
    if hw.cancelled_at is not None:
        raise HomeworkError("devoir annulé")
    if st.id not in assigned_ids(s, hw):
        raise HomeworkError("not_assigned")
    x = s.execute(select(AssessmentSession).where(AssessmentSession.homework_id == hw.id,
                                                  AssessmentSession.student_id == st.id)).scalar_one_or_none()
    if x is not None:
        return x
    x = start_session(s, student_id=st.id, school_id=st.school_id, target_competency_ids=hw.competency_ids, locale=locale,
                      subject=hw.subject or "MATH")
    x.homework_id = hw.id
    s.commit()
    return x


def update(s: Session, hw: Homework, *, due_on: Optional[date] = None, note: Optional[str] = None,
           actor: Optional[uuid.UUID] = None) -> None:
    """H40 : prolonger ou modifier la consigne. Compétences et nombre de questions restent
    fixés (des élèves ont pu commencer) : pour changer le contenu, annuler et réassigner."""
    if hw.cancelled_at is not None:
        raise HomeworkError("devoir annulé")
    if due_on is not None:
        if due_on < date.today():
            raise HomeworkError("échéance dans le passé")
        hw.due_on = due_on
    if note is not None:
        hw.note = note.strip()[:280] or None
    log_action(s, action="homework.update", school_id=hw.school_id, user_id=actor, resource_type="homework",
               resource_id=hw.id, details={"due_on": hw.due_on.isoformat()})


def remind(s: Session, hw: Homework, actor: Optional[uuid.UUID]) -> int:
    """H40 : relance. Les élèves qui n'ont pas fini voient « Reminder from your teacher »
    sur leur accueil. Renvoie le nombre d'élèves concernés."""
    if hw.cancelled_at is not None:
        raise HomeworkError("devoir annulé")
    sess = _sessions(s, hw)
    pending = [sid for sid in assigned_ids(s, hw) if sid not in sess or sess[sid].status != "completed"]
    hw.reminded_at = utcnow()
    log_action(s, action="homework.remind", school_id=hw.school_id, user_id=actor, resource_type="homework",
               resource_id=hw.id, details={"n_students": len(pending)})
    return len(pending)


def cancel(s: Session, hw: Homework, actor: Optional[uuid.UUID]) -> None:
    hw.cancelled_at = utcnow()
    log_action(s, action="homework.cancel", school_id=hw.school_id, user_id=actor, resource_type="homework", resource_id=hw.id)
