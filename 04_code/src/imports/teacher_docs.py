"""Chaîne de dépôt des enseignants (phase I, I3, décisions du 2026-12-13).

Document déposé → lecture → format unique → empreinte (doublons) → rattachement à une compétence
Atlas EXISTANTE → contrôles automatiques → brouillon que l'enseignant corrige puis publie dans son
organisation (sans validation humaine). Spec : `docs/refonte/12-chaine-enseignant.md`.

- CSV et JSON sont lus directement, sans IA.
- Photos (PNG, JPEG, WebP), PDF, Word et texte passent par l'IA, seulement si l'admin IT de
  l'école l'a activée (Q24/Q28) et qu'une clé est configurée. L'IA ne reçoit que le document et la
  liste des compétences de la matière : jamais de donnée d'élève tirée d'Atlas (invariant 2).
- Aucune compétence n'est créée : un exercice sans correspondance reste « non rattaché » et ne se
  publie qu'une fois rattaché par l'enseignant. Le nombre de non rattachés est journalisé pour
  la feuille de route des banques Atlas.
- Les figures d'une photo sont découpées dans l'original (cadre proposé par l'IA, ajustable).
"""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import re
import unicodedata
import uuid
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from src.items import school_checks

MAX_BYTES = 20 * 1024 * 1024
MAX_EXERCISES = 60
IMAGE_MIMES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}
STRUCTURED_EXT = ("csv", "json")
AI_EXT = ("pdf", "docx", "txt", "md") + tuple(IMAGE_MIMES)
NEAR_DUPLICATE = 0.8
MAP_THRESHOLD = 0.34


class DocImportError(ValueError):
    pass


def extension(filename: str) -> str:
    return (filename or "").rsplit(".", 1)[-1].lower() if "." in (filename or "") else ""


def method_for(filename: str) -> str:
    ext = extension(filename)
    if ext in STRUCTURED_EXT:
        return "structured"
    if ext in AI_EXT:
        return "ai"
    raise DocImportError("format non pris en charge : photo (PNG, JPEG, WebP), PDF, Word, texte, CSV ou JSON")


def mime_for(filename: str) -> str:
    ext = extension(filename)
    return IMAGE_MIMES.get(ext) or {
        "pdf": "application/pdf", "csv": "text/csv", "json": "application/json", "txt": "text/plain",
        "md": "text/markdown",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }.get(ext, "application/octet-stream")


# ---------- format unique ----------------------------------------------------------------

def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _opts(v) -> List[str]:
    if v is None:
        return []
    if isinstance(v, list):
        return [_s(x) for x in v if _s(x)]
    return [x.strip() for x in re.split(r"\s*[|;\n]\s*", str(v)) if x.strip()]


def normalize(raw: dict, index: int) -> dict:
    """Un exercice au format unique du brouillon."""
    options = _opts(raw.get("options") or raw.get("options_en"))
    fmt = _s(raw.get("answer_format") or raw.get("format")).upper()
    if fmt not in ("MCQ", "NUMERIC", "SHORT"):
        answer = _s(raw.get("answer"))
        fmt = "MCQ" if options else ("NUMERIC" if school_checks.parse_number(answer) is not None else "SHORT")
    box = raw.get("figure_box")
    if isinstance(box, (list, tuple)) and len(box) == 4:
        try:
            box = [max(0.0, min(1.0, float(x))) for x in box]
        except (TypeError, ValueError):
            box = None
        if box and (box[2] <= 0.01 or box[3] <= 0.01):
            box = None
    else:
        box = None
    return {
        "key": index,
        "include": True,
        "stem_en": _s(raw.get("stem_en") or raw.get("stem") or raw.get("question")),
        "stem_ar": _s(raw.get("stem_ar")),
        "options": options if fmt == "MCQ" else [],
        "options_ar": _opts(raw.get("options_ar")) if fmt == "MCQ" else [],
        "answer": _s(raw.get("answer")),
        "answer_format": fmt,
        "skill_hint": _s(raw.get("skill") or raw.get("competency") or raw.get("competency_code")),
        "competency_code": _s(raw.get("competency_code")),
        "source_language": _s(raw.get("source_language")) or "en",
        "page": raw.get("page") if isinstance(raw.get("page"), int) else None,
        "figure_box": box,
        "figure_alt_en": _s(raw.get("figure_alt_en")),
        "figure_alt_ar": _s(raw.get("figure_alt_ar")),
        "figure": None,
    }


