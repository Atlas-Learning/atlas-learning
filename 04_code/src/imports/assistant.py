"""Assistant d'exercices de l'enseignant (phase I, I6, décisions du 2026-12-13).

L'enseignant écrit, dicte ou écrit à la main sa demande ; il peut joindre un document (photo,
PDF, Word, texte). L'assistant répond par écrit et renvoie la liste COMPLÈTE et à jour des
exercices du brouillon. La chaîne de dépôt (I3) fait le reste : rattachement à une compétence
existante, doublons, contrôles, relecture et publication par l'enseignant.

Ce que reçoit l'IA : la demande, la conversation, le brouillon en cours, le document joint, la
liste des compétences de la matière. Jamais de donnée d'élève tirée d'Atlas (invariant 2).
Figures : l'IA remplit les paramètres d'un générateur de `figure_gen` (« brique 4 »), elle ne
dessine jamais.
"""
from __future__ import annotations

import base64
import json
from typing import List, Optional, Sequence, Tuple

from src.items import figure_gen
from src.imports import teacher_docs as td

MAX_TURNS = 30
MAX_EXERCISES = 30
MAX_TEXT = 4000


def system_prompt() -> str:
    kinds = ", ".join(figure_gen.KINDS)
    return f"""You are the exercise assistant of Atlas Learning, an assessment app for K-12 schools in \
the Gulf, in English and Arabic. A teacher asks you, in writing, for exercises for their class; they \
may attach a document (a textbook page, a worksheet) and may write in English or Arabic.

Reply briefly in the teacher's language (`reply`), then give the FULL, updated list of exercises \
(`exercises`): keep the ones from the current draft unless the teacher asks to change or remove them.

Exercises
- Checkable without a teacher: MCQ (3 or 4 options, one correct; `answer` is the exact text of the \
correct option), NUMERIC (a number) or SHORT (a word or short phrase). No open questions.
- Write each one in English (`stem_en`) and Modern Standard Arabic (`stem_ar`), Western digits 0-9 in \
both, mathematical expressions left to right; formulas between $ signs only when plain text cannot show them.
- Make sure the answer is right. Prefer exercises that match the level and topic the teacher asks for.
- `competency_code`: the ONE skill from the list given that the exercise practises, or "" if none fits. \
Never make up a code.
- At most {MAX_EXERCISES} exercises.

Figures
- If an exercise needs a picture, describe it in `figure` as a JSON object string using one of these \
generators: {kinds}. Parameters: fraction_bar/fraction_circle {{"a": shaded, "b": parts}}; number_line \
{{"b": parts per whole, "mark": tick, "lo": 0, "hi": 1}}; clock {{"h": hour, "m": minute}}; rectangle \
{{"w": "12", "h": "5"}}; circle_radius {{"r": "7"}}; right_triangle {{"a": "6", "b": "8", "c": "?"}}; \
straight_angles / right_angle_split {{"a": "35°", "b": "?"}}; triangle_angles {{"a": "50°", "b": "60°", "c": "?"}}; \
points {{"p": [x, y], "q": [x, y]}} with coordinates between -6 and 6. Use "?" for the value asked. \
Otherwise use "". Never describe any other kind of image.
- When the attached document is an image or a PDF, you may instead give `figure_box` = [left, top, \
width, height] (fractions of the image, or of the PDF page given in `page`) to crop a picture from it, \
with `figure_alt_en` and `figure_alt_ar`.

You never see or ask for student data. If the teacher writes a student's name, do not repeat it."""


def schema() -> dict:
    s = {"type": "string"}
    arr = {"type": "array", "items": s}
    ex = {
        "type": "object",
        "properties": {
            "stem_en": s, "stem_ar": s, "options": arr, "options_ar": arr, "answer": s,
            "answer_format": {"type": "string", "enum": ["MCQ", "NUMERIC", "SHORT"]},
            "competency_code": s, "figure": s, "page": {"type": "integer"},
            "figure_box": {"type": "array", "items": {"type": "number"}},
            "figure_alt_en": s, "figure_alt_ar": s,
        },
        "required": ["stem_en", "stem_ar", "options", "options_ar", "answer", "answer_format", "competency_code",
                     "figure", "page", "figure_box", "figure_alt_en", "figure_alt_ar"],
        "additionalProperties": False,
    }
    return {"type": "object", "properties": {"reply": s, "exercises": {"type": "array", "items": ex}},
            "required": ["reply", "exercises"], "additionalProperties": False}


