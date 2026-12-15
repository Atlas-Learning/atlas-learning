"""Feuille de relecture de l'arabe pour un locuteur natif (tests bêta, docs/refonte/07).

Recense TOUT le texte arabe visible par un utilisateur, avec son équivalent anglais, et l'écrit
dans un CSV (UTF-8 avec BOM : s'ouvre tel quel dans Excel et Google Sheets) avec des colonnes vides
pour le verdict du relecteur.

Sources : interface (`web/lib/i18n.ts` et textes en dur des pages), gabarits d'énoncés
(`src/items/arabic_deterministic.py`), libellés de compétences (`data/referentiel_fractions.json`),
e-mails (`src/notify/templates.py`, rendus avec des données d'exemple), libellés d'alignement de
curriculum (`src/api/views_service.py`), glossaire (`src/items/glossary.py`), phrases générées
(plan « parce que », tuteur), noms de curriculums, droit applicable, région d'hébergement.

Priorité : « 1 · jamais relu » pour tout ce qui a été écrit pendant la refonte (ou dont on ne sait
rien) ; « 2 · antérieur à la refonte » pour les clés d'interface déjà présentes avant le premier
commit de code de la refonte (REFONTE_BASE).

Usage : python scripts/export_arabic_review.py [--out ../docs/refonte/relecture-arabe.csv]
Le CSV est régénéré à l'identique tant que le code ne change pas (ordre stable).
"""
from __future__ import annotations

import argparse
import ast
import csv
import html
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

AR = re.compile("[؀-ۿ]")
REFONTE_BASE = "aa162bb^"   # parent du premier commit de code de la refonte (A1)
P1, P2 = "1 · jamais relu", "2 · antérieur à la refonte"
COLUMNS = ["id", "catégorie", "source", "clé / contexte", "anglais", "arabe", "priorité",
           "verdict (OK / à corriger)", "correction proposée", "commentaire"]

_ENTRY = re.compile(r'"([a-z0-9_.]+)":\s*\{\s*en:\s*"((?:[^"\\]|\\.)*)",\s*ar:\s*"((?:[^"\\]|\\.)*)",?\s*\}', re.S)


def _unescape(s: str) -> str:
    return s.encode("utf-8").decode("unicode_escape").encode("latin-1").decode("utf-8") if "\\" in s else s


def parse_i18n(text: str) -> Dict[str, Tuple[str, str]]:
    return {k: (_unescape(en), _unescape(ar)) for k, en, ar in _ENTRY.findall(text)}


def i18n_text() -> str:
    """Tout le dictionnaire de l'interface : `i18n.ts` et un fichier par espace d'écrans
    (`i18n-screens/`, maquettes v3)."""
    lib = ROOT / "web" / "lib"
    files = [lib / "i18n.ts"] + sorted((lib / "i18n-screens").glob("*.ts"))
    return "\n".join(f.read_text(encoding="utf-8") for f in files)


def i18n_rows() -> List[dict]:
    current = parse_i18n(i18n_text())
    try:
        old_text = subprocess.run(["git", "show", f"{REFONTE_BASE}:04_code/web/lib/i18n.ts"], cwd=ROOT,
                                  capture_output=True, text=True, check=True).stdout
        before = parse_i18n(old_text)
    except Exception:
        before = {}
    rows = []
    for key, (en, ar) in current.items():
        unchanged = key in before and before[key][1] == ar
        rows.append({"catégorie": "Interface", "source": "web/lib/i18n.ts", "clé / contexte": key,
                     "anglais": en, "arabe": ar, "priorité": P2 if unchanged else P1})
    return rows


_LIT = re.compile(r'"((?:[^"\\]|\\.)*)"')


def inline_tsx_rows() -> List[dict]:
    """Textes arabes écrits en dur dans les pages (à migrer vers i18n.ts à terme)."""
    rows = []
    for p in sorted(list((ROOT / "web" / "app").rglob("*.tsx")) + list((ROOT / "web" / "components").rglob("*.tsx"))):
        for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            if not AR.search(line) or line.strip().startswith("//"):
                continue
            lits = _LIT.findall(line)
            ars = [l for l in lits if AR.search(l)]
            ens = [l for l in lits if not AR.search(l) and re.search(r"[A-Za-z]{3,}", l)]
            for a in ars:
                if a in ("العربية",):            # libellé du sélecteur de langue
                    continue
                rows.append({"catégorie": "Interface (texte en dur)", "source": f"{p.relative_to(ROOT)}:{i}",
                             "clé / contexte": "à migrer vers i18n.ts", "anglais": ens[0] if ens else "",
                             "arabe": a, "priorité": P1})
    return rows