def read_structured(filename: str, data: bytes) -> List[dict]:
    """CSV (en-têtes : stem, options, answer, format, skill, stem_ar, options_ar) ou JSON
    (liste d'objets, ou {"exercises": [...]})."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise DocImportError("le fichier doit être en UTF-8")
    if extension(filename) == "json":
        try:
            obj = json.loads(text)
        except json.JSONDecodeError as e:
            raise DocImportError(f"JSON illisible : {e.msg}")
        rows = obj.get("exercises") if isinstance(obj, dict) else obj
        if not isinstance(rows, list):
            raise DocImportError("JSON : une liste d'exercices est attendue")
    else:
        sample = text[:2048]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(io.StringIO(text), dialect=dialect)
        rows = [{(k or "").strip().lower(): v for k, v in r.items()} for r in reader]
    out = [normalize(r, i) for i, r in enumerate(rows) if isinstance(r, dict)]
    out = [x for x in out if x["stem_en"] or x["stem_ar"]]
    if not out:
        raise DocImportError("aucun exercice trouvé (colonnes attendues : stem, answer, options…)")
    return out[:MAX_EXERCISES]


# ---------- lecture par l'IA -------------------------------------------------------------

AI_SYSTEM = """You read a document a teacher uploaded (a photo of a textbook page, a worksheet, \
a PDF, a Word file or plain text) and extract the exercises it contains, so the teacher can use \
them with their own class in Atlas Learning, an assessment app for K-12 schools in the Gulf, \
in English and Arabic.

Rules
- Extract only exercises that are actually in the document. Do not invent new ones.
- Keep each exercise checkable without a teacher: MCQ (keep its options; the answer is the exact \
text of the correct option), NUMERIC (a number) or SHORT (a word or short phrase). Skip open \
questions that need a written explanation.
- If the document gives no answer, work it out. If you cannot be sure, still give your best answer: \
the teacher checks every exercise before publishing.
- Write each exercise in English (`stem_en`) and in Modern Standard Arabic (`stem_ar`), whatever the \
document's language; `source_language` says which one the document used ("en" or "ar"). Western \
digits (0-9) in both. Keep mathematical expressions left to right; write formulas between $ signs \
(LaTeX) only when plain text cannot show them.
- `competency_code`: the code of the ONE skill from the list given that the exercise practises, or \
an empty string if none fits. Never make up a code.
- `figure_box`: when the exercise needs a picture (diagram, shape, graph, clock…), the box around \
that picture as [left, top, width, height], each a fraction between 0 and 1 of the image size — or, \
for a PDF, of the size of the page given in `page`; otherwise an empty array. `figure_alt_en` and `figure_alt_ar` describe \
the picture in one sentence for a student who cannot see it.
- `page`: page number in the document, or 0 if unknown.
- At most 60 exercises."""


def ai_schema() -> dict:
    s = {"type": "string"}
    arr = {"type": "array", "items": s}
    ex = {
        "type": "object",
        "properties": {
            "stem_en": s, "stem_ar": s, "options": arr, "options_ar": arr, "answer": s,
            "answer_format": {"type": "string", "enum": ["MCQ", "NUMERIC", "SHORT"]},
            "competency_code": s, "source_language": {"type": "string", "enum": ["en", "ar"]},
            "page": {"type": "integer"},
            "figure_box": {"type": "array", "items": {"type": "number"}},
            "figure_alt_en": s, "figure_alt_ar": s,
        },
        "required": ["stem_en", "stem_ar", "options", "options_ar", "answer", "answer_format",
                     "competency_code", "source_language", "page", "figure_box", "figure_alt_en", "figure_alt_ar"],
        "additionalProperties": False,
    }
    return {"type": "object", "properties": {"exercises": {"type": "array", "items": ex}},
            "required": ["exercises"], "additionalProperties": False}


def ai_content(filename: str, data: bytes, subject_name: str, skills: Sequence[Tuple[str, str, int]]) -> list:
    """Blocs envoyés à l'IA : le document, puis la consigne avec la liste des compétences."""
    ext = extension(filename)
    if ext in IMAGE_MIMES:
        doc = {"type": "image", "source": {"type": "base64", "media_type": IMAGE_MIMES[ext],
                                           "data": base64.standard_b64encode(data).decode("ascii")}}
    else:
        from src.imports.ai import ImportAIError, document_block
        try:
            doc = document_block(filename, data)
        except ImportAIError as e:
            raise DocImportError(str(e))
    lines = "\n".join(f"{code} | grade {grade} | {label}" for code, label, grade in skills)
    text = (f"Subject: {subject_name}.\nSkills (code | grade | name):\n{lines}\n\n"
            "Extract the exercises from the document above as JSON.")
    return [doc, {"type": "text", "text": text}]


