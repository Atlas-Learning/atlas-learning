"""Exercices suspects (phase I, I5) : rassemble les réponses des élèves à un exercice (questions
de sortie et séquences de l'enseignant) et applique `src/items/suspect.py`. Lecture seule de la
maîtrise Atlas, pour classer les élèves ; rien n'est modifié automatiquement."""
from __future__ import annotations

import uuid
from typing import Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.items import suspect
from src.models.item import Item, SchoolItemResponse
from src.models.measurement import StudentCompetencyAbility
from src.models.sequence import SequenceAnswer


def answers_for(s: Session, item_ids: List[uuid.UUID]) -> Dict[str, List[suspect.Answer]]:
    if not item_ids:
        return {}
    rows = list(s.execute(select(SchoolItemResponse.item_id, SchoolItemResponse.student_id, SchoolItemResponse.selected,
                                 SchoolItemResponse.is_correct).where(SchoolItemResponse.item_id.in_(item_ids))))
    rows += list(s.execute(select(SequenceAnswer.item_id, SequenceAnswer.student_id, SequenceAnswer.selected,
                                  SequenceAnswer.is_correct).where(SequenceAnswer.item_id.in_(item_ids))))
    return suspect.by_item(rows)


def has_answers(s: Session, item: Item) -> bool:
    """Un exercice répondu (question de sortie ou séquence) ne change plus de contenu."""
    if item.n_responses:
        return True
    return s.execute(select(SequenceAnswer.id).where(SequenceAnswer.item_id == item.id).limit(1)).first() is not None


def suspicions(s: Session, items: List[Item]) -> Dict[str, dict]:
    """Signal par exercice (clé : id en str), dismissal de l'enseignant pris en compte."""
    by = answers_for(s, [it.id for it in items])
    out: Dict[str, dict] = {}
    for it in items:
        ans = by.get(str(it.id), [])
        if len(ans) < suspect.MIN_ANSWERS:
            continue
        students = [uuid.UUID(a.student_id) for a in ans]
        abilities = {str(sid): elo for sid, elo in s.execute(
            select(StudentCompetencyAbility.student_id, StudentCompetencyAbility.ability_elo).where(
                StudentCompetencyAbility.competency_id == it.competency_id,
                StudentCompetencyAbility.student_id.in_(students)))}
        sig = suspect.assess(ans, abilities=abilities, answer_format=it.answer_format.value,
                             expected=(it.content_en or {}).get("answer", ""))
        if sig is None:
            continue
        ok_at = (it.provenance or {}).get("suspect_ok_at")
        if ok_at and sig["n_answers"] < 2 * int(ok_at):
            continue          # l'enseignant a vérifié ; on reparle seulement si les réponses doublent
        out[str(it.id)] = sig
    return out


def suspicion(s: Session, item: Item) -> Optional[dict]:
    return suspicions(s, [item]).get(str(item.id))


def mark_checked(s: Session, item: Item) -> None:
    """« L'exercice est juste » : l'enseignant a vérifié ; mémorisé avec le nombre de réponses."""
    n = len(answers_for(s, [item.id]).get(str(item.id), []))
    item.provenance = dict(item.provenance or {}, suspect_ok_at=max(n, suspect.MIN_ANSWERS))
