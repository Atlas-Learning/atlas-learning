"""Banques de matières : générateurs DÉTERMINISTES hors maths (décision du 2026-12-13).

Même principe que les gabarits de maths (`deterministic.py`) : les questions sont produites par
du code à partir de données versionnées dans le dépôt, jamais par un appel d'IA au runtime
(invariant 2). Une faute se corrige dans la banque (`data/subjects/<CODE>.json`), puis
`scripts/seed_subject.py` crée les nouvelles versions (même mécanique que `regenerate_template`).

Une banque décrit une matière :
- `subject` : code et noms (EN, AR) ;
- `competencies` : code, niveau, domaine, trimestre habituel, libellés, niveau de difficulté
  relatif (`level` 1–3) et repères de programme par pays (`curriculum`, tirés du dataset GCC) ;
- `prerequisites` : arêtes HARD/SOFT entre compétences ;
- `templates` : par compétence, des gabarits de questions de quatre sortes :
  * `classify` — « Lequel est {catégorie} ? » : une bonne réponse prise dans un groupe, les
    distracteurs dans les autres groupes ;
  * `qa` — une question, sa réponse, des distracteurs explicites ou pris parmi les autres
    réponses du gabarit ;
  * `order` — une suite ordonnée (cycle de vie, planètes…) : « qu'est-ce qui vient après X ? » ;
  * `calc` — un calcul (vitesse, écart de température…) produit par une fonction Python.

Tout texte existe en anglais ET en arabe. L'arabe de la banque est PROVISOIRE (rédigé sans
linguiste) : les items portent `ar_provisional` jusqu'à la validation du linguiste.

Difficulté a priori (« calibrer le niveau ») : 1100 + 100 × niveau scolaire + 40 × (trimestre
− 1) + 50 × (level − 1), sur l'échelle Elo du référentiel de maths. Le moteur la corrige ensuite
avec les réponses des élèves.
"""
from __future__ import annotations

import json
import random
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

from src.models.base import AnswerFormat

SUBJECTS_DIR = Path(__file__).resolve().parents[2] / "data" / "subjects"
TEMPLATE_KINDS = ("classify", "qa", "order", "calc")


class BankError(ValueError):
    """Banque mal formée : le message dit où."""


@dataclass
class BankItem:
    """Une question produite par la banque (pas encore en base)."""
    competency_code: str
    template_key: str                 # CODE#NN, rang stable dans la compétence
    answer_format: AnswerFormat
    content_en: dict
    content_ar: dict
    difficulty_prior: float
    provenance: dict = field(default_factory=dict)


# --- chargement et validation ----------------------------------------------------------

def bank_path(code: str) -> Path:
    return SUBJECTS_DIR / f"{code.upper()}.json"


def available_banks() -> List[str]:
    """Banques présentes (`SCI.json`), sans leurs fichiers de repères (`SCI.curriculum.json`)."""
    return sorted(p.stem for p in SUBJECTS_DIR.glob("*.json") if "." not in p.stem) if SUBJECTS_DIR.exists() else []


def load_bank(code: str) -> dict:
    p = bank_path(code)
    if not p.exists():
        raise BankError(f"banque introuvable : {p.name} (disponibles : {', '.join(available_banks()) or 'aucune'})")
    with open(p, encoding="utf-8") as f:
        bank = json.load(f)
    # Repères de programme par pays (scripts/align_bank_gcc.py, dataset GCC) : trimestre le plus
    # fréquent et unités ; couche d'affichage, jamais lue par le moteur (invariant 1).
    cur = p.with_suffix(".curriculum.json")
    if cur.exists():
        with open(cur, encoding="utf-8") as f:
            refs = json.load(f).get("competencies", {})
        for c in bank.get("competencies") or []:
            r = refs.get(c["code"])
            if r:
                c["curriculum"] = r.get("countries") or {}
                if r.get("term"):
                    c["term"] = int(r["term"])
    validate_bank(bank)
    return bank


