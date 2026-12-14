"""Contrôles automatiques d'un item écrit par une école (refonte E1, écran E7) — logique pure.

Déterministe (invariant 2 : aucun LLM). Trois familles :

1. **Réponse calculée** quand l'énoncé le permet : PPCM / PGCD (y compris l'énoncé « tous les
   4 et tous les 6 … ensemble »), opérations sur fractions et entiers (`a/b + c/d`, `−`, `×`,
   `÷`), simplification, conversions nombre mixte ↔ fraction impropre. Sinon : « non calculable,
   vérifié par un relecteur » (information, pas une erreur).
2. **QCM** : la bonne réponse figure parmi les options, les options sont distinctes, et AUCUNE
   autre option n'a la même valeur (ex. `2/4` et `1/2` : deux bonnes réponses).
3. **Format** : une réponse « nombre » doit être un nombre lisible ; l'arabe est optionnel
   (information : affiché en anglais tant qu'un linguiste ne l'a pas validé).

Statuts : `ok`, `fail` (bloquant : l'item n'est pas enregistré), `info` (à savoir).
"""
from __future__ import annotations

import math
import re
from fractions import Fraction
from typing import Dict, List, Optional

_NUM = r"(\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"
# « : » n'est PAS une division ici : il note surtout l'heure (« 10:30 »).
_OPS = {"+": "+", "-": "-", "−": "-", "–": "-", "×": "*", "x": "*", "*": "*", "÷": "/"}


def parse_number(text: Optional[str]) -> Optional[Fraction]:
    """'3', '0.5', '3/4', '1 1/2' → Fraction ; sinon None."""
    if text is None:
        return None
    t = str(text).strip().replace("−", "-")
    m = re.fullmatch(r"(-?)(\d+)\s+(\d+)/(\d+)", t)
    try:
        if m:
            whole, num, den = int(m.group(2)), int(m.group(3)), int(m.group(4))
            val = Fraction(whole) + Fraction(num, den)
            return -val if m.group(1) else val
        if re.fullmatch(r"-?\d+/\d+", t):
            n, d = t.split("/")
            return Fraction(int(n), int(d))
        if re.fullmatch(r"-?\d+(?:\.\d+)?", t):
            return Fraction(t)
    except (ValueError, ZeroDivisionError):
        return None
    return None


def format_fraction(v: Fraction) -> str:
    return str(v.numerator) if v.denominator == 1 else f"{v.numerator}/{v.denominator}"


