"""F5 · Lecture et validation d'un programme importé — logique pure, sans base ni réseau.

Forme normalisée d'un brouillon (`payload`), identique pour un fichier et pour l'IA :

    {"competencies":  [{"code", "label_en", "label_ar", "grade", "description", "difficulty_prior"}],
     "prerequisites": [{"source", "target", "type": "HARD"|"SOFT", "strength"}],
     "items":         [{"competency", "answer_format": "MCQ"|"NUMERIC"|"SHORT",
                        "stem_en", "stem_ar", "options", "options_ar", "answer"}]}

Fichiers acceptés :
- JSON avec ces trois listes (le format du référentiel Atlas, `nodes`/`edges`, est aussi lu) ;
- CSV de compétences : `code,label_en,label_ar,grade[,description][,prerequisites]`, les
  prérequis séparés par `;` (prérequis durs).

`validate` renvoie des problèmes `{level, where, code, params, message}` : une `error` bloque la
publication, un `warning` non (ex. arabe manquant d'une question, que le linguiste écrira).
`code` + `params` servent à l'affichage EN/AR (`imp.issue.<code>`) ; `message` (français) aux journaux.
"""
from __future__ import annotations

import csv
import io
import json
import re
from typing import Dict, Iterable, List, Optional, Set, Tuple

CODE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.\-]{1,79}$")
FORMATS = ("MCQ", "NUMERIC", "SHORT")
EDGE_TYPES = ("HARD", "SOFT")
MAX_COMPETENCIES = 500
MAX_ITEMS = 3000


class ImportFormatError(ValueError):
    """Fichier illisible ou d'une forme inconnue (avant toute validation métier)."""


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _int(v) -> Optional[int]:
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return None


def _float(v) -> Optional[float]:
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def _list(v) -> List[str]:
    if v is None or v == "":
        return []
    if isinstance(v, (list, tuple)):
        return [_s(x) for x in v if _s(x) != ""]
    return [p.strip() for p in str(v).split(";") if p.strip()]


def normalize(raw: dict) -> dict:
    """Ramène un dict (fichier JSON ou sortie de l'IA) à la forme normalisée, sans valider."""
    if not isinstance(raw, dict):
        raise ImportFormatError("le JSON doit être un objet")
    comps_in = raw.get("competencies", raw.get("nodes"))
    if not isinstance(comps_in, list):
        raise ImportFormatError("liste « competencies » (ou « nodes ») attendue")
    comps = []
    for c in comps_in:
        c = c if isinstance(c, dict) else {}
        comps.append({
            "code": _s(c.get("code")),
            "label_en": _s(c.get("label_en")),
            "label_ar": _s(c.get("label_ar")),
            "grade": _int(c.get("grade")),
            "description": _s(c.get("description")) or None,
            "difficulty_prior": _float(c.get("difficulty_prior")),
        })
    edges = []
    for e in raw.get("prerequisites", raw.get("edges")) or []:
        if isinstance(e, (list, tuple)):          # référentiel Atlas : [source, target, type, force]
            e = dict(zip(("source", "target", "type", "strength"), e))
        e = e if isinstance(e, dict) else {}
        edges.append({
            "source": _s(e.get("source")),
            "target": _s(e.get("target")),
            "type": (_s(e.get("type")) or "HARD").upper(),
            "strength": _float(e.get("strength")) if e.get("strength") not in (None, "") else None,
        })
    # Prérequis portés par la compétence elle-même (CSV, ou JSON « prerequisites » par nœud)
    for c, c_in in zip(comps, comps_in):
        if isinstance(c_in, dict):
            for src in _list(c_in.get("prerequisites")):
                edges.append({"source": src, "target": c["code"], "type": "HARD", "strength": None})
    items = []
    for it in raw.get("items") or []:
        it = it if isinstance(it, dict) else {}
        items.append({
            "competency": _s(it.get("competency")),
            "answer_format": (_s(it.get("answer_format")) or ("MCQ" if it.get("options") else "SHORT")).upper(),
            "stem_en": _s(it.get("stem_en") or it.get("stem")),
            "stem_ar": _s(it.get("stem_ar")) or None,
            "options": _list(it.get("options")),
            "options_ar": _list(it.get("options_ar")),
            "answer": _s(it.get("answer")),
        })
    return {"competencies": comps, "prerequisites": edges, "items": items}


def parse_file(filename: str, data: bytes) -> dict:
    """Fichier structuré → brouillon normalisé. JSON ou CSV (compétences seules)."""
    name = (filename or "").lower()
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ImportFormatError("le fichier doit être en UTF-8")
    if name.endswith(".json"):
        try:
            return normalize(json.loads(text))
        except json.JSONDecodeError as e:
            raise ImportFormatError(f"JSON invalide (ligne {e.lineno})")
    if name.endswith(".csv"):
        rows = list(csv.DictReader(io.StringIO(text)))
        if not rows:
            raise ImportFormatError("CSV vide")
        cols = {k.strip().lower() for k in rows[0].keys() if k}
        missing = {"code", "label_en", "grade"} - cols
        if missing:
            raise ImportFormatError("colonnes manquantes : " + ", ".join(sorted(missing)))
        clean = [{(k or "").strip().lower(): v for k, v in r.items()} for r in rows]
        return normalize({"competencies": clean})
    raise ImportFormatError("format non pris en charge : .json ou .csv")