def _draft_for_prompt(drafts: Sequence[dict]) -> list:
    keep = ("stem_en", "stem_ar", "options", "options_ar", "answer", "answer_format", "competency_code")
    return [{k: d.get(k) for k in keep} for d in drafts]


def content(*, request: str, history: Sequence[dict], drafts: Sequence[dict], subject_name: str,
            skills: Sequence[Tuple[str, str, int]], attachment: Optional[Tuple[str, bytes]] = None,
            handwriting_png: Optional[bytes] = None, class_label: str = "") -> list:
    """Blocs envoyés à l'IA pour un tour de conversation."""
    blocks: list = []
    if attachment is not None:
        filename, data = attachment
        doc = td.ai_content(filename, data, subject_name, [])[0]
        blocks.append(doc)
    if handwriting_png:
        blocks.append({"type": "image", "source": {"type": "base64", "media_type": "image/png",
                                                   "data": base64.standard_b64encode(handwriting_png).decode("ascii")}})
    lines = "\n".join(f"{code} | grade {grade} | {label}" for code, label, grade in skills)
    transcript = "\n".join(f"{m['role'].upper()}: {m['text']}" for m in history[-12:] if m.get("text"))
    text = (f"Subject: {subject_name}." + (f" Class: {class_label}." if class_label else "") + "\n"
            f"Skills (code | grade | name):\n{lines}\n\n"
            f"Conversation so far:\n{transcript or '(none)'}\n\n"
            f"Current draft (JSON):\n{json.dumps(_draft_for_prompt(drafts), ensure_ascii=False)}\n\n"
            + ("The teacher's request is handwritten in the image above; read it first.\n" if handwriting_png else "")
            + f"Teacher's new request:\n{request or '(see the handwritten note)'}")
    blocks.append({"type": "text", "text": text})
    return blocks


def _figure(spec_text: str) -> Optional[Tuple[dict, dict]]:
    """Spec de figure proposée par l'IA → (figure EN, figure AR), ou None si invalide."""
    if not spec_text or not spec_text.strip():
        return None
    try:
        spec = json.loads(spec_text)
        if not isinstance(spec, dict) or spec.get("kind") not in figure_gen.KINDS:
            return None
        if spec["kind"] == "points":
            spec["p"], spec["q"] = [int(x) for x in spec["p"]][:2], [int(x) for x in spec["q"]][:2]
            if max(abs(v) for v in spec["p"] + spec["q"]) > 6:
                return None
        for k in ("a", "b", "mark", "lo", "hi", "h", "m"):
            if k in spec and spec["kind"] in ("fraction_bar", "fraction_circle", "number_line", "clock"):
                spec[k] = int(spec[k])
        if spec["kind"] in ("fraction_bar", "fraction_circle") and not (0 <= spec["a"] <= spec["b"] <= 24 and spec["b"] >= 1):
            return None
        return figure_gen.figure_pair(spec)
    except (ValueError, TypeError, KeyError, ZeroDivisionError):
        return None


def parse(text: str) -> Tuple[str, List[dict]]:
    """Réponse de l'IA → (message, exercices au format du brouillon I3, figures générées)."""
    try:
        obj = json.loads(text)
    except json.JSONDecodeError:
        raise td.DocImportError("réponse de l'assistant illisible")
    reply = str(obj.get("reply") or "").strip()
    rows = obj.get("exercises")
    if not isinstance(rows, list):
        raise td.DocImportError("réponse de l'assistant sans liste d'exercices")
    out = []
    for i, r in enumerate(rows[:MAX_EXERCISES]):
        if not isinstance(r, dict):
            continue
        if r.get("page") == 0:
            r = dict(r, page=None)
        d = td.normalize(r, i)
        pair = _figure(str(r.get("figure") or ""))
        d["generated_figure"] = False
        if pair:   # figure dessinée par le code, texte alternatif dans chaque langue
            d["generated_figure"] = True
            d["figure_box"] = None
            d["figure"] = {"svg": pair[0]["svg"], "alt": pair[0]["alt"]}
            d["figure_alt_en"], d["figure_alt_ar"] = pair[0]["alt"], pair[1]["alt"]
        out.append(d)
    out = [d for d in out if d["stem_en"] or d["stem_ar"]]
    return reply, out
