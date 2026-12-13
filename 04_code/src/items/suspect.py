"""Exercices suspects, d'après les réponses des élèves (phase I, I5, décision 4 du 2026-12-13).

Les exercices de l'école ne passent par aucun relecteur. Le garde-fou de qualité vient des
données : quand les réponses montrent que la réponse attendue est probablement fausse (ou
l'énoncé ambigu), on le signale à l'enseignant. Rien n'est modifié ni retiré automatiquement :
l'enseignant décide.

Trois signaux, chacun avec un seuil de réponses minimal pour ne pas crier au loup :
- `almost_nobody` : presque personne ne trouve la réponse attendue ;
- `best_miss_more` : les élèves les plus avancés (maîtrise Atlas de la compétence, lue seulement)
  réussissent MOINS que les moins avancés : signe classique d'une clé fausse ;
- `one_option_wins` (QCM) : une autre option est choisie par la majorité, plus que la réponse
  attendue.

Fonctions pures : le service rassemble les réponses (questions de sortie et séquences).
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, List, Optional, Sequence

MIN_ANSWERS = 8          # en dessous, on ne juge pas
LOW_SUCCESS = 0.15       # « presque personne »
INVERSION_MIN = 15       # l'inversion se juge sur plus de réponses (deux tiers de la classe comparés)
GROUP_MIN = 5            # taille minimale des groupes « avancés » / « moins avancés »
INVERSION_GAP = 0.30     # écart de réussite au profit des moins avancés (un élève de plus ne suffit pas)
INVERSION_Z = 1.64       # et statistiquement net (pas un hasard de petits groupes)
OPTION_MAJORITY = 0.5    # une option choisie par plus de la moitié des élèves


@dataclass(frozen=True)
class Answer:
    student_id: str
    selected: str
    is_correct: bool


def _norm(x: str) -> str:
    return " ".join((x or "").strip().lower().split())


def assess(answers: Sequence[Answer], *, abilities: Optional[Dict[str, float]] = None,
           answer_format: str = "MCQ", expected: str = "") -> Optional[dict]:
    """Signal le plus fort pour un exercice, ou None. Toutes les réponses comptent (question de
    sortie et séquence), comme le compteur affiché à l'enseignant : mêmes chiffres partout."""
    rows = list(answers)
    n = len(rows)
    if n < MIN_ANSWERS:
        return None
    rate = sum(1 for a in rows if a.is_correct) / n
    base = {"n_answers": n, "success_rate": round(rate, 2)}

    if answer_format.upper() == "MCQ":
        counts: Dict[str, int] = {}
        for a in rows:
            if not a.is_correct and _norm(a.selected):
                counts[_norm(a.selected)] = counts.get(_norm(a.selected), 0) + 1
        if counts:
            top, k = max(counts.items(), key=lambda kv: kv[1])
            if k / n > OPTION_MAJORITY and k > n * rate:
                original = next(a.selected.strip() for a in rows if _norm(a.selected) == top)
                return dict(base, reason="one_option_wins", option=original, option_share=round(k / n, 2))

    if rate < LOW_SUCCESS:
        return dict(base, reason="almost_nobody")

    if abilities and n >= INVERSION_MIN:
        firsts: Dict[str, Answer] = {}
        for a in rows:                      # pour classer les élèves : une réponse par élève
            firsts.setdefault(a.student_id, a)
        ranked = sorted((a for a in firsts.values() if a.student_id in abilities), key=lambda a: abilities[a.student_id])
        third = len(ranked) // 3
        if third >= GROUP_MIN:
            low, high = ranked[:third], ranked[-third:]
            r_low = sum(a.is_correct for a in low) / len(low)
            r_high = sum(a.is_correct for a in high) / len(high)
            # écart grand ET net : test unilatéral sur deux proportions (z ≥ 1,64, environ 5 %)
            pooled = (r_low + r_high) / 2
            se = (pooled * (1 - pooled) * (2 / third)) ** 0.5
            z = (r_low - r_high) / se if se > 0 else (9.0 if r_low > r_high else 0.0)
            if r_low - r_high >= INVERSION_GAP and z >= INVERSION_Z:
                return dict(base, reason="best_miss_more", rate_high=round(r_high, 2), rate_low=round(r_low, 2))
    return None


def by_item(answers: Iterable[tuple]) -> Dict[str, List[Answer]]:
    """(item_id, student_id, selected, is_correct) → réponses groupées par exercice."""
    out: Dict[str, List[Answer]] = {}
    for item_id, student_id, selected, ok in answers:
        out.setdefault(str(item_id), []).append(Answer(str(student_id), selected or "", bool(ok)))
    return out
