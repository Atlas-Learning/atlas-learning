"""Rattache les compétences d'une banque aux programmes des six pays du GCC (dataset GCC K-12).

    .venv/bin/python scripts/align_bank_gcc.py --dataset <dossier des CSV> --subject SCI [--write]

Pour chaque compétence, cherche dans `units.csv` (et `lessons.csv`) les unités de la même
classe et de la même matière dont le titre contient l'un de ses `keywords_ar`. Écrit
`data/subjects/<CODE>.curriculum.json` : par compétence, les repères par pays (classe,
trimestre, titre, origine officielle ou tierce, identifiant) et le trimestre le plus fréquent,
qui sert à la difficulté a priori. Le dataset n'est pas versionné dans le dépôt.

Couche d'affichage seulement (invariant 1) : le moteur ne lit jamais ces repères. Le dépôt est
public : seuls les titres de sources OFFICIELLES sont écrits ; pour une source tierce, on garde la
classe, le trimestre et l'identifiant dans le dataset.
"""
import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.items import subject_bank  # noqa: E402

# Référentiel des fractions (G2–G5, `data/referentiel_fractions.json`) : mots-clés arabes tels qu'ils
# figurent dans les titres d'unités et de leçons des manuels (le référentiel n'en porte pas). Le
# dataset n'a pas d'unité « facteurs et multiples » aux Émirats en G2–G5 : facteurs, PPCM et PGCD
# restent sans repère plutôt qu'avec un repère inventé.
REFERENTIAL_KEYWORDS = {
    "MATH.G2.NS.EQUAL_SHARES": ["أجزاء متساوية", "الكسور"], "MATH.G2.NS.HALVES_QUARTERS": ["النصف", "الربع", "الكسور"],
    "MATH.G2.NS.NAME_FRACTION_VISUAL": ["الكسور", "الكسر"], "MATH.G3.NF.UNIT_FRACTION": ["كسر الوحدة", "الكسور"],
    "MATH.G3.NF.FRACTION_AS_PART": ["أجزاء من الكل", "الكسور"], "MATH.G3.NF.FRACTION_OF_SET": ["مفهوم الكسور", "الكسور"],
    "MATH.G3.NF.NUMBER_LINE_PLACE": ["خط الأعداد", "مفهوم الكسور", "الكسور"], "MATH.G3.NF.WHOLE_AS_FRACTION": ["الكسور", "الأعداد الكلية"],
    "MATH.G3.NF.EQUIVALENCE_VISUAL": ["تكافؤ", "الكسور المتكافئة", "الكسور"], "MATH.G4.NF.EQUIVALENCE_COMPUTE": ["تكافؤ", "الكسور المتكافئة", "الكسور"],
    "MATH.G4.NF.SIMPLIFY_FRACTION": ["أبسط صورة", "العمليات الخاصة بالكسور", "الكسور"], "MATH.G3.NF.COMPARE_SAME_DENOM": ["مقارنة الكسور", "مقارنة الكسور وترتيبها"],
    "MATH.G3.NF.COMPARE_SAME_NUM": ["مقارنة الكسور"], "MATH.G4.NF.COMPARE_BENCHMARK": ["مقارنة الكسور"],
    "MATH.G4.NF.COMPARE_DIFF_DENOM": ["مقارنة الكسور", "ترتيب الكسور"], "MATH.G3.NF.ADD_SAME_NOSIMP": ["جمع الكسور", "العمليات الخاصة بالكسور", "الكسور"],
    "MATH.G4.NF.ADD_SAME_SIMPLIFY": ["جمع الكسور"], "MATH.G4.NF.ADD_SAME_IMPROPER": ["جمع الكسور"],
    "MATH.G3.NF.SUB_SAME_NOSIMP": ["طرح الكسور", "العمليات الخاصة بالكسور", "الكسور"], "MATH.G4.NF.SUB_SAME_SIMPLIFY": ["طرح الكسور", "العمليات الخاصة بالكسور", "جمع الكسور وطرحها"],
    "MATH.G3.NS.MULT_FACTS": ["الضرب", "حقائق الضرب"], "MATH.G4.NS.FACTORS": ["العوامل", "عوامل"],
    "MATH.G4.NS.LCM": ["المضاعف المشترك", "المضاعفات"], "MATH.G4.NS.GCD": ["القاسم المشترك", "العامل المشترك"],
    "MATH.G4.NF.COMMON_DENOM": ["مقام مشترك", "العمليات الخاصة بالكسور", "جمع الكسور وطرحها"], "MATH.G4.NF.ADD_UNLIKE_SIMPLE": ["جمع الكسور"],
    "MATH.G4.NF.ADD_UNLIKE_LCM": ["جمع الكسور"], "MATH.G5.NF.ADD_UNLIKE_FULL": ["جمع الكسور"],
    "MATH.G5.NF.SUB_UNLIKE_LCM": ["جمع الكسور وطرحها", "طرح الكسور"], "MATH.G5.NF.MIXED_TO_IMPROPER": ["الأعداد الكسرية", "الكسور والكسور العشرية", "جمع الكسور وطرحها"],
    "MATH.G5.NF.IMPROPER_TO_MIXED": ["الأعداد الكسرية", "الكسور والكسور العشرية", "جمع الكسور وطرحها"], "MATH.G5.NF.ADD_MIXED": ["جمع الأعداد الكسرية", "جمع الكسور وطرحها"],
}
REFERENTIAL = Path(__file__).resolve().parents[1] / "data" / "referentiel_fractions.json"

