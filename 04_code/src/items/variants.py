"""Variantes d'un exercice de maths de l'enseignant (phase I, I7, décisions du 2026-12-13).

L'enseignant a écrit UN exercice ; Atlas en fabrique d'autres versions en changeant les nombres,
puis recalcule la bonne réponse avec le même solveur que les contrôles du formulaire
(`school_checks.compute_answer`). Seuls les exercices dont Atlas calcule la réponse (PPCM, PGCD,
opérations, fractions, simplification, conversions) ont des variantes : la réponse de chaque
variante est juste par construction. Déterministe (graine fixe), aucun appel d'IA (invariant 2).

Les relations de l'énoncé sont gardées : un même nombre reçoit partout la même nouvelle valeur
(anglais et arabe), une fraction propre reste propre, les heures (« 8:00 ») ne bougent pas.
"""
from __future__ import annotations

import random
import re
from fractions import Fraction
from typing import Dict, List, Optional, Sequence

from src.items import school_checks

MAX_VARIANTS = 12
_INT = re.compile(r"(?<![\d:.])(\d+)(?![\d:]|\.\d)")
_FRAC = re.compile(r"(?<![\d/])(\d+)/(\d+)(?![\d/])")


def _style(answer: str) -> str:
    a = (answer or "").strip()
    if re.fullmatch(r"\d+\s+\d+/\d+", a):
        return "mixed"
    if "/" in a:
        return "fraction"
    return "integer"


def format_answer(v: Fraction, style: str) -> str:
    if style == "mixed" and v.denominator != 1 and v > 1:
        w = v.numerator // v.denominator
        r = v - w
        return f"{w} {r.numerator}/{r.denominator}"
    return school_checks.format_fraction(v)


def _new_value(n: int, rng: random.Random) -> int:
    if n <= 1:
        return n                          # 0 et 1 (fractions unitaires, « 1 heure ») restent
    spread = max(2, n // 2)
    lo, hi = max(2, n - spread), n + spread
    choices = [x for x in range(lo, hi + 1) if x != n]
    return rng.choice(choices) if choices else n


def _relations_kept(mapping: Dict[int, int]) -> bool:
    """Même « forme » de problème : nombres distincts, même ordre, divisibilité et facteur commun
    gardés (« 1/3 + 1/6 » ne devient pas « 1/5 + 1/9 », « 6 et 8 » ne devient pas « 5 et 5 »)."""
    import math
    keys = [k for k in mapping if k > 1]
    vals = [mapping[k] for k in keys]
    if len(set(vals)) != len(vals):
        return False
    for i, a in enumerate(keys):
        for b in keys[i + 1:]:
            na, nb = mapping[a], mapping[b]
            if (a < b) != (na < nb):
                return False
            if (b % a == 0) != (nb % na == 0) or (a % b == 0) != (na % nb == 0):
                return False
            if (math.gcd(a, b) > 1) != (math.gcd(na, nb) > 1):
                return False
    return True


def _substitute(text: str, mapping: Dict[int, int]) -> str:
    return _INT.sub(lambda m: str(mapping.get(int(m.group(1)), int(m.group(1)))), text or "")


def _fractions_ok(stem: str, original: str) -> bool:
    """Une fraction propre reste propre, un dénominateur reste ≥ 2 et raisonnable."""
    orig = [(int(a), int(b)) for a, b in _FRAC.findall(original)]
    new = [(int(a), int(b)) for a, b in _FRAC.findall(stem)]
    if len(orig) != len(new):
        return False
    for (oa, ob), (na, nb) in zip(orig, new):
        if nb < 2 or nb > 24 or na == 0:
            return False
        if (oa < ob) != (na < nb):
            return False
    return True


def distractors(v: Fraction, style: str, k: int, rng: random.Random) -> List[str]:
    """Mauvaises réponses plausibles, toutes de valeur différente de la bonne et entre elles."""
    cands: List[Fraction] = []
    if v.denominator == 1:
        n = v.numerator
        cands = [Fraction(x) for x in (n + 1, n - 1, n * 2, n + 10, n - 2, n + 2) if x > 0]
    else:
        p, q = v.numerator, v.denominator
        cands = [Fraction(p + 1, q), Fraction(p, q + 1), Fraction(q, p), Fraction(p + q, q),
                 Fraction(max(1, p - 1), q), Fraction(p, 2 * q)]
    seen = {v}
    out: List[str] = []
    for c in cands:
        if c <= 0 or c in seen:
            continue
        seen.add(c)
        out.append(format_answer(c, style))
        if len(out) == k:
            break
    return out


def make(*, stem_en: str, answer: str, answer_format: str, options: Optional[Sequence[str]] = None,
         stem_ar: Optional[str] = None, n: int = 5, seed: str = "") -> List[dict]:
    """Jusqu'à `n` variantes {stem_en, stem_ar, answer, options}, ou [] si Atlas ne calcule pas
    la réponse de l'exercice d'origine."""
    base = school_checks.compute_answer(stem_en)
    if base is None:
        return []
    n = max(1, min(int(n), MAX_VARIANTS))
    style = _style(answer)
    ints = sorted({int(x) for x in _INT.findall(stem_en)})
    if not ints:
        return []
    rng = random.Random(f"variants:{seed}:{stem_en}")
    seen_stems = {stem_en.strip()}
    out: List[dict] = []
    for _ in range(n * 40):
        if len(out) >= n:
            break
        mapping = {x: _new_value(x, rng) for x in ints}
        if all(mapping[x] == x for x in ints) or not _relations_kept(mapping):
            continue
        new_en = _substitute(stem_en, mapping)
        if new_en.strip() in seen_stems or not _fractions_ok(new_en, stem_en):
            continue
        comp = school_checks.compute_answer(new_en)
        if comp is None or comp.get("kind") != base.get("kind"):
            continue
        v = comp["value"]
        if v <= 0 or (style == "integer" and v.denominator != 1) or v.numerator > 10000:
            continue
        ans = format_answer(v, style)
        row = {"stem_en": new_en, "stem_ar": _substitute(stem_ar, mapping) if stem_ar else "", "answer": ans,
               "answer_format": answer_format, "options": [], "options_ar": []}
        if answer_format.upper() == "MCQ":
            k = max(2, len(options or []) - 1) if options else 3
            wrong = distractors(v, style, k, rng)
            if len(wrong) < 2:
                continue
            opts = [ans] + wrong
            rng.shuffle(opts)
            row["options"], row["options_ar"] = opts, list(opts)
        checks = school_checks.run_checks(stem_en=new_en, answer=ans, answer_format=answer_format,
                                          options=row["options"] or None, subject="MATH")
        if school_checks.blocking(checks):
            continue
        seen_stems.add(new_en.strip())
        out.append(row)
    return out
