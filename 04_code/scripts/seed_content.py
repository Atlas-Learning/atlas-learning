"""Contenus de base d'une instance neuve (production comprise), sans aucune donnée de démo.

Enchaîne, dans l'ordre et de façon idempotente (relancer ne duplique rien) :
  1. seed_referentiel.py : graphe de compétences des fractions et ses prérequis ;
  2. seed_crosswalk.py   : correspondances avec les programmes (couche d'affichage) ;
  3. seed_lessons.py     : mini-leçons rédigées (data/lessons/).

Les banques de matières se chargent ensuite depuis l'interface (/ops/banks : charger, faire relire
par l'IA, approuver, mettre en mesure), par la machine à états (invariant 6).

Usage (production) :
  docker compose … exec backend python scripts/seed_content.py
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
STEPS = ["seed_referentiel.py", "seed_crosswalk.py", "seed_lessons.py"]


def main() -> int:
    for step in STEPS:
        print(f"[seed_content] {step}…", flush=True)
        rc = subprocess.call([sys.executable, str(HERE / step)], cwd=str(HERE.parent))
        if rc != 0:
            print(f"[seed_content] ✗ {step} a échoué (code {rc}) : arrêt.", file=sys.stderr)
            return rc
    print("[seed_content] ✓ référentiel, correspondances et mini-leçons chargés.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
