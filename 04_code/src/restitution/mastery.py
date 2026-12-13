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


def is_measured(n_direct: int, confidence: float) -> bool:
    return (n_direct or 0) > 0 and (confidence or 0.0) >= MIN_CONFIDENCE


def is_mastered(ability_elo: float, n_direct: int, confidence: float) -> bool:
    return is_measured(n_direct, confidence) and ability_elo >= MASTERY_ELO


def is_probably_mastered(ability_elo: float, n_direct: int, confidence: float) -> bool:
    """Estimé au-dessus du seuil — jamais compté comme « maîtrisé »."""
    return not is_measured(n_direct, confidence) and ability_elo > MASTERY_ELO


def state(row) -> str:
    """mastered | progress | estimated | unmeasured, pour une ligne StudentCompetencyAbility."""
    if row is None:
        return "unmeasured"
    if not is_measured(row.n_direct, row.confidence):
        return "estimated"
    return "mastered" if row.ability_elo >= MASTERY_ELO else "progress"