def _pair(x, where: str) -> Tuple[str, str]:
    """Un texte bilingue : [en, ar] ou {"en":…, "ar":…}."""
    if isinstance(x, (list, tuple)) and len(x) == 2:
        en, ar = x
    elif isinstance(x, dict):
        en, ar = x.get("en"), x.get("ar")
    else:
        raise BankError(f"{where} : texte bilingue attendu ([en, ar]), reçu {x!r}")
    if not (isinstance(en, str) and en.strip() and isinstance(ar, str) and ar.strip()):
        raise BankError(f"{where} : anglais et arabe requis ({x!r})")
    return en.strip(), ar.strip()


def validate_bank(bank: dict) -> None:
    sub = bank.get("subject") or {}
    if not sub.get("code") or not sub.get("name_en") or not sub.get("name_ar"):
        raise BankError("subject : code, name_en et name_ar requis")
    comps = bank.get("competencies") or []
    codes = [c.get("code") for c in comps]
    if len(codes) != len(set(codes)) or not all(codes):
        raise BankError("competencies : codes absents ou en double")
    known = set(codes)
    for c in comps:
        for k in ("label_en", "label_ar", "grade", "domain"):
            if c.get(k) in (None, ""):
                raise BankError(f"compétence {c.get('code')} : {k} manquant")
        if not str(c["code"]).startswith(sub["code"] + "."):
            raise BankError(f"compétence {c['code']} : le code doit commencer par {sub['code']}.")
    edges = bank.get("prerequisites") or []
    # Compétences existantes hors banque (ex. référentiel des fractions) : autorisées comme
    # extrémités de prérequis ; leur présence en base est vérifiée au chargement.
    external = set(bank.get("external_competencies") or [])
    graph: Dict[str, List[str]] = {c: [] for c in known | external}
    for e in edges:
        if e.get("source") not in known | external or e.get("target") not in known | external:
            raise BankError(f"prérequis inconnu : {e}")
        if e.get("type", "HARD") not in ("HARD", "SOFT"):
            raise BankError(f"prérequis {e} : type HARD ou SOFT")
        graph[e["source"]].append(e["target"])
    _assert_acyclic(graph)
    for code, tpls in (bank.get("templates") or {}).items():
        if code not in known:
            raise BankError(f"gabarits pour une compétence inconnue : {code}")
        for i, t in enumerate(tpls):
            if t.get("kind") not in TEMPLATE_KINDS:
                raise BankError(f"{code} gabarit {i} : kind ∈ {TEMPLATE_KINDS}")
    # Rendu à blanc : chaque question doit avoir une seule bonne réponse et des options distinctes.
    for it in generate(bank):
        _check_item(it)


def _assert_acyclic(graph: Dict[str, List[str]]) -> None:
    state: Dict[str, int] = {}

    def visit(n: str, path: List[str]) -> None:
        if state.get(n) == 1:
            raise BankError(f"cycle de prérequis : {' → '.join(path + [n])}")
        if state.get(n) == 2:
            return
        state[n] = 1
        for m in graph.get(n, []):
            visit(m, path + [n])
        state[n] = 2

    for n in graph:
        visit(n, [])


def _check_item(it: BankItem) -> None:
    for lang, c in (("en", it.content_en), ("ar", it.content_ar)):
        if not c.get("stem") or not c.get("answer"):
            raise BankError(f"{it.template_key} ({lang}) : énoncé et réponse requis")
        if it.answer_format == AnswerFormat.MCQ:
            opts = c.get("options") or []
            if len(opts) < 3:
                raise BankError(f"{it.template_key} ({lang}) : au moins 3 options ({opts})")
            if len(set(o.strip().lower() for o in opts)) != len(opts):
                raise BankError(f"{it.template_key} ({lang}) : options en double {opts}")
            if opts.count(c["answer"]) != 1:
                raise BankError(f"{it.template_key} ({lang}) : la réponse doit figurer une fois parmi les options")
    if it.answer_format == AnswerFormat.MCQ and \
            it.content_en["options"].index(it.content_en["answer"]) != it.content_ar["options"].index(it.content_ar["answer"]):
        raise BankError(f"{it.template_key} : la bonne option n'est pas à la même place en EN et en AR")


# --- génération ------------------------------------------------------------------------

def prior(comp: dict, level: Optional[int] = None) -> float:
    lvl = int(level if level is not None else comp.get("level", 1))
    term = int(comp.get("term") or 1)
    return 1100.0 + 100.0 * int(comp["grade"]) + 40.0 * (term - 1) + 50.0 * (lvl - 1)