def compute_answer(stem: str) -> Optional[Dict[str, object]]:
    """Réponse attendue si l'énoncé est d'une forme reconnue : {value, kind, explain}."""
    s = (stem or "").strip()
    low = s.lower()
    ints = [int(x) for x in re.findall(r"(?<![\d/])(\d+)(?![\d/])", s)]

    if re.search(r"least common multiple|lowest common multiple|\blcm\b|common denominator", low) and len(ints) >= 2:
        a, b = ints[0], ints[1]
        return {"value": Fraction(a * b // math.gcd(a, b)), "kind": "lcm", "explain": f"LCM of {a} and {b}"}
    if re.search(r"greatest common (divisor|factor)|highest common factor|\bgcd\b|\bhcf\b", low) and len(ints) >= 2:
        a, b = ints[0], ints[1]
        return {"value": Fraction(math.gcd(a, b)), "kind": "gcd", "explain": f"GCD of {a} and {b}"}
    # « tous les 4 … tous les 6 … ensemble / en même temps » → PPCM
    if low.count("every") >= 2 and re.search(r"together|same time|at the same", low) and len(ints) >= 2:
        nums = [int(x) for x in re.findall(r"every\s+(\d+)", low)]
        if len(nums) >= 2:
            a, b = nums[0], nums[1]
            return {"value": Fraction(a * b // math.gcd(a, b)), "kind": "lcm", "explain": f"LCM of {a} and {b}"}

    m = re.search(r"convert\s+(\d+)\s+(\d+)/(\d+)\s+(?:to|into)\s+an?\s+improper", low)
    if m:
        v = Fraction(int(m.group(1))) + Fraction(int(m.group(2)), int(m.group(3)))
        return {"value": v, "kind": "improper", "explain": f"{m.group(1)} {m.group(2)}/{m.group(3)} as an improper fraction"}
    m = re.search(r"convert\s+(\d+)/(\d+)\s+(?:to|into)\s+a\s+mixed", low)
    if m:
        v = Fraction(int(m.group(1)), int(m.group(2)))
        return {"value": v, "kind": "mixed", "explain": f"{m.group(1)}/{m.group(2)} as a mixed number"}

    m = re.search(_NUM + r"\s*([+\-−–×x*÷])\s*" + _NUM, s)
    if m:
        a, op, b = parse_number(m.group(1)), _OPS.get(m.group(2)), parse_number(m.group(3))
        if a is not None and b is not None and op:
            if op == "/" and b == 0:
                return None
            v = {"+": a + b, "-": a - b, "*": a * b, "/": a / b if b else None}[op]
            if v is not None:
                return {"value": v, "kind": "arith",
                        "explain": f"{m.group(1)} {m.group(2)} {m.group(3)}",
                        "simplest": bool(re.search(r"simplest|lowest terms|simplif", low))}
    m = re.search(r"(simplify|lowest terms|simplest form)\D*?(\d+)/(\d+)", low) or \
        re.search(r"(\d+)/(\d+)\s+in\s+(?:its\s+)?(lowest terms|simplest form)", low)
    if m:
        nums = [g for g in m.groups() if g and g.isdigit()]
        v = Fraction(int(nums[0]), int(nums[1]))
        return {"value": v, "kind": "simplify", "explain": f"{nums[0]}/{nums[1]} in simplest form", "simplest": True}
    return None


# Matières dont Atlas sait recalculer la réponse depuis l'énoncé (PPCM, fractions…).
COMPUTED_SUBJECTS = frozenset({"MATH"})


def run_checks(*, stem_en: str, answer: str, answer_format: str, options: Optional[List[str]] = None,
               stem_ar: Optional[str] = None, subject: str = "MATH") -> List[Dict[str, object]]:
    """Contrôles d'un brouillon. Hors maths (F6), Atlas ne recalcule pas la réponse : le
    contrôle `answer_reviewer` (information) rappelle qu'un relecteur la vérifiera."""
    checks: List[Dict[str, object]] = []
    answer = (answer or "").strip()
    fmt = (answer_format or "").upper()
    if not (stem_en or "").strip() or not answer:
        missing = ("answer is required" if (stem_en or "").strip()
                   else "question is required" if answer else "question and answer are required")
        checks.append({"key": "required", "status": "fail", "detail": missing})
        return checks

    val = parse_number(answer)
    if fmt == "NUMERIC" and val is None:
        checks.append({"key": "numeric_format", "status": "fail", "detail": answer})

    comp = compute_answer(stem_en) if subject in COMPUTED_SUBJECTS else None
    if subject not in COMPUTED_SUBJECTS:
        checks.append({"key": "answer_reviewer", "status": "info", "detail": None})
    elif comp is None:
        checks.append({"key": "answer_computed", "status": "info", "detail": None})
    elif val is None and fmt != "SHORT":
        checks.append({"key": "answer_computed", "status": "fail",
                       "detail": f"{comp['explain']}: {format_fraction(comp['value'])}"})
    elif val is not None and val != comp["value"]:
        checks.append({"key": "answer_computed", "status": "fail",
                       "detail": f"{comp['explain']}: {format_fraction(comp['value'])}"})
    elif val is not None:
        status = "ok"
        if comp.get("simplest") and not _reduced(answer):
            status = "fail"
        checks.append({"key": "answer_computed", "status": status,
                       "detail": f"{comp['explain']}: {format_fraction(comp['value'])}"})
    else:
        checks.append({"key": "answer_computed", "status": "info", "detail": None})

    if fmt == "MCQ":
        opts = [str(o).strip() for o in (options or []) if str(o).strip()]
        if len(opts) < 2:
            checks.append({"key": "mcq_options", "status": "fail", "detail": "at least two options"})
        elif answer not in opts:
            checks.append({"key": "mcq_answer_in_options", "status": "fail", "detail": answer})
        else:
            dup = len(set(opts)) != len(opts)
            same_value = [o for o in opts if o != answer and val is not None and parse_number(o) == val]
            if dup or same_value:
                checks.append({"key": "mcq_single_correct", "status": "fail",
                               "detail": ", ".join(same_value) if same_value else "duplicate options"})
            else:
                checks.append({"key": "mcq_single_correct", "status": "ok", "detail": None})

    checks.append({"key": "arabic", "status": "info", "detail": "provided" if (stem_ar or "").strip() else "missing"})
    return checks


def _reduced(text: str) -> bool:
    """Une fraction (ou la partie fractionnaire d'un nombre mixte) est irréductible."""
    m = re.fullmatch(r"\s*(?:\d+\s+)?(\d+)/(\d+)\s*", text)
    return True if not m else math.gcd(int(m.group(1)), int(m.group(2))) == 1


def blocking(checks: List[Dict[str, object]]) -> List[Dict[str, object]]:
    return [c for c in checks if c["status"] == "fail"]


def is_correct(answer_format: str, expected: str, given: Optional[str]) -> bool:
    """Correction d'une réponse d'élève à un item d'école (question de sortie)."""
    if given is None:
        return False
    g, e = str(given).strip(), str(expected).strip()
    if answer_format.upper() == "MCQ":
        return g == e
    gv, ev = parse_number(g), parse_number(e)
    if gv is not None and ev is not None:
        return gv == ev
    return re.sub(r"\s+", " ", g).lower() == re.sub(r"\s+", " ", e).lower()