def parse_ai(text: str) -> List[dict]:
    try:
        obj = json.loads(text)
    except json.JSONDecodeError:
        raise DocImportError("réponse de l'IA illisible")
    rows = obj.get("exercises") if isinstance(obj, dict) else None
    if not isinstance(rows, list):
        raise DocImportError("réponse de l'IA sans liste d'exercices")
    out = []
    for i, r in enumerate(rows[:MAX_EXERCISES]):
        if not isinstance(r, dict):
            continue
        if r.get("page") == 0:
            r = dict(r, page=None)
        out.append(normalize(r, i))
    out = [x for x in out if x["stem_en"] or x["stem_ar"]]
    if not out:
        raise DocImportError("l'IA n'a trouvé aucun exercice vérifiable dans ce document")
    return out


# ---------- empreintes et doublons -------------------------------------------------------

_WORD = re.compile(r"[\w]+", re.UNICODE)
_STOP = {"the", "a", "an", "of", "is", "what", "which", "to", "in", "and", "for", "on", "by", "how",
         "many", "much", "are", "be", "do", "does", "with", "this", "that", "it", "its", "as", "at"}


def _norm_text(text: str) -> str:
    t = unicodedata.normalize("NFKC", text or "").lower()
    t = t.replace("−", "-").replace("×", "x").replace("÷", "/")
    return re.sub(r"\s+", " ", t).strip()


def _stem(w: str) -> str:
    """Pluriel anglais simple : « fractions » et « fraction » se rejoignent."""
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        return w[:-1]
    return w


def tokens(text: str) -> set:
    return {_stem(w) for w in _WORD.findall(_norm_text(text)) if w not in _STOP}


def fingerprint(stem: str, answer: str = "") -> str:
    return hashlib.sha256(f"{_norm_text(stem)}|{_norm_text(answer)}".encode("utf-8")).hexdigest()[:16]


def similarity(a: str, b: str) -> float:
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return 0.0
    # les nombres doivent être les mêmes : « 3 + 4 » et « 3 + 5 » ne sont pas des doublons
    na, nb = set(re.findall(r"\d+(?:[./]\d+)?", a or "")), set(re.findall(r"\d+(?:[./]\d+)?", b or ""))
    if na != nb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def mark_duplicates(drafts: List[dict], existing: Iterable[Tuple[str, str, str]]) -> None:
    """`existing` : (identifiant, énoncé, réponse) des exercices de l'organisation. Un doublon
    (exact ou reformulé) est signalé et décoché ; l'enseignant peut le recocher."""
    existing = list(existing)
    seen: List[Tuple[int, str, str]] = []
    for d in drafts:
        d["duplicate_of"] = None
        d["fingerprint"] = fingerprint(d["stem_en"], d["answer"])
        for (eid, stem, ans) in existing:
            if fingerprint(stem, ans) == d["fingerprint"] or (
                    _norm_text(ans) == _norm_text(d["answer"]) and similarity(stem, d["stem_en"]) >= NEAR_DUPLICATE):
                d["duplicate_of"] = {"kind": "item", "id": eid}
                break
        if d["duplicate_of"] is None:
            for (k, stem, ans) in seen:
                if _norm_text(ans) == _norm_text(d["answer"]) and (
                        fingerprint(stem, ans) == d["fingerprint"] or similarity(stem, d["stem_en"]) >= NEAR_DUPLICATE):
                    d["duplicate_of"] = {"kind": "draft", "key": k}
                    break
        if d["duplicate_of"] is not None:
            d["include"] = False
        seen.append((d["key"], d["stem_en"], d["answer"]))


# ---------- rattachement à la carte Atlas ------------------------------------------------

def map_competencies(drafts: List[dict], skills: Sequence[Tuple[str, str, int]]) -> None:
    """Code proposé (IA) ou indiqué (CSV) s'il existe ; sinon libellé indiqué ; sinon recouvrement
    de mots entre l'énoncé et le nom des compétences. Jamais de compétence créée."""
    by_code = {c.upper(): (c, label, g) for c, label, g in skills}
    by_label = {_norm_text(label): c for c, label, _ in skills}
    for d in drafts:
        code = (d.get("competency_code") or "").upper()
        hint = d.get("skill_hint") or ""
        chosen, how = None, None
        if code and code in by_code:
            chosen, how = by_code[code][0], "proposed"
        elif hint and hint.upper() in by_code:
            chosen, how = by_code[hint.upper()][0], "given"
        elif hint and _norm_text(hint) in by_label:
            chosen, how = by_label[_norm_text(hint)], "given"
        else:
            words = tokens(f"{hint} {d['stem_en']}")
            best, score = None, 0.0
            for c, label, _g in skills:
                lt = tokens(label)
                if not lt:
                    continue
                sc = len(words & lt) / len(lt)
                if sc > score:
                    best, score = c, sc
            if best and score >= MAP_THRESHOLD:
                chosen, how = best, "matched"
        d["competency_code"] = chosen or ""
        d["mapping"] = how or "unmapped"


