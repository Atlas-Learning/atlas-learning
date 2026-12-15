"""Évaluateur IA des banques de matières (décision du 2026-12-13), HORS runtime élève.

Relit les questions déjà générées par une banque (`subject_bank`) avant la relecture humaine
en lot : bonne réponse unique et exacte, niveau adapté, distracteurs plausibles, arabe fidèle.
Le verdict est rangé dans `provenance.ai_review` ; il ne change JAMAIS le statut d'un item
(invariant 6) : l'approbation en lot ne retient par défaut que les questions jugées « ok ».

Invariant 2 : l'IA ne reçoit que le texte des questions, la compétence et le niveau — aucune
donnée d'élève. Réservé au staff Atlas (relecteur, super admin).
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Dict, List

from sqlalchemy.orm import Session

from src.imports import ai
from src.models.competency import Competency
from src.models.item import Item

BATCH = 20

SYSTEM = (
    "You review multiple-choice questions for primary and middle-school students in the Gulf "
    "(grades 3 to 8). For each question, check: exactly one option is correct and it is the "
    "given answer; the science is accurate; the wording suits the grade; distractors are "
    "plausible but clearly wrong; the Arabic version says the same thing as the English, in "
    "correct Modern Standard Arabic, with the same answer. Be strict but brief. Reply in JSON."
)


def schema() -> dict:
    return {
        "type": "object", "additionalProperties": False, "required": ["reviews"],
        "properties": {"reviews": {"type": "array", "items": {
            "type": "object", "additionalProperties": False,
            "required": ["key", "verdict", "issues", "arabic_ok"],
            "properties": {
                "key": {"type": "string"},
                "verdict": {"type": "string", "enum": ["ok", "fix"]},
                "issues": {"type": "array", "items": {"type": "string"}},
                "arabic_ok": {"type": "boolean"},
            }}}},
    }


def instruction(comp: Competency, items: List[Item]) -> str:
    rows = [{
        "key": it.template_key, "stem_en": it.content_en.get("stem"), "options_en": it.content_en.get("options"),
        "answer_en": it.content_en.get("answer"), "stem_ar": (it.content_ar or {}).get("stem"),
        "options_ar": (it.content_ar or {}).get("options"), "answer_ar": (it.content_ar or {}).get("answer"),
        # phase I : la figure est décrite par son texte alternatif (jamais l'image elle-même)
        "figure_en": ((it.content_en.get("figure") or {}).get("alt")),
    } for it in items]
    return (f"Skill: {comp.label_en} ({comp.code}), grade {comp.grade}.\n"
            f"Questions (JSON):\n{json.dumps(rows, ensure_ascii=False)}\n"
            "Return one review per question, with the same key.")


def review_items(s: Session, items: List[Item], *, client=None, actor=None) -> Dict[str, int]:
    """Évalue les questions (par compétence, par lots de 20) ; écrit `provenance.ai_review`."""
    from src.imports.usage import Usage, metered
    usage = Usage(action="bank_review", user_id=actor)
    client = metered(client, s, usage) if client is not None else ai.get_client(s, usage)   # K0 : chaque lot compté
    model = getattr(client, "model", None)
    by_comp: Dict = {}
    for it in items:
        by_comp.setdefault(it.competency_id, []).append(it)
    counts = {"ok": 0, "fix": 0, "missing": 0}
    for cid, its in by_comp.items():
        comp = s.get(Competency, cid)
        for i in range(0, len(its), BATCH):
            chunk = its[i:i + BATCH]
            raw = client.review(system=SYSTEM, instruction=instruction(comp, chunk), schema=schema())
            reviews = {r["key"]: r for r in ai.parse_output(raw).get("reviews", [])}
            for it in chunk:
                r = reviews.get(it.template_key)
                prov = dict(it.provenance or {})
                if r is None:
                    counts["missing"] += 1
                    continue
                prov["ai_review"] = {"verdict": r["verdict"], "issues": r.get("issues", [])[:5],
                                     "arabic_ok": bool(r.get("arabic_ok")), "model": model,
                                     "at": datetime.now(timezone.utc).isoformat()}
                it.provenance = prov
                counts["ok" if r["verdict"] == "ok" else "fix"] += 1
            s.commit()
    return counts