def template_rows() -> List[dict]:
    from src.items import arabic_deterministic as ad
    rows = [{"catégorie": "Gabarit d'énoncé", "source": "src/items/arabic_deterministic.py (_STEMS)",
             "clé / contexte": "{n} = nombre ou fraction inséré tel quel", "anglais": en, "arabe": ar, "priorité": P1}
            for en, ar in ad._STEMS]
    rows += [{"catégorie": "Option de réponse", "source": "src/items/arabic_deterministic.py (_OPTIONS)",
              "clé / contexte": "option textuelle de QCM", "anglais": en, "arabe": ar, "priorité": P1}
             for en, ar in ad._OPTIONS.items()]
    return rows


def competency_rows() -> List[dict]:
    data = json.loads((ROOT / "data" / "referentiel_fractions.json").read_text(encoding="utf-8"))
    comps = (data.get("nodes") or data.get("competencies") or []) if isinstance(data, dict) else data
    rows = []
    for c in comps:
        if isinstance(c, dict) and c.get("label_ar"):
            rows.append({"catégorie": "Libellé de compétence", "source": "data/referentiel_fractions.json",
                         "clé / contexte": c.get("code", ""), "anglais": c.get("label_en", ""),
                         "arabe": c["label_ar"], "priorité": P1})
    return rows


def _strip(h: str) -> str:
    h = re.sub(r"<br\s*/?>|</p>|</li>|</div>", "\n", h)
    t = html.unescape(re.sub(r"<[^>]+>", "", h))
    return "\n".join(l.strip() for l in t.splitlines() if l.strip())


def email_rows() -> List[dict]:
    from src.notify import templates as T
    link = "https://atlas.example/link"
    summary = {"month": "2026-11", "unlocked_this_month": [{"label_en": "Equivalent fractions", "label_ar": "الكسور المتكافئة"}],
               "working_on": {"root_cause": {"label_en": "Add unlike fractions", "label_ar": "جمع الكسور المختلفة"},
                              "in_class_this_week": True,
                              "home_activity": {"example_en": "What is 1/3 + 1/6?", "example_ar": "ما ناتج 1/3 + 1/6؟"}}}
    order = {"currency": "AED", "amount_minor": 55000, "receipt_no": "AP-2026-000001", "invoice_no": "AF-2026-000001",
             "credits": 1000, "quantity": 1, "valid_until": "2027-12-14", "vat_included": False,
             "invoice_to": "Al Noor Academy LLC", "tax_no": ""}
    calls = [
        ("parent_login_email", lambda: T.parent_login_email(link)),
        ("admin_login_email", lambda: T.admin_login_email(link)),
        ("staff_login_email", lambda: T.staff_login_email(link)),
        ("linguist_login_email", lambda: T.linguist_login_email(link)),
        ("weekly_plan_email", lambda: T.weekly_plan_email(
            [{"name": "4B", "classroom_id": "x", "n_actions": 2, "because_en": "Because …", "because_ar": "لأن …"}], link)),
        ("family_update_email", lambda: T.family_update_email(summary, "eleve01@school.ae", link)),
        # phase K : enseignant individuel, crédits IA, AI Pass, école
        ("teacher_link_email", lambda: T.teacher_link_email(link, "482937")),
        ("ai_pass_receipt_email", lambda: T.ai_pass_receipt_email(order, link)),
        ("school_pass_invoice_email", lambda: T.school_pass_invoice_email(order, "Al Noor Academy")),
        ("credits_moved_email (crédits ajoutés)", lambda: T.credits_moved_email(20, 82, "Al Noor Academy")),
        ("credits_moved_email (crédits déplacés)", lambda: T.credits_moved_email(-30, 58, "Al Noor Academy")),
        ("colleague_invite_email", lambda: T.colleague_invite_email(link, "Rana")),
        ("assistant_assigned_email", lambda: T.assistant_assigned_email("Fractions, week 3", "4B", 5, "2027-01-14", "Claude", link)),
        ("school_joined_email", lambda: T.school_joined_email("Al Noor Academy", "Grade 4 · 4B", link)),
    ]
    rows = []
    for name, fn in calls:
        try:
            subject, body, _ = fn()
        except Exception as e:   # un gabarit qui casse est lui-même un constat
            rows.append({"catégorie": "E-mail", "source": f"src/notify/templates.py:{name}", "clé / contexte": name,
                         "anglais": f"(rendu impossible : {e})", "arabe": "", "priorité": P1})
            continue
        sub_en, _, sub_ar = subject.partition(" / ")
        parts = re.split(r"<hr\s*/?>", body, maxsplit=1)
        en_txt = _strip(parts[0])
        ar_txt = _strip(parts[1]) if len(parts) > 1 else "\n".join(_strip(m) for m in re.findall(r'dir="rtl"[^>]*>(.*?)</', body, re.S))
        note = "" if (sub_ar.strip() or ar_txt.strip()) else "anglais seulement (e-mail interne à l'équipe Atlas) : à traduire ?"
        rows.append({"catégorie": "E-mail (objet)", "source": f"src/notify/templates.py:{name}", "clé / contexte": name,
                     "anglais": sub_en.strip(), "arabe": sub_ar.strip(), "priorité": P1, "commentaire": note})
        rows.append({"catégorie": "E-mail (corps)", "source": f"src/notify/templates.py:{name}",
                     "clé / contexte": f"{name} (données d'exemple)", "anglais": en_txt, "arabe": ar_txt, "priorité": P1,
                     "commentaire": note})
    return rows