def _mcq(stem: Tuple[str, str], correct: Tuple[str, str], distractors: List[Tuple[str, str]], salt: int,
         n_options: int = 4) -> Tuple[dict, dict]:
    """Options EN et AR alignées : même ordre, même position de la bonne réponse."""
    opts = [correct]
    seen = {correct[0].lower(), correct[1]}
    for d in distractors:
        if d[0].lower() in seen or d[1] in seen:
            continue
        opts.append(d)
        seen.update({d[0].lower(), d[1]})
        if len(opts) == n_options:
            break
    k = salt % len(opts)
    opts = opts[k:] + opts[:k]
    en = {"stem": stem[0], "options": [o[0] for o in opts], "answer": correct[0]}
    ar = {"stem": stem[1], "options": [o[1] for o in opts], "answer": correct[1]}
    return en, ar


def _fill(tpl: Tuple[str, str], **kw: Tuple[str, str]) -> Tuple[str, str]:
    en, ar = tpl
    for k, (ven, var) in kw.items():
        en, ar = en.replace("{" + k + "}", ven), ar.replace("{" + k + "}", var)
    return en, ar


def _rot(xs: list, k: int) -> list:
    return xs[k % len(xs):] + xs[:k % len(xs)] if xs else xs


def _gen_classify(t: dict, where: str) -> List[Tuple[Tuple[str, str], Tuple[str, str], List[Tuple[str, str]]]]:
    groups = t.get("groups") or {}
    stem = _pair(t["stem"], f"{where}.stem")
    out = []
    ask = t.get("ask") or list(groups)
    per = int(t.get("per_group", 4))
    for g in ask:
        grp = groups[g]
        label = _pair(grp["label"], f"{where}.{g}.label")
        members = [_pair(m, f"{where}.{g}") for m in grp["members"]]
        others = [_pair(m, f"{where}.{h}") for h in groups if h != g for m in groups[h]["members"]]
        for i, m in enumerate(members[:per]):
            out.append((_fill(stem, category=label), m, _rot(others, i * 3)))
    return out


def _gen_qa(t: dict, where: str):
    pairs = t.get("pairs") or []
    answers = [_pair(p["a"], f"{where}.a") for p in pairs]
    out = []
    for i, p in enumerate(pairs):
        q, a = _pair(p["q"], f"{where}.q"), answers[i]
        wrong = [_pair(w, f"{where}.wrong") for w in p.get("wrong") or []]
        if len(wrong) < 2:
            wrong = wrong + [x for j, x in enumerate(_rot(answers, i + 1)) if x != a]
        out.append((q, a, wrong))
    return out


def _gen_order(t: dict, where: str):
    seq = [_pair(x, f"{where}.sequence") for x in t["sequence"]]
    stem = _pair(t["stem"], f"{where}.stem")
    out = []
    for i in range(len(seq) - 1):
        others = [x for j, x in enumerate(seq) if j != i + 1 and j != i]
        out.append((_fill(stem, item=seq[i]), seq[i + 1], _rot(others, i)))
    first = t.get("first_stem")
    if first:
        out.append((_pair(first, f"{where}.first_stem"), seq[0], seq[1:]))
    return out


# Calculs (famille « calculable ») : fonction(nombre de questions) → [(stem, réponse, distracteurs)].
def _calc_speed(n: int):
    out = []
    for i, (d, tm) in enumerate([(60, 2), (90, 3), (120, 4), (150, 5), (200, 4), (45, 3)][:n]):
        v = d // tm
        stem = (f"A car travels {d} km in {tm} hours at a steady speed. What is its speed?",
                f"تقطع سيارة مسافة {d} كم في زمن قدره {tm} ساعة بسرعة ثابتة. ما سرعتها؟")
        ans = (f"{v} km/h", f"{v} كم/ساعة")
        wrong = [(f"{d * tm} km/h", f"{d * tm} كم/ساعة"), (f"{d + tm} km/h", f"{d + tm} كم/ساعة"),
                 (f"{d - tm} km/h", f"{d - tm} كم/ساعة")]
        out.append((stem, ans, wrong))
    return out


