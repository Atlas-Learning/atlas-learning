"""Bilan agrégé pour l'assistant de l'enseignant (phase J, J4).

« Comment ma classe a-t-elle réussi les exercices de mardi ? » L'assistant reçoit des **totaux**,
par exercice et pour l'ensemble : combien d'élèves ont répondu, quelle part de bonnes réponses, sur
quelle période, et si un exercice paraît fautif (`src/items/suspect.py`).

Règles (décision du 2026-12-14, invariants 2, 3 et 5) :

- **aucun groupe de moins de 5** : en dessous de 5 répondants, aucun chiffre ne sort, pas même le
  nombre exact. Seuls sortent le nombre de répondants et le nombre de réponses par exercice : ni
  l'effectif de la classe, ni le nombre d'élèves ayant terminé, dont la différence avec les
  répondants désignerait un petit groupe ;
- **aucun élève** : ni nom, ni identifiant, ni réponse donnée. `sequence_service.detail`, qui
  renvoie des prénoms, n'est jamais appelé ici ;
- **hors mesure** : ce sont les exercices d'une séquence de l'enseignant, pas la maîtrise ;
- l'école peut couper le bilan (`school.connector_results`) ; il demande le droit `results`.

Seules les distributions faites par un assistant sont lisibles (`connector_assignment`).
Aucun appel à un modèle : Atlas calcule, l'assistant de l'enseignant commente.
"""
from __future__ import annotations

import uuid
from typing import Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import connector_assign as assign
from src.api import connector_service as svc
from src.api import sequence_service
from src.models.base import ensure_utc as as_utc
from src.models.connector import ConnectorAssignment
from src.models.item import Item
from src.models.measurement import School
from src.models.org import Classroom
from src.models.sequence import SequenceAnswer, TeacherSequence
from src.rbac.connector import Connected

MIN_GROUP = 5
SCOPE = "results"
ToolError = svc.ToolError


def list_assignments(s: Session, c: Connected) -> dict:
    """Ce que l'assistant a distribué pour cet enseignant, du plus récent au plus ancien : de quoi
    retrouver une distribution dans une nouvelle conversation. Aucun résultat ici."""
    rows = s.execute(select(ConnectorAssignment).where(ConnectorAssignment.user_id == c.user.id,
                                                       ConnectorAssignment.school_id.in_(c.school_ids))
                     .order_by(ConnectorAssignment.created_at.desc()).limit(30)).scalars()
    out = []
    for a in rows:
        cls = s.get(Classroom, a.classroom_id)
        out.append({"assignment_id": str(a.id), "title": a.title, "class_id": str(a.classroom_id),
                    "class_name": cls.name if cls else None, "status": assign._status(s, a),
                    "due_on": a.due_on.isoformat() if a.due_on else None, "exercises": a.n_items,
                    "requested_on": as_utc(a.created_at).date().isoformat()})
    return {"assignments": out}