# ---------- contrôles ---------------------------------------------------------------------

def run_checks(drafts: List[dict], subject: str) -> None:
    for d in drafts:
        checks = school_checks.run_checks(stem_en=d["stem_en"], answer=d["answer"], answer_format=d["answer_format"],
                                          options=d["options"] or None, stem_ar=d["stem_ar"] or None, subject=subject)
        d["checks"] = checks
        d["blocking"] = bool(school_checks.blocking(checks))


def publishable(d: dict) -> Optional[str]:
    """Raison pour laquelle un exercice coché ne peut pas être publié, ou None."""
    if not d.get("stem_en") or not d.get("answer"):
        return "missing_text"
    if not d.get("competency_code"):
        return "unmapped"
    if d.get("blocking"):
        return "checks"
    return None


# ---------- figures : découpe dans la photo ----------------------------------------------

def crop(data: bytes, box: Sequence[float]) -> bytes:
    """Découpe le cadre [gauche, haut, largeur, hauteur] (fractions de l'image) en PNG."""
    from PIL import Image
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception:
        raise DocImportError("image illisible")
    w, h = img.size
    left, top = int(box[0] * w), int(box[1] * h)
    right, bottom = int(min(1.0, box[0] + box[2]) * w), int(min(1.0, box[1] + box[3]) * h)
    if right - left < 8 or bottom - top < 8:
        raise DocImportError("cadre de figure trop petit")
    part = img.crop((left, top, right, bottom))
    if part.mode not in ("RGB", "RGBA", "L"):
        part = part.convert("RGB")
    part.thumbnail((1200, 1200))
    out = io.BytesIO()
    part.save(out, format="PNG", optimize=True)
    return out.getvalue()


def is_pdf(filename: str) -> bool:
    return extension(filename) == "pdf"


def keeps_source(filename: str) -> bool:
    """Documents où une figure peut être découpée : photos, et PDF (page rendue en image)."""
    return extension(filename) in IMAGE_MIMES or is_pdf(filename)


def pdf_page_count(data: bytes) -> int:
    import pypdfium2 as pdfium
    try:
        doc = pdfium.PdfDocument(data)
    except Exception:
        raise DocImportError("PDF illisible")
    try:
        return len(doc)
    finally:
        doc.close()


def render_pdf_page(data: bytes, page: Optional[int] = 1, max_side: int = 2000) -> bytes:
    """Page `page` (1 = première) d'un PDF rendue en PNG, pour le recadrage et la découpe."""
    import pypdfium2 as pdfium
    try:
        doc = pdfium.PdfDocument(data)
    except Exception:
        raise DocImportError("PDF illisible")
    try:
        n = len(doc)
        if n == 0:
            raise DocImportError("PDF vide")
        idx = min(max(int(page or 1), 1), n) - 1
        pg = doc[idx]
        w, h = pg.get_size()
        scale = max(1.0, min(3.0, max_side / max(w, h, 1)))
        img = pg.render(scale=scale).to_pil()
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        out = io.BytesIO()
        img.save(out, format="PNG", optimize=True)
        return out.getvalue()
    finally:
        doc.close()


def crop_figure(filename: str, data: bytes, box: Sequence[float], page: Optional[int] = None) -> bytes:
    """Découpe une figure dans une photo, ou dans la page indiquée d'un PDF."""
    if is_pdf(filename):
        return crop(render_pdf_page(data, page or 1), box)
    return crop(data, box)


def new_key() -> str:
    return uuid.uuid4().hex[:8]


def summary(drafts: List[dict]) -> Dict[str, int]:
    return {
        "total": len(drafts),
        "included": sum(1 for d in drafts if d.get("include")),
        "duplicates": sum(1 for d in drafts if d.get("duplicate_of")),
        "unmapped": sum(1 for d in drafts if not d.get("competency_code")),
        "blocking": sum(1 for d in drafts if d.get("blocking")),
        "ready": sum(1 for d in drafts if d.get("include") and publishable(d) is None),
    }