def _calc_temperature_change(n: int):
    out = []
    for a, b in [(12, 27), (5, 18), (20, 34), (8, 31), (15, 22), (3, 16)][:n]:
        stem = (f"In the morning it is {a} °C. In the afternoon it is {b} °C. By how many degrees did the temperature rise?",
                f"في الصباح كانت درجة الحرارة {a} °س، وبعد الظهر {b} °س. بكم درجة ارتفعت درجة الحرارة؟")
        d = b - a
        ans = (f"{d} °C", f"{d} °س")
        wrong = [(f"{a + b} °C", f"{a + b} °س"), (f"{d + 10} °C", f"{d + 10} °س"), (f"{b} °C", f"{b} °س")]
        out.append((stem, ans, wrong))
    return out


def _calc_lever(n: int):
    out = []
    for f, d1, d2 in [(10, 2, 1), (20, 3, 1), (30, 2, 3), (12, 4, 2), (15, 2, 5), (40, 1, 4)][:n]:
        # équilibre : f × d1 = effort × d2
        effort = f * d1 / d2
        if effort != int(effort):
            continue
        e = int(effort)
        stem = (f"A load of {f} N sits {d1} m from the pivot of a lever. What effort {d2} m from the pivot balances it?",
                f"حِمل مقداره {f} نيوتن على بعد {d1} م من نقطة ارتكاز رافعة. ما القوة المؤثرة على بعد {d2} م التي تحقق الاتزان؟")
        ans = (f"{e} N", f"{e} نيوتن")
        wrong = [(f"{f * d1 * d2} N", f"{f * d1 * d2} نيوتن"), (f"{f} N", f"{f} نيوتن"), (f"{e + f} N", f"{e + f} نيوتن")]
        out.append((stem, ans, wrong))
    return out


CALCS: Dict[str, Callable[[int], list]] = {
    "speed": _calc_speed,
    "temperature_change": _calc_temperature_change,
    "lever": _calc_lever,
}


def generate(bank: dict) -> List[BankItem]:
    """Toutes les questions de la banque, dans un ordre stable (clé = CODE#NN)."""
    comps = {c["code"]: c for c in bank.get("competencies") or []}
    out: List[BankItem] = []
    for code, tpls in (bank.get("templates") or {}).items():
        comp = comps[code]
        rank = 0
        for ti, t in enumerate(tpls):
            where = f"{code}[{ti}]"
            kind = t["kind"]
            if kind == "classify":
                rows = _gen_classify(t, where)
            elif kind == "qa":
                rows = _gen_qa(t, where)
            elif kind == "order":
                rows = _gen_order(t, where)
            else:
                from src.items import math_calcs
                name = t.get("fn", "")
                if name in CALCS:
                    rows = CALCS[name](int(t.get("n", 4)))
                elif name in math_calcs.CALCS:
                    # graine fixe par compétence et gabarit : mêmes questions à chaque génération
                    rng = random.Random(f"{code}#{ti}")
                    rows = math_calcs.CALCS[name](int(t.get("n", 6)), rng, **(t.get("params") or {}))
                else:
                    raise BankError(f"{where} : calcul inconnu {name!r}")
            for qi, row in enumerate(rows[: int(t.get("max", 12))]):
                stem, correct, wrong = row[0], row[1], row[2]
                rank += 1
                en, ar = _mcq(stem, correct, wrong, salt=rank + ti)
                fig = row[3] if len(row) > 3 else None
                if fig:  # phase I, I2 : figure construite par le code, texte alternatif par langue
                    from src.items import figure_gen
                    en["figure"], ar["figure"] = figure_gen.figure_pair(fig)
                out.append(BankItem(
                    competency_code=code, template_key=f"{code}#{rank:02d}", answer_format=AnswerFormat.MCQ,
                    content_en=en, content_ar=ar, difficulty_prior=prior(comp, t.get("level")),
                    provenance={"generator": "subject_bank", "subject": bank["subject"]["code"],
                                "template": ti, "kind": kind, "arabic": "provisional"},
                ))
    return out


def stable_competency_id(code: str) -> uuid.UUID:
    """Identifiant stable d'une compétence de banque (même valeur en seed et en tests)."""
    return uuid.uuid5(uuid.NAMESPACE_URL, f"atlas-learning/subject-bank/{code}")
