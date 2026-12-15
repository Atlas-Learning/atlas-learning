"""Outils du connecteur d'assistants (phase J, J2) : préparer et relire des exercices.

L'assistant de l'enseignant rédige ; Atlas contrôle, enregistre un brouillon et dit ce qui ne va
pas, exercice par exercice. **Aucun appel à un modèle** : ce module n'importe ni `src/imports/ai.py`
ni `src/llm/client.py`, et s'appuie sur la chaîne du dépôt structuré (`teacher_docs`), qui ne passe
déjà par aucune IA. Atlas signale les erreurs ; il ne les corrige pas.

Ce que voit l'assistant : les classes de l'enseignant (nom, niveau, matière), les compétences d'une
matière, et les brouillons qu'il a lui-même déposés. Jamais un élève, un effectif, une réponse.

Les messages renvoyés sont en anglais : ils sont lus par un assistant, pas affichés dans Atlas.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import uuid
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from src.api import doc_import_service as dis
from src.audit import log_action
from src.db import active
from src.imports import teacher_docs as td
from src.models.doc_import import DocImport
from src.models.measurement import School
from src.models.org import Classroom
from src.models.subject import SubjectArea
from src.rbac.connector import Connected

METHOD = "connector"                      # `doc_import.method` d'un brouillon venu d'un assistant
FORMATS = ("MCQ", "NUMERIC", "SHORT")
SCOPE = "exercises"


class ToolError(Exception):
    """Refus d'un outil, à montrer à l'assistant pour qu'il se corrige (`isError`)."""


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def _uuid(value, what: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError):
        raise ToolError(f"{what} is not a valid id. Use an id returned by list_classes or submit_draft.")


# ---------- classes et compétences ----------

def _classes(s: Session, c: Connected) -> List[Classroom]:
    """Classes de l'enseignant, dans les seules écoles où le connecteur est autorisé."""
    if not c.ctx.classroom_ids or not c.school_ids:
        return []
    # `c.school_ids` ne contient déjà que des écoles vivantes (`connector.eligibility`).
    return list(s.execute(active(Classroom).where(Classroom.id.in_(c.ctx.classroom_ids), Classroom.school_id.in_(c.school_ids))
                          .order_by(Classroom.name, Classroom.subject)).scalars())


def _class(s: Session, c: Connected, class_id) -> Classroom:
    cid = _uuid(class_id, "class_id")
    for cls in _classes(s, c):
        if cls.id == cid:
            return cls
    # Même réponse pour une classe inconnue et pour celle d'un autre : on ne confirme pas qu'elle existe.
    raise ToolError("Unknown class_id. Call list_classes to get the teacher's classes.")


def _subject_name(s: Session, code: str) -> str:
    row = s.get(SubjectArea, code)
    return row.name_en if row else code


def list_classes(s: Session, c: Connected) -> dict:
    return {"classes": [{"class_id": str(k.id), "name": k.name, "grade": k.grade, "subject": k.subject,
                         "subject_name": _subject_name(s, k.subject)} for k in _classes(s, c)]}


def list_skills(s: Session, c: Connected, class_id, all_grades: bool = False) -> dict:
    """Compétences de la matière de la classe. Par défaut, le niveau de la classe et les deux voisins."""
    cls = _class(s, c, class_id)
    rows = dis.skills(s, cls.subject)
    if cls.grade is not None and not all_grades:
        near = [r for r in rows if r[2] is not None and abs(r[2] - cls.grade) <= 1]
        rows = near or rows
    return {
        "class_id": str(cls.id), "subject": cls.subject, "subject_name": _subject_name(s, cls.subject), "grade": cls.grade,
        "skills": [{"code": code, "label": label, "grade": grade} for code, label, grade in rows],
        "exercise_format": {
            "answer_formats": list(FORMATS),
            "fields": {
                "question": "required, in English",
                "answer": "required; for MCQ it must be exactly one of the options",
                "answer_format": "MCQ, NUMERIC or SHORT",
                "options": "MCQ only: 2 to 6 strings, exactly one correct",
                "competency_code": "a code from skills; Atlas never creates a skill",
                "question_ar": "optional Arabic wording, reviewed by the teacher",
                "options_ar": "optional, same order as options",
            },
            "max_exercises": td.MAX_EXERCISES,
        },
    }


# ---------- brouillon ----------