def _cycle(nodes: Iterable[str], edges: List[Tuple[str, str]]) -> Optional[List[str]]:
    """Un cycle du graphe (liste de codes) s'il en existe un, sinon None."""
    out: Dict[str, List[str]] = {}
    for a, b in edges:
        out.setdefault(a, []).append(b)
    state: Dict[str, int] = {}
    stack: List[str] = []

    def visit(n: str) -> Optional[List[str]]:
        state[n] = 1
        stack.append(n)
        for m in out.get(n, []):
            if state.get(m) == 1:
                return stack[stack.index(m):] + [m]
            if state.get(m) is None:
                found = visit(m)
                if found:
                    return found
        stack.pop()
        state[n] = 2
        return None

    for n in list(nodes):
        if state.get(n) is None:
            found = visit(n)
            if found:
                return found
    return None


def validate(payload: dict, *, existing_codes: Set[str], subject_codes: Set[str],
             existing_edges: Iterable[Tuple[str, str]] = ()) -> List[dict]:
    """Problèmes du brouillon. `existing_codes` : tous les codes déjà en base (unicité globale) ;
    `subject_codes` : ceux de la matière importée (prérequis et questions peuvent s'y référer)."""
    issues: List[dict] = []

    def err(where: str, kind: str, msg: str, level: str = "error", **params) -> None:
        issues.append({"level": level, "where": where, "code": kind, "params": params, "message": msg})

    comps = payload.get("competencies") or []
    edges = payload.get("prerequisites") or []
    items = payload.get("items") or []
    if not comps and not items:
        err("file", "empty", "aucune compétence ni question")
    if len(comps) > MAX_COMPETENCIES:
        err("file", "too_many_skills", f"trop de compétences ({len(comps)} > {MAX_COMPETENCIES})", n=len(comps), max=MAX_COMPETENCIES)
    if len(items) > MAX_ITEMS:
        err("file", "too_many_items", f"trop de questions ({len(items)} > {MAX_ITEMS})", n=len(items), max=MAX_ITEMS)

    seen: Set[str] = set()
    for i, c in enumerate(comps):
        w = f"competencies[{i}]"
        code = c.get("code") or ""
        if not CODE_RE.match(code):
            err(w, "bad_code", f"code invalide « {code} »", code=code)
        elif code in seen:
            err(w, "dup_code", f"code en double « {code} »", code=code)
        elif code in existing_codes:
            err(w, "code_taken", f"le code « {code} » existe déjà dans Atlas", code=code)
        seen.add(code)
        if not c.get("label_en"):
            err(w, "no_label_en", "libellé anglais manquant")
        if not c.get("label_ar"):
            err(w, "no_label_ar", "libellé arabe manquant")
        g = c.get("grade")
        if g is None or not (0 <= g <= 12):
            err(w, "bad_grade", "niveau manquant ou hors de 0 à 12")
        p = c.get("difficulty_prior")
        if p is not None and not (400 <= p <= 3000):
            err(w, "bad_prior", "difficulté de départ hors de 400 à 3000")

    known = seen | set(subject_codes)
    pairs: List[Tuple[str, str]] = []
    seen_pairs: Set[Tuple[str, str]] = set()
    for i, e in enumerate(edges):
        w = f"prerequisites[{i}]"
        a, b = e.get("source") or "", e.get("target") or ""
        if a not in known:
            err(w, "unknown_source", f"prérequis inconnu « {a} »", code=a)
        if b not in known:
            err(w, "unknown_target", f"compétence inconnue « {b} »", code=b)
        if a == b:
            err(w, "self_prereq", "une compétence ne peut pas être son propre prérequis")
        if e.get("type") not in EDGE_TYPES:
            err(w, "bad_edge_type", "type attendu : HARD ou SOFT")
        st = e.get("strength")
        if st is not None and not (0 < st <= 1):
            err(w, "bad_strength", "force attendue entre 0 et 1")
        if (a, b) in seen_pairs:
            err(w, "dup_edge", f"prérequis en double « {a} → {b} »", "warning", source=a, target=b)
        seen_pairs.add((a, b))
        if a in known and b in known and a != b:
            pairs.append((a, b))
    cyc = _cycle(known, pairs + [p for p in existing_edges if p[0] in known and p[1] in known])
    if cyc:
        err("prerequisites", "cycle", "boucle de prérequis : " + " → ".join(cyc), path=" → ".join(cyc))

    for i, it in enumerate(items):
        w = f"items[{i}]"
        if it.get("competency") not in known:
            err(w, "unknown_skill", f"compétence inconnue « {it.get('competency')} »", code=it.get("competency") or "")
        fmt = it.get("answer_format")
        if fmt not in FORMATS:
            err(w, "bad_format", "format attendu : MCQ, NUMERIC ou SHORT")
        if not it.get("stem_en"):
            err(w, "no_stem_en", "énoncé anglais manquant")
        if not it.get("answer"):
            err(w, "no_answer", "réponse manquante")
        opts = it.get("options") or []
        if fmt == "MCQ":
            if len(opts) < 2:
                err(w, "mcq_options", "QCM avec moins de 2 options")
            elif it.get("answer") not in opts:
                err(w, "mcq_answer", "la réponse n'est pas parmi les options")
            elif len(set(opts)) != len(opts):
                err(w, "mcq_dup", "options en doublon")
            oa = it.get("options_ar") or []
            if oa and len(oa) != len(opts):
                err(w, "options_ar_count", "options arabes : pas le même nombre qu'en anglais")
        if not it.get("stem_ar"):
            err(w, "no_stem_ar", "énoncé arabe manquant : le linguiste l'écrira à la revue", "warning")
    return issues


def counts(payload: dict) -> Dict[str, int]:
    return {"competencies": len(payload.get("competencies") or []),
            "prerequisites": len(payload.get("prerequisites") or []),
            "items": len(payload.get("items") or [])}