def sequence_totals(s: Session, seq: TeacherSequence) -> dict:
    """Totaux d'une séquence, seuil d'effectif appliqué. Cœur commun à l'outil de l'assistant (J4) et
    au bilan que l'enseignant copie lui-même (J5)."""
    who = sequence_service.assigned_ids(s, seq)
    answers = [x for x in s.execute(select(SequenceAnswer).where(SequenceAnswer.sequence_id == seq.id)).scalars()
               if x.student_id in who]
    respondents = len({x.student_id for x in answers})
    period = {"assigned_on": as_utc(seq.created_at).date().isoformat() if seq.created_at else None,
              "due_on": seq.due_on.isoformat() if seq.due_on else None}
    if respondents < MIN_GROUP:
        # En dessous du seuil, rien de chiffré : ni le nombre exact, ni une part, ni un exercice.
        return dict(available=False, reason="fewer_than_5", period=period,
                    message=f"Fewer than {MIN_GROUP} students have answered so far. No figure is given for a group that small.")
    period["last_answer_on"] = max(as_utc(x.answered_at) for x in answers).date().isoformat()
    items: Dict[str, Optional[Item]] = {i: s.get(Item, uuid.UUID(i)) for i in seq.item_ids}
    from src.api.suspect_service import suspicions
    flags = suspicions(s, [it for it in items.values() if it is not None])
    exercises: List[dict] = []
    for pos, i in enumerate(seq.item_ids):
        got = [x.is_correct for x in answers if str(x.item_id) == i]
        it = items[i]
        enough = len(got) >= MIN_GROUP
        flag = flags.get(i) if enough else None
        exercises.append({
            "position": pos + 1, "question": (it.content_en or {}).get("stem", "") if it else "",
            "answers": len(got) if enough else None,
            "percent_correct": round(100 * sum(got) / len(got)) if enough else None,
            # « presque personne ne réussit », « une mauvaise option domine », « les plus avancés échouent » :
            # l'exercice lui-même est peut-être faux. Le motif seul, sans la réponse choisie.
            "may_be_faulty": flag.get("reason") if flag else None,
        })
    return dict(available=True, period=period, students_who_answered=respondents,
                percent_correct=round(100 * sum(1 for x in answers if x.is_correct) / len(answers)),
                exercises=exercises,
                message=("Totals only. An exercise with fewer than 5 answers has no figure. may_be_faulty means the exercise "
                         "itself may be wrong (almost_nobody, one_option_wins, best_miss_more): suggest the teacher check it. "
                         "These exercises do not count in students' mastery."))


def summary_text(s: Session, seq: TeacherSequence) -> str:
    """Le même bilan, en texte à coller dans un assistant (J5). Mêmes règles : totaux, seuil de 5."""
    cls = s.get(Classroom, seq.classroom_id)
    t = sequence_totals(s, seq)
    head = [f"Class results for \"{seq.title}\" (class {cls.name if cls else '?'}).",
            f"Assigned on {t['period']['assigned_on']}" + (f", due on {t['period']['due_on']}" if t["period"].get("due_on") else "") + "."]
    if not t["available"]:
        return "\n".join(head + [t["message"]])
    lines = head + [f"{t['students_who_answered']} students answered. {t['percent_correct']}% of all answers are correct.", "",
                    "Per exercise:"]
    for e in t["exercises"]:
        figure = (f"{e['percent_correct']}% correct ({e['answers']} answers)" if e["answers"] is not None
                  else "fewer than 5 answers, no figure")
        flag = f" — this exercise may itself be faulty ({e['may_be_faulty']})" if e["may_be_faulty"] else ""
        lines.append(f"{e['position']}. {e['question']} — {figure}{flag}")
    lines += ["", "Totals only: no student is named and no group of fewer than 5 is counted. These exercises do not count in "
                  "students' mastery. Suggest what I should re-teach, and say so plainly if the data is too thin."]
    return "\n".join(lines)


def results_summary(s: Session, c: Connected, assignment_id) -> dict:
    a = assign._mine(s, c.user.id, assignment_id, c.school_ids)
    if a is None:
        raise ToolError("Unknown assignment_id. Use list_assignments to find it.")
    school = s.get(School, a.school_id)
    if school is None or not school.connector_results:
        raise ToolError("This school has turned class summaries off for assistants. The teacher can read the results in Atlas.")
    seq = s.get(TeacherSequence, a.sequence_id) if a.sequence_id else None
    cls = s.get(Classroom, a.classroom_id)
    base = {"assignment_id": str(a.id), "title": a.title, "class_name": cls.name if cls else None,
            "status": assign._status(s, a), "counts_in_mastery": False, "minimum_group": MIN_GROUP}
    if seq is None:
        return dict(base, available=False, reason="not_assigned",
                    message="These exercises were not assigned, so there is nothing to summarise.")
    return dict(base, **sequence_totals(s, seq))
