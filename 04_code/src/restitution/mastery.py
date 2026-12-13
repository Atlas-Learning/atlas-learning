"""Règle UNIQUE de maîtrise affichée (retours test 2026-12, décision D1).

Avant, trois règles coexistaient (carte de classe, fiche élève, direction), d'où « 0 maîtrisé »
sur la carte et « 20 maîtrisées » sur la fiche du même élève. Désormais, partout :

- **mesuré** : l'élève a répondu à cette compétence (`n_direct > 0`) ET la confiance du moteur
  est suffisante (`confidence >= MIN_CONFIDENCE`) ;
- **maîtrisé** : mesuré ET niveau au-dessus du seuil (`ability >= MASTERY_ELO`) ;
- **probablement maîtrisé (estimé)** : non mesuré, mais niveau strictement au-dessus du seuil
  (propagation par le graphe, ou une seule réponse) — compté à part, hachuré (invariant 3) ;
- **en cours** : mesuré, sous le seuil.

Le moteur (`src/engine/`) n'en dépend pas : c'est une règle de restitution.
"""
from __future__ import annotations

from src.restitution.diagnosis import MASTERY_ELO

MIN_CONFIDENCE = 0.5

# --- Q32 (décision du 2026-12-13) : seuil propre à chaque compétence ----------------------
# Le moteur garde des niveaux bruts (échelle Elo des questions) et part, pour une compétence
# jamais mesurée, de sa difficulté de référence (`competency.difficulty_prior`). Toute la
# restitution lit un niveau RELATIF : `rel = brut − difficulté + REF`. « Maîtrisé » reste donc
# « rel ≥ MASTERY_ELO », c'est-à-dire brut ≥ difficulté + MASTERY_MARGIN — en maternelle comme
# en 12e. Marge nulle : la même exigence qu'avant pour les fractions (compétences calibrées
# autour de 1500), une chance sur deux au moins de réussir une question typique de la
# compétence. Une compétence sans difficulté connue garde l'échelle d'avant (rel = brut).
MASTERY_MARGIN = 0.0
REF = MASTERY_ELO - MASTERY_MARGIN


def prior_of(s, competency_id) -> float:
    """Difficulté de référence d'une compétence (cache par session SQLAlchemy)."""
    cache = s.info.setdefault("_competency_priors", {})
    if competency_id not in cache:
        from src.models.competency import Competency
        c = s.get(Competency, competency_id)
        cache[competency_id] = float(c.difficulty_prior) if c is not None and c.difficulty_prior is not None else REF
    return cache[competency_id]


def rel(s, competency_id, ability_elo: float) -> float:
    """Niveau relatif à la compétence (voir plus haut) : c'est lui que lisent les vues."""
    return ability_elo - prior_of(s, competency_id) + REF


def start_elo(s, competency_id) -> float:
    """Niveau brut de départ d'une compétence jamais mesurée : sa difficulté de référence."""
    return prior_of(s, competency_id)


def is_measured(n_direct: int, confidence: float) -> bool:
    return (n_direct or 0) > 0 and (confidence or 0.0) >= MIN_CONFIDENCE


def is_mastered(ability_elo: float, n_direct: int, confidence: float) -> bool:
    return is_measured(n_direct, confidence) and ability_elo >= MASTERY_ELO


def is_probably_mastered(ability_elo: float, n_direct: int, confidence: float) -> bool:
    """Estimé au-dessus du seuil — jamais compté comme « maîtrisé »."""
    return not is_measured(n_direct, confidence) and ability_elo > MASTERY_ELO


def state(row, s=None) -> str:
    """mastered | progress | estimated | unmeasured, pour une ligne StudentCompetencyAbility.
    Avec la session `s`, le niveau est lu relativement à la compétence (Q32)."""
    if row is None:
        return "unmeasured"
    if not is_measured(row.n_direct, row.confidence):
        return "estimated"
    elo = rel(s, row.competency_id, row.ability_elo) if s is not None else row.ability_elo
    return "mastered" if elo >= MASTERY_ELO else "progress"