def _raw(ex: dict) -> dict:
    """Un exercice tel que l'assistant l'envoie → clés du dépôt structuré. Rien d'autre n'est lu."""
    if not isinstance(ex, dict):
        raise ToolError("Each exercise must be an object with question, answer, answer_format.")
    return {"stem_en": ex.get("question") or ex.get("stem_en") or ex.get("stem"),
            "stem_ar": ex.get("question_ar") or ex.get("stem_ar"), "options": ex.get("options"),
            "options_ar": ex.get("options_ar"), "answer": ex.get("answer"), "answer_format": ex.get("answer_format"),
            "competency_code": ex.get("competency_code")}


_CHECK_FIELD = {"numeric_format": "answer", "answer_computed": "answer", "mcq_options": "options",
                "mcq_answer_in_options": "answer", "mcq_single_correct": "options"}
_CHECK_TEXT = {
    "numeric_format": "The answer is not a number, but answer_format is NUMERIC.",
    "answer_computed": "Atlas computes a different answer from the question ({detail}).",
    "mcq_options": "An MCQ needs at least two options.",
    "mcq_answer_in_options": "The answer must be exactly one of the options.",
    "mcq_single_correct": "Exactly one option must be correct ({detail}).",
}


def _errors(d: dict) -> List[dict]:
    """Ce qui empêche de publier l'exercice, champ par champ."""
    out: List[dict] = []
    if not d.get("stem_en"):
        out.append({"field": "question", "code": "required", "message": "The question text is missing."})
    if not d.get("answer"):
        out.append({"field": "answer", "code": "required", "message": "The answer is missing."})
    for ch in d.get("checks") or []:
        if ch.get("status") != "fail" or ch.get("key") == "required":
            continue
        key = str(ch.get("key"))
        out.append({"field": _CHECK_FIELD.get(key, "exercise"), "code": key,
                    "message": _CHECK_TEXT.get(key, key).format(detail=ch.get("detail") or "")})
    if not d.get("competency_code"):
        hint = d.get("skill_hint")
        out.append({"field": "competency_code", "code": "unknown_skill" if hint else "unmapped",
                    "message": (f"No skill has the code {hint!r}. " if hint else "No skill matches this exercise. ")
                               + "Use a code returned by list_skills."})
    return out


def _warnings(d: dict) -> List[dict]:
    out: List[dict] = []
    dup = d.get("duplicate_of")
    if dup:
        where = "an exercise already in the school's bank" if dup.get("kind") == "item" else f"exercise {dup.get('key')} of this draft"
        out.append({"field": "question", "code": "duplicate",
                    "message": f"Same as {where}. It is left out unless the teacher ticks it in Atlas."})
    hint = d.get("skill_hint")
    if hint and d.get("competency_code") and d.get("mapping") == "matched":
        out.append({"field": "competency_code", "code": "skill_guessed",
                    "message": f"No skill has the code {hint!r}; Atlas matched {d['competency_code']} from the wording. Check it."})
    if not d.get("stem_ar"):
        out.append({"field": "question_ar", "code": "arabic_missing",
                    "message": "No Arabic wording. Students who read in Arabic will see the English text."})
    return out


def _exercise(d: dict) -> dict:
    errors = _errors(d)
    return {"key": d["key"], "question": d.get("stem_en") or "", "question_ar": d.get("stem_ar") or "",
            "answer": d.get("answer") or "", "answer_format": d.get("answer_format"), "options": d.get("options") or [],
            "options_ar": d.get("options_ar") or [], "competency_code": d.get("competency_code") or "",
            "included": bool(d.get("include")), "ready": bool(d.get("include")) and not errors,
            "errors": errors, "warnings": _warnings(d)}


def view(imp: DocImport) -> dict:
    exercises = [_exercise(d) for d in (imp.draft or [])]
    return {
        "draft_id": str(imp.id), "title": imp.filename, "subject": imp.subject, "status": imp.status,
        "review_url": f"{_web_base()}/teacher/imports/{imp.id}",
        "summary": {"total": len(exercises), "ready": sum(1 for e in exercises if e["ready"]),
                    "with_errors": sum(1 for e in exercises if e["errors"]),
                    "left_out": sum(1 for e in exercises if not e["included"])},
        "exercises": exercises,
        "next": ("Fix the exercises that have errors with update_draft. The teacher reviews the draft in Atlas "
                 "(review_url); nothing reaches students until the teacher confirms there."
                 if imp.status == "ready" else "This draft is closed: it was published or discarded in Atlas."),
    }