# Matières du dataset regroupées sous chaque banque.
DATASET_SUBJECTS = {"SCI": {"SCI", "PHY", "CHE", "BIO", "ESS"}, "MATH": {"MAT"},
                    # études sociales et éducation morale (« CIV » dans le dataset)
                    "SOC": {"SOC", "CIV"}}


_STOP = {"the", "and", "with", "from", "that", "this", "their", "about", "into", "using", "use", "know", "tell",
         "what", "how", "they", "them", "for", "are", "can", "its", "when", "why", "who", "simple", "basic"}


def _words(text: str) -> set:
    import re
    return {w[:-1] if w.endswith("s") and len(w) > 4 else w
            for w in re.findall(r"[a-z]+", (text or "").lower()) if len(w) > 3 and w not in _STOP}


def rows(d: Path, name: str):
    with open(d / name, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dataset", required=True)
    ap.add_argument("--subject", default="MATH")
    ap.add_argument("--referential", action="store_true",
                    help="rattacher le référentiel des fractions (data/referentiel_fractions.json) au lieu d'une banque")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--countries", help="pays retenus, ex. AE ou AE,SA (défaut : les six)")
    a = ap.parse_args()
    d = Path(a.dataset)
    if a.referential:
        ref = json.loads(REFERENTIAL.read_text(encoding="utf-8"))
        bank = {"competencies": [{"code": n["code"], "grade": n["grade"], "keywords_ar": REFERENTIAL_KEYWORDS.get(n["code"], [])}
                                 for n in ref["nodes"]]}
        a.subject = "MATH"
    else:
        with open(subject_bank.bank_path(a.subject), encoding="utf-8") as f:
            bank = json.load(f)
    subjects = DATASET_SUBJECTS.get(a.subject.upper(), {a.subject.upper()})
    countries = set(a.countries.upper().split(",")) if a.countries else None
    keep = (lambda r: r["subject_id"] in subjects and (countries is None or r["country_id"] in countries))
    units = [u for u in rows(d, "units.csv") if keep(u)]
    lessons = [x for x in rows(d, "lessons.csv") if keep(x)]
    outcomes = [o for o in rows(d, "learning_outcomes.csv") if keep(o)]
    out, unmatched = {}, []
    for c in bank["competencies"]:
        kws = c.get("keywords_ar") or []
        g = str(c["grade"])
        refs = defaultdict(list)
        terms = Counter()
        seen = set()
        for src, title_col, id_col in ((units, "unit_name", "unit_id"), (lessons, "lesson_title", "lesson_id")):
            for r in src:
                # même classe, ou classe voisine : un pays enseigne parfois le sujet un an plus tôt ou plus tard
                if not r["grade_num"].isdigit() or abs(int(r["grade_num"]) - int(g)) > 1:
                    continue
                title = (r.get(title_col) or "").strip()
                if not title or not any(k in title for k in kws):
                    continue
                key = (r["country_id"], title, r["term"])
                if key in seen:
                    continue
                seen.add(key)
                refs[r["country_id"]].append({"grade": int(r["grade_num"]), "term": int(r["term"]) if r["term"].isdigit() else None,
                                              "title": title[:120] if r["source_origin"] == "official" else None, "origin": r["source_origin"], "ref": r[id_col],
                                              "kind": "unit" if src is units else "lesson"})
                if r["term"].isdigit() and r["grade_num"] == g:
                    terms[int(r["term"])] += 1
        # Objectifs officiels (cadre IA des Émirats, `learning_outcomes.csv`, en anglais) : même
        # classe, au moins deux mots porteurs en commun avec le libellé anglais de la compétence.
        if not refs and outcomes:
            words = _words(c.get("label_en", ""))
            for r in outcomes:
                gnum = r["grade_num"] or ("0" if r.get("grade_band") == "KG" else "")
                if gnum != g or len(words & _words(r["learning_outcome"])) < 2:
                    continue
                refs[r["country_id"]].append({"grade": int(g), "term": None,
                                              "title": r["learning_outcome"][:160] if r["source_origin"] == "official" else None,
                                              "origin": r["source_origin"], "ref": r["lo_id"], "kind": "outcome"})
        if not refs:
            unmatched.append(c["code"])
        for k in refs:   # la classe visée d'abord
            refs[k].sort(key=lambda x: (x["grade"] != int(g), x["origin"] != "official", x["term"] or 9))
        out[c["code"]] = {"term": terms.most_common(1)[0][0] if terms else c.get("term"),
                          "countries": {k: v[:6] for k, v in sorted(refs.items())}}
    n = sum(1 for v in out.values() if v["countries"])
    print(f"{n}/{len(out)} compétences rattachées ; sans repère : {', '.join(unmatched) or 'aucune'}")
    for code, v in list(out.items())[:5]:
        print(" ", code, "T", v["term"], {k: len(x) for k, x in v["countries"].items()})
    if a.write:
        p = REFERENTIAL.with_suffix(".curriculum.json") if a.referential else \
            subject_bank.bank_path(a.subject).with_suffix(".curriculum.json")
        p.write_text(json.dumps({"_note": "Généré par scripts/align_bank_gcc.py depuis le dataset GCC K-12 (12–14 déc. 2026). "
                                 "origin = official | third_party : seules les références officielles s'affichent aux écoles.",
                                 "competencies": out}, ensure_ascii=False, indent=1), encoding="utf-8")
        print("écrit :", p)


if __name__ == "__main__":
    main()