def alignment_rows() -> List[dict]:
    from src.api import views_service as v
    rows = [{"catégorie": "Libellé d'alignement (vu par l'école)", "source": "src/api/views_service.py",
             "clé / contexte": f"{k.value} · {{code}} = code de l'attendu", "anglais": v._ALIGNMENT_WORDING_EN[k],
             "arabe": ar, "priorité": P1} for k, ar in v._ALIGNMENT_WORDING_AR.items()]
    rows.append({"catégorie": "Libellé d'alignement (vu par l'école)", "source": "src/api/views_service.py",
                 "clé / contexte": "ENRICH (grade) · mesuré un niveau plus tôt", "anglais": v._ENRICH_GRADE_WORDING_EN,
                 "arabe": v._ENRICH_GRADE_WORDING_AR, "priorité": P1})
    rows.append({"catégorie": "Libellé d'alignement (vu par l'école)", "source": "src/api/views_service.py",
                 "clé / contexte": "suffixe : correspondance de confiance moyenne", "anglais": v._INDICATIVE_SUFFIX_EN.strip(),
                 "arabe": v._INDICATIVE_SUFFIX_AR.strip(), "priorité": P1})
    return rows


def glossary_rows() -> List[dict]:
    from src.items.glossary import GLOSSARY
    return [{"catégorie": "Glossaire (écran linguiste)", "source": "src/items/glossary.py", "clé / contexte":
             "formes admises : " + " · ".join(forms), "anglais": en, "arabe": forms[0], "priorité": P1}
            for _, en, forms in GLOSSARY]


def _src(node: ast.AST) -> str:
    """Rend une chaîne (littérale, f-string, concaténation implicite) avec ses {placeholders}."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        out = []
        for v in node.values:
            out.append(v.value if isinstance(v, ast.Constant) else "{" + ast.unparse(v.value) + "}")
        return "".join(out)
    if isinstance(node, ast.BinOp):
        return _src(node.left) + _src(node.right)
    return ast.unparse(node)


def generated_rows() -> List[dict]:
    rows = []
    # tuteur : clés *_en / *_ar d'un même dictionnaire
    tree = ast.parse((ROOT / "src" / "restitution" / "tutor.py").read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            pairs = {k.value: val for k, val in zip(node.keys, node.values) if isinstance(k, ast.Constant) and isinstance(k.value, str)}
            for k, val in pairs.items():
                if k.endswith("_ar") and k[:-3] + "_en" in pairs:
                    rows.append({"catégorie": "Phrase générée (tuteur élève)", "source": "src/restitution/tutor.py",
                                 "clé / contexte": f"{k[:-3]} · {{le(…)}}/{{la(…)}} = nom de compétence",
                                 "anglais": _src(pairs[k[:-3] + "_en"]), "arabe": _src(val), "priorité": P1})
    # plan : affectations en = …, ar = … successives
    tree = ast.parse((ROOT / "src" / "restitution" / "plan.py").read_text(encoding="utf-8"))
    last_en: Optional[str] = None
    for node in ast.walk(tree):
        if isinstance(node, ast.If):
            for branch in (node.body, node.orelse):
                en = ar = None
                for st in branch:
                    if isinstance(st, ast.Assign) and len(st.targets) == 1 and isinstance(st.targets[0], ast.Name):
                        if st.targets[0].id == "en":
                            en = _src(st.value)
                        elif st.targets[0].id == "ar":
                            ar = _src(st.value)
                if en and ar and AR.search(ar):
                    rows.append({"catégorie": "Phrase générée (plan « parce que »)", "source": "src/restitution/plan.py",
                                 "clé / contexte": "{n} = nombre d'élèves ; « … » = noms de compétences", "anglais": en,
                                 "arabe": ar, "priorité": P1})
    return rows


def misc_rows() -> List[dict]:
    from src.api import it_service
    from src.models.curriculum import LEGACY_FRAMEWORKS
    rows = [{"catégorie": "Nom de curriculum", "source": "src/models/curriculum.py", "clé / contexte": k,
             "anglais": en, "arabe": ar, "priorité": P1} for k, (en, ar, _) in LEGACY_FRAMEWORKS.items()]
    rows.append({"catégorie": "Nom de curriculum", "source": "src/api/app.py", "clé / contexte": "ATLAS (vue neutre)",
                 "anglais": "Atlas (neutral)", "arabe": "أطلس (محايد)", "priorité": P1})
    rows += [{"catégorie": "Données et conformité (IT)", "source": "src/api/it_service.py", "clé / contexte": f"droit applicable · {c}",
              "anglais": v["en"], "arabe": v["ar"], "priorité": P1} for c, v in it_service.APPLICABLE_LAW.items()]
    rows.append({"catégorie": "Données et conformité (IT)", "source": "src/api/it_service.py", "clé / contexte": "région d'hébergement",
                 "anglais": it_service.HOSTING_REGION["en"], "arabe": it_service.HOSTING_REGION["ar"], "priorité": P1})
    return rows


def legal_rows() -> List[dict]:
    """Textes juridiques (phase K) : la traduction arabe, section par section, en regard de l'anglais.
    L'original est français (`web/content/legal/fr.ts`) ; l'arabe est à relire AVEC l'original."""
    base = ROOT / "web" / "content" / "legal"

    def docs(lang: str) -> Dict[str, str]:
        text = (base / f"{lang}.ts").read_text(encoding="utf-8")
        return {k: v.strip() for k, v in re.findall(r"^  (\w+): `(.*?)`,?$", text, re.S | re.M)}

    def sections(body: str) -> List[str]:
        return [x.strip() for x in re.split(r"\n(?=## )", body) if x.strip()]

    en, ar = docs("en"), docs("ar")
    rows = []
    for key in ("terms", "sales", "privacy", "notice"):
        a, b = sections(en.get(key, "")), sections(ar.get(key, ""))
        if len(a) != len(b):                    # découpage différent : le document entier, en une ligne
            a, b = [en.get(key, "")], [ar.get(key, "")]
        for i, (x, y) in enumerate(zip(a, b), 1):
            rows.append({"catégorie": "Texte juridique", "source": f"web/content/legal/ar.ts:{key}",
                         "clé / contexte": f"{key} · section {i} sur {len(a)} (traduction de l'original français)",
                         "anglais": x, "arabe": y, "priorité": P1,
                         "commentaire": "à relire aussi par un avocat"})
    return rows