def submit_draft(s: Session, c: Connected, class_id, title, exercises) -> dict:
    cls = _class(s, c, class_id)
    if not isinstance(exercises, list) or not exercises:
        raise ToolError("exercises must be a non-empty list.")
    if len(exercises) > td.MAX_EXERCISES:
        raise ToolError(f"At most {td.MAX_EXERCISES} exercises per draft.")
    skills = dis.skills(s, cls.subject)
    if not skills:
        raise ToolError("This subject has no skills in Atlas yet, so exercises cannot be attached to it.")
    name = " ".join(str(title or "").split())[:160] or "Exercises from my assistant"
    drafts = [td.normalize(_raw(ex), i) for i, ex in enumerate(exercises)]
    td.map_competencies(drafts, skills)
    school = s.get(School, cls.school_id)
    td.mark_duplicates(drafts, dis._existing(s, school.organization_id))
    td.run_checks(drafts, cls.subject)
    body = json.dumps(exercises, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")
    imp = DocImport(organization_id=school.organization_id, school_id=school.id, uploaded_by=c.user.id, subject=cls.subject,
                    filename=name, mime="application/json", sha256=hashlib.sha256(body).hexdigest(), size=len(body),
                    method=METHOD, status="ready", draft=drafts)
    s.add(imp)
    s.flush()
    log_action(s, action="doc_import.connector", school_id=school.id, user_id=c.user.id, resource_type="doc_import",
               resource_id=imp.id, details={"client": c.client.name, "subject": cls.subject, **td.summary(drafts)})
    s.commit()
    return view(imp)


# ---------- mode sans connecteur (J5) : une consigne à copier, une réponse à coller ----------

PASTED = "pasted"                         # `doc_import.method` d'un brouillon collé depuis un assistant


def brief(s: Session, subject: str, grades: List[int]) -> str:
    """Consigne à coller dans n'importe quel assistant : le format attendu et les compétences de la
    matière (niveaux de l'enseignant et leurs voisins). Aucune donnée d'élève, aucun nom d'école."""
    rows = dis.skills(s, subject)
    if grades:
        near = [r for r in rows if r[2] is not None and any(abs(r[2] - g) <= 1 for g in grades)]
        rows = near or rows
    skills = "\n".join(f"- {code} — {label} (grade {grade})" for code, label, grade in rows)
    return (
        "You are helping a teacher write exercises for Atlas Learning.\n"
        f"Subject: {_subject_name(s, subject)}." + (f" Grade: {', '.join(str(g) for g in sorted(set(grades)))}." if grades else "") + "\n\n"
        "First ask me what the exercises should be about and how many I want, unless I have already told you. "
        "If I give you a document, write the exercises from it.\n\n"
        "Then answer with ONLY a JSON array, in a code block, and nothing else. Each exercise is an object:\n"
        '{"question": "…", "answer": "…", "answer_format": "MCQ" | "NUMERIC" | "SHORT", '
        '"options": ["…", "…"], "competency_code": "…", "question_ar": "…", "options_ar": ["…"]}\n\n'
        "Rules:\n"
        "- question: in English, complete and unambiguous.\n"
        "- answer: the correct answer. For MCQ it must be exactly one of the options. Check it twice.\n"
        "- options: MCQ only, 2 to 6, exactly one correct. Leave it out for NUMERIC and SHORT.\n"
        "- competency_code: one of the codes below, copied exactly. Do not invent a code.\n"
        "- question_ar, options_ar: optional Arabic wording, same order as options.\n"
        f"- At most {td.MAX_EXERCISES} exercises. No student names, no personal data.\n\n"
        "Skills (code — label):\n" + skills + "\n"
    )


def parse_pasted(text: str) -> List[dict]:
    """Extrait la liste d'exercices de la réponse d'un assistant : un tableau JSON, seul, dans un bloc
    de code ou entouré de phrases. Rien n'est interprété au-delà du JSON."""
    raw = (text or "").strip()
    if not raw:
        raise ToolError("empty")
    candidates = [m.group(1) for m in re.finditer(r"```(?:json)?\s*(.*?)```", raw, re.S)] + [raw]
    for chunk in candidates:
        for open_, close in (("[", "]"), ("{", "}")):
            i, j = chunk.find(open_), chunk.rfind(close)
            if i < 0 or j <= i:
                continue
            try:
                data = json.loads(chunk[i:j + 1])
            except ValueError:
                continue
            if isinstance(data, dict):
                data = data.get("exercises")
            if isinstance(data, list) and data and all(isinstance(x, dict) for x in data):
                return data
    raise ToolError("not_json")


def paste_draft(s: Session, ctx, school: School, subject: str, title, text: str) -> DocImport:
    """Brouillon à partir de la réponse collée : mêmes contrôles que le dépôt d'un assistant connecté."""
    exercises = parse_pasted(text)
    if len(exercises) > td.MAX_EXERCISES:
        raise ToolError("too_many")
    skills = dis.skills(s, subject)
    if not skills:
        raise ToolError("no_skills")
    drafts = [td.normalize(_raw(ex), i) for i, ex in enumerate(exercises)]
    td.map_competencies(drafts, skills)
    td.mark_duplicates(drafts, dis._existing(s, school.organization_id))
    td.run_checks(drafts, subject)
    body = json.dumps(exercises, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")
    name = " ".join(str(title or "").split())[:160] or "Exercises from my assistant"
    imp = DocImport(organization_id=school.organization_id, school_id=school.id, uploaded_by=ctx.user_id, subject=subject,
                    filename=name, mime="application/json", sha256=hashlib.sha256(body).hexdigest(), size=len(body),
                    method=PASTED, status="ready", draft=drafts)
    s.add(imp)
    s.flush()
    log_action(s, action="doc_import.pasted", school_id=school.id, user_id=ctx.user_id, resource_type="doc_import",
               resource_id=imp.id, details={"subject": subject, **td.summary(drafts)})
    s.commit()
    return imp


def _draft(s: Session, c: Connected, draft_id) -> DocImport:
    """Un brouillon déposé par un assistant, pour cet enseignant, dans une école où le connecteur est
    autorisé. Les autres dépôts de l'enseignant (photos, fichiers) ne sont pas exposés."""
    imp = s.get(DocImport, _uuid(draft_id, "draft_id"))
    if imp is None or imp.uploaded_by != c.user.id or imp.method != METHOD or imp.school_id not in c.school_ids:
        raise ToolError("Unknown draft_id. Use the draft_id returned by submit_draft.")
    return imp


def get_draft(s: Session, c: Connected, draft_id) -> dict:
    return view(_draft(s, c, draft_id))


_CHANGE_KEYS = {"question": "stem_en", "question_ar": "stem_ar", "options": "options", "options_ar": "options_ar",
                "answer": "answer", "answer_format": "answer_format", "competency_code": "competency_code",
                "included": "include"}


def update_draft(s: Session, c: Connected, draft_id, changes) -> dict:
    imp = _draft(s, c, draft_id)
    if imp.status != "ready":
        raise ToolError("This draft is closed: it was published or discarded in Atlas. Submit a new draft.")
    if not isinstance(changes, list) or not changes:
        raise ToolError("changes must be a non-empty list of {key, …fields to change}.")
    keys = {d["key"] for d in (imp.draft or [])}
    codes = {code for code, _l, _g in dis.skills(s, imp.subject)}
    out: List[Dict[str, object]] = []
    for ch in changes:
        if not isinstance(ch, dict) or ch.get("key") not in keys:
            raise ToolError(f"Unknown exercise key {ch.get('key') if isinstance(ch, dict) else ch!r}. Keys are in get_draft.")
        unknown = set(ch) - set(_CHANGE_KEYS) - {"key"}
        if unknown:
            raise ToolError(f"Unknown field(s) {sorted(unknown)}. Allowed: {sorted(_CHANGE_KEYS)}.")
        row: Dict[str, object] = {"key": ch["key"]}
        for k, v in ch.items():
            if k == "key":
                continue
            if k == "competency_code" and str(v or "").strip() and str(v).strip() not in codes:
                raise ToolError(f"No skill has the code {v!r}. Use a code returned by list_skills; Atlas never creates a skill.")
            if k == "answer_format" and str(v or "").upper() not in FORMATS:
                raise ToolError("answer_format must be MCQ, NUMERIC or SHORT.")
            if k in ("options", "options_ar") and v is not None and not isinstance(v, list):
                raise ToolError(f"{k} must be a list of strings.")
            row[_CHANGE_KEYS[k]] = v
        out.append(row)
    try:
        dis.update(s, c.ctx, imp, out)
    except dis.DocImportServiceError:
        s.rollback()
        raise ToolError("The draft could not be updated. Read it again with get_draft and retry.")
    log_action(s, action="doc_import.connector_update", school_id=imp.school_id, user_id=c.user.id, resource_type="doc_import",
               resource_id=imp.id, details={"client": c.client.name, "changed": len(out)})
    s.commit()
    return view(imp)
