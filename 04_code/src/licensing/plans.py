"""Droits de l'offre (phase K, K2) : ce qu'un compte peut faire selon l'offre de son organisation.

Une seule source, appliquée côté serveur et exposée par `GET /me`. Deux offres :

- **Atlas One** : l'enseignant individuel. Un groupe d'élèves, 100 élèves au plus, toutes les
  matières, 15 crédits IA par mois ; il achète lui-même ses AI Pass.
- **École** : l'établissement client. Pas de plafond ici (les sièges sont dans `licensing.service`),
  100 crédits IA par enseignant et par mois ; l'admin IT ou la direction achète les AI Pass.

Une organisation est individuelle quand `org_type == "individual"`. Les crédits eux-mêmes
(registre, débit) arrivent en K6 : seuls les chiffres de l'offre sont définis ici.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Optional

INDIVIDUAL = "individual"


@dataclass(frozen=True)
class Plan:
    code: str
    name: str
    max_groups: Optional[int]          # groupes d'élèves (un groupe suit plusieurs matières)
    max_students: Optional[int]
    ai_credits_month: int
    ai_pass_buyer: str                 # qui achète les AI Pass : teacher | school_admin


ATLAS_ONE = Plan("atlas_one", "Atlas One", max_groups=1, max_students=100, ai_credits_month=15, ai_pass_buyer="teacher")
SCHOOL = Plan("school", "School", max_groups=None, max_students=None, ai_credits_month=100,
              ai_pass_buyer="school_admin")


def is_individual(org) -> bool:
    return org is not None and getattr(org, "org_type", None) == INDIVIDUAL


def plan_of(org) -> Plan:
    return ATLAS_ONE if is_individual(org) else SCHOOL


def payload(org) -> dict:
    return asdict(plan_of(org))