def collect() -> List[dict]:
    rows: List[dict] = []
    for fn in (i18n_rows, inline_tsx_rows, template_rows, competency_rows, email_rows, alignment_rows,
               glossary_rows, generated_rows, misc_rows, legal_rows):
        rows.extend(fn())
    for i, r in enumerate(rows, 1):
        r["id"] = f"AR-{i:04d}"
    return rows


def carry_over(rows: List[dict], previous: Path) -> int:
    """Reprend de la feuille déjà en place ce que le code ne sait pas recalculer : la priorité 2
    quand l'historique git complet n'est pas disponible (clone partiel), et le travail du relecteur
    (verdict, correction, commentaire) tant que le texte arabe n'a pas changé. Rend le nombre de
    lignes reprises."""
    if not previous.exists():
        return 0
    with previous.open(encoding="utf-8-sig", newline="") as fh:
        old = {(r.get("source", ""), r.get("clé / contexte", "")): r for r in csv.DictReader(fh)}
    n = 0
    for r in rows:
        o = old.get((r.get("source", ""), r.get("clé / contexte", "")))
        if o is None or (o.get("arabe") or "") != (r.get("arabe") or ""):
            continue
        if o.get("priorité") == P2:
            r["priorité"] = P2
        for col in COLUMNS[7:]:
            if (o.get(col) or "").strip() and not (r.get(col) or "").strip():
                r[col] = o[col]
        n += 1
    return n


def write_csv(rows: Iterable[dict], out: Path) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with out.open("w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({c: r.get(c, "") for c in COLUMNS})
            n += 1
    return n


def main(argv: Optional[List[str]] = None) -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--out", default=str(ROOT.parent / "docs" / "refonte" / "relecture-arabe.csv"))
    args = p.parse_args(argv)
    rows = collect()
    kept = carry_over(rows, Path(args.out))
    n = write_csv(rows, Path(args.out))
    print(f"{kept} lignes inchangées reprises de la feuille en place (priorité, verdicts)")
    by_cat: Dict[str, int] = {}
    for r in rows:
        by_cat[r["catégorie"]] = by_cat.get(r["catégorie"], 0) + 1
    print(f"{n} lignes → {args.out}")
    for c, k in sorted(by_cat.items(), key=lambda x: -x[1]):
        print(f"  {k:4d}  {c}")
    print(f"  priorité 1 : {sum(1 for r in rows if r['priorité'] == P1)} · priorité 2 : {sum(1 for r in rows if r['priorité'] == P2)}")


if __name__ == "__main__":
    main()
