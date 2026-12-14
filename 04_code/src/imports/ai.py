"""F5 · Extraction d'un programme depuis un document, par l'IA (Claude), HORS runtime élève.

Invariant 2 : l'IA ne voit JAMAIS de donnée d'élève. Elle ne reçoit que le document importé
par le super admin (PDF, Word, texte) et le nom de la matière ; elle PROPOSE un brouillon
(compétences, prérequis, questions) qui passe par la revue humaine, puis linguistique, avant
toute mesure. Les questions publiées entrent au statut `ai_generated` (invariant 6).

Activation : clé saisie et vérifiée par le super admin dans l'interface (`/super/ai`, chiffrée
en base, `src/imports/credentials.py`), ou à défaut `ANTHROPIC_API_KEY` dans l'environnement.
Modèle : celui choisi avec la clé, sinon `ATLAS_IMPORT_MODEL`, sinon `claude-opus-5-5`. Le SDK
`anthropic` est importé paresseusement : la CI (Python 3.9) et les tests tournent sans lui.
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import zipfile
from typing import List, Optional, Protocol

DEFAULT_MODEL = "claude-opus-5-5"
MAX_DOCUMENT_BYTES = 20 * 1024 * 1024
DOCUMENT_TYPES = (".pdf", ".docx", ".txt", ".md")


class ImportAIError(RuntimeError):
    """L'IA n'a pas pu produire de brouillon (refus, sortie tronquée, JSON illisible).

    `kind` dit pourquoi, pour la mesure des appels (K0) : `empty` (réponse vide), `refused`,
    `truncated`, sinon None."""

    def __init__(self, message: str = "", kind: Optional[str] = None):
        super().__init__(message)
        self.kind = kind


def usage_of(msg) -> dict:
    """Tokens et modèle servi d'une réponse d'Anthropic (K0). Aucun contenu."""
    u = getattr(msg, "usage", None)
    return {
        "model": getattr(msg, "model", None),
        "input_tokens": getattr(u, "input_tokens", None),
        "output_tokens": getattr(u, "output_tokens", None),
        "cache_read_tokens": getattr(u, "cache_read_input_tokens", None),
        "cache_write_tokens": getattr(u, "cache_creation_input_tokens", None),
    }


def model_name(s=None) -> str:
    from src.imports import credentials
    r = credentials.resolve(s)
    return (r.model if r and r.model else None) or os.environ.get("ATLAS_IMPORT_MODEL") or DEFAULT_MODEL


# ---------- Document → bloc de contenu ----------

def _docx_text(data: bytes) -> str:
    """Texte d'un .docx avec la bibliothèque standard (paragraphes de word/document.xml)."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            xml = z.read("word/document.xml").decode("utf-8")
    except (zipfile.BadZipFile, KeyError):
        raise ImportAIError("fichier Word illisible")
    paras = re.split(r"</w:p>", xml)
    out = []
    for p in paras:
        runs = re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", p)
        line = "".join(runs).strip()
        if line:
            out.append(line)
    import html
    return html.unescape("\n".join(out))


def document_block(filename: str, data: bytes) -> dict:
    """Bloc `content` de l'API : PDF envoyé tel quel (base64), Word et texte en texte brut."""
    name = (filename or "").lower()
    if len(data) > MAX_DOCUMENT_BYTES:
        raise ImportAIError("document trop lourd (20 Mo au plus)")
    if name.endswith(".pdf"):
        return {"type": "document",
                "source": {"type": "base64", "media_type": "application/pdf",
                           "data": base64.standard_b64encode(data).decode("ascii")}}
    if name.endswith(".docx"):
        text = _docx_text(data)
    elif name.endswith((".txt", ".md")):
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ImportAIError("le texte doit être en UTF-8")
    else:
        raise ImportAIError("document non pris en charge : PDF, Word (.docx) ou texte")
    if not text.strip():
        raise ImportAIError("document vide")
    return {"type": "document", "source": {"type": "text", "media_type": "text/plain", "data": text},
            "title": filename}


# ---------- Consigne et schéma de sortie ----------

SYSTEM = """You turn a school curriculum document into a draft skill graph for Atlas Learning, \
an adaptive assessment product for K-12 schools in the Gulf, taught in English and Arabic.

The draft is reviewed by Atlas's pedagogical team, then by an Arabic linguist, before any \
student sees it. Propose only what the document supports; do not invent topics it does not cover.

Skills
- One skill per assessable learning objective, small enough to test with a few questions.
- `code`: SUBJECT.G<grade>.<STRAND>.<SHORT_NAME>, uppercase, using the subject code given.
- `label_en`: short plain-English skill name. `label_ar`: the same in Modern Standard Arabic.
- `grade`: the school grade (0 to 12) where the document places the skill.
- `description`: one sentence from the document, or an empty string.

Prerequisites
- `source` must be mastered before `target`. HARD when the target cannot be learnt without it, \
SOFT when it only helps. `strength` between 0.3 and 0.9. No loops.

Questions
- Up to 3 per skill, checkable without a teacher: MCQ (4 options, one correct), NUMERIC or SHORT.
- `answer` is the exact correct option text for MCQ. Write `stem_ar` and `options_ar` in Modern \
Standard Arabic with Western digits (0-9). Use empty arrays for options when not MCQ.

Write all numbers with Western digits."""


def output_schema() -> dict:
    s = {"type": "string"}
    arr = {"type": "array", "items": s}
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["competencies", "prerequisites", "items"],
        "properties": {
            "competencies": {"type": "array", "items": {
                "type": "object", "additionalProperties": False,
                "required": ["code", "label_en", "label_ar", "grade", "description"],
                "properties": {"code": s, "label_en": s, "label_ar": s, "grade": {"type": "integer"},
                               "description": s}}},
            "prerequisites": {"type": "array", "items": {
                "type": "object", "additionalProperties": False,
                "required": ["source", "target", "type", "strength"],
                "properties": {"source": s, "target": s, "type": {"type": "string", "enum": ["HARD", "SOFT"]},
                               "strength": {"type": "number"}}}},
            "items": {"type": "array", "items": {
                "type": "object", "additionalProperties": False,
                "required": ["competency", "answer_format", "stem_en", "stem_ar", "options", "options_ar", "answer"],
                "properties": {"competency": s, "answer_format": {"type": "string", "enum": ["MCQ", "NUMERIC", "SHORT"]},
                               "stem_en": s, "stem_ar": s, "options": arr, "options_ar": arr, "answer": s}}},
        },
    }


def user_instruction(subject_code: str, subject_name: str) -> str:
    return (f"Subject code: {subject_code}\nSubject name: {subject_name}\n\n"
            "Read the attached curriculum document and return the draft skill graph.")


# ---------- Clients ----------

# ---------- F6 : questions pour une compétence existante ----------

PROPOSE_SYSTEM = """You write assessment questions for Atlas Learning, an adaptive assessment \
product for K-12 schools in the Gulf, taught in English and Arabic.

Each question tests exactly the skill given, at the grade given, and can be checked without a \
teacher: MCQ (4 options, one correct, plausible wrong options), NUMERIC or SHORT (one-word or \
one-number answer). Do not repeat the existing questions listed. `answer` is the exact text of \
the correct option for MCQ. Write `stem_ar` and `options_ar` in Modern Standard Arabic with \
Western digits (0-9); use empty arrays for options when not MCQ. The questions are reviewed by \
Atlas's pedagogical team and an Arabic linguist before any student sees them."""


def propose_schema() -> dict:
    item = output_schema()["properties"]["items"]
    return {"type": "object", "additionalProperties": False, "required": ["items"],
            "properties": {"items": item}}


def propose_instruction(*, subject_name: str, code: str, label_en: str, label_ar: str, grade: int,
                        description: Optional[str], existing: List[str], n: int) -> str:
    lines = [f"Subject: {subject_name}", f"Skill code: {code}", f"Skill: {label_en}",
             f"Skill (Arabic): {label_ar}", f"Grade: {grade}"]
    if description:
        lines.append(f"Description: {description}")
    lines.append(f"Number of questions: {n}")
    lines.append("Existing questions:" + ("".join(f"\n- {e}" for e in existing) if existing else " none"))
    lines.append(f"Use `{code}` as `competency` for every question.")
    return "\n".join(lines)


class ImportClient(Protocol):
    model: str

    def extract(self, *, subject_code: str, subject_name: str, document: dict) -> str:
        """Renvoie la chaîne JSON du brouillon (forme `output_schema`)."""
        ...

    def propose(self, *, instruction: str) -> str:
        """F6 : renvoie la chaîne JSON `{"items": [...]}` (forme `propose_schema`)."""
        ...


class AnthropicImportClient:
    """Appel réel à Claude : sortie JSON imposée par schéma, réflexion adaptative, streaming
    (sorties longues), repli serveur en cas de refus (`fallbacks: "default"`)."""

    def __init__(self, *, api_key: str, model: Optional[str] = None):
        import anthropic  # import paresseux : absent en CI (Python 3.9)

        self.model = model or os.environ.get("ATLAS_IMPORT_MODEL") or DEFAULT_MODEL
        self._client = anthropic.Anthropic(api_key=api_key, timeout=900.0)
        self.last_usage: Optional[dict] = None     # K0 : tokens du dernier appel, lus par le compteur

    def extract(self, *, subject_code: str, subject_name: str, document: dict) -> str:
        with self._client.beta.messages.stream(
            model=self.model,
            max_tokens=64000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=SYSTEM,
            thinking={"type": "adaptive"},
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": output_schema()}},
            messages=[{"role": "user", "content": [document,
                                                   {"type": "text", "text": user_instruction(subject_code, subject_name)}]}],
        ) as stream:
            msg = stream.get_final_message()
        self.last_usage = usage_of(msg)
        if msg.stop_reason == "max_tokens":
            raise ImportAIError("document trop long pour un seul import : découpez-le par niveau", "truncated")
        return _text_of(msg)

    def review(self, *, system: str, instruction: str, schema: dict) -> str:
        """Évaluation de questions déjà écrites (banques de matières) : jamais de donnée d'élève."""
        with self._client.beta.messages.stream(
            model=self.model,
            max_tokens=32000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=system,
            thinking={"type": "adaptive"},
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": schema}},
            messages=[{"role": "user", "content": instruction}],
        ) as stream:
            msg = stream.get_final_message()
        self.last_usage = usage_of(msg)
        return _text_of(msg)

    def structured(self, *, system: str, content: list, schema: dict, max_tokens: int = 32000) -> str:
        """Phase I (I3) : lecture d'un document d'enseignant (images, PDF, texte) → JSON imposé."""
        with self._client.beta.messages.stream(
            model=self.model,
            max_tokens=max_tokens,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=system,
            thinking={"type": "adaptive"},
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": schema}},
            messages=[{"role": "user", "content": content}],
        ) as stream:
            msg = stream.get_final_message()
        self.last_usage = usage_of(msg)
        return _text_of(msg)

    def propose(self, *, instruction: str) -> str:
        with self._client.beta.messages.stream(
            model=self.model,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=PROPOSE_SYSTEM,
            thinking={"type": "adaptive"},
            output_config={"effort": "high", "format": {"type": "json_schema", "schema": propose_schema()}},
            messages=[{"role": "user", "content": instruction}],
        ) as stream:
            msg = stream.get_final_message()
        self.last_usage = usage_of(msg)
        return _text_of(msg)


def _text_of(msg) -> str:
    if msg.stop_reason == "refusal":
        raise ImportAIError("l'IA a refusé la demande", "refused")
    if msg.stop_reason == "max_tokens":
        raise ImportAIError("réponse de l'IA tronquée", "truncated")
    text = "".join(b.text for b in msg.content if getattr(b, "type", None) == "text")
    if not text.strip():
        raise ImportAIError("réponse vide de l'IA", "empty")
    return text


class FakeImportClient:
    """Réponse pré-enregistrée ; garde les appels pour que les tests vérifient ce qui part."""

    model = "fake-import-model"
    provider = "fake"                      # K0 : la mesure distingue l'IA simulée de l'IA réelle

    def __init__(self, response: str):
        self._response = response
        self.calls: List[dict] = []

    def extract(self, *, subject_code: str, subject_name: str, document: dict) -> str:
        self.calls.append({"subject_code": subject_code, "subject_name": subject_name, "document": document})
        return self._response

    def propose(self, *, instruction: str) -> str:
        self.calls.append({"instruction": instruction})
        return self._response

    def review(self, *, system: str, instruction: str, schema: dict) -> str:
        self.calls.append({"system": system, "instruction": instruction})
        return self._response

    def structured(self, *, system: str, content: list, schema: dict, max_tokens: int = 32000) -> str:
        self.calls.append({"system": system, "content": content})
        return self._response


class DevFakeClient(FakeImportClient):
    """IA SIMULÉE pour le parcours navigateur (phase I) : seulement si `ATLAS_FAKE_AI=1` ET
    `OIDC_DEV_LOGIN=1` (jamais en production). Réponses fixes, sans appel réseau."""

    model = "dev-fake"

    def __init__(self):
        super().__init__("{}")

    def structured(self, *, system: str, content: list, schema: dict, max_tokens: int = 32000) -> str:
        self.calls.append({"system": system})
        ex = {"stem_en": "What fraction of the bar is shaded?", "stem_ar": "ما الكسر المظلل من الشريط؟",
              "options": ["3/4", "1/4", "4/3"], "options_ar": ["3/4", "1/4", "4/3"], "answer": "3/4",
              "answer_format": "MCQ", "competency_code": "MATH.G3.NF.EQUIVALENCE_VISUAL",
              "figure": '{"kind": "fraction_bar", "a": 3, "b": 4}', "figure_box": [], "figure_alt_en": "",
              "figure_alt_ar": ""}
        ex2 = dict(ex, stem_en="What is 3/4 of 8?", stem_ar="ما 3/4 العدد 8؟", options=["6", "4", "2"],
                   options_ar=["6", "4", "2"], answer="6", figure="")
        if "reply" in (schema.get("properties") or {}):
            return json.dumps({"reply": "(demo) Here are two questions. Tell me what to change.", "exercises": [ex, ex2]})
        # lecture de document : une figure à découper au milieu de la page 2 (photo : la seule page)
        return json.dumps({"exercises": [dict(ex, source_language="en", page=2, figure="",
                                              figure_box=[0.25, 0.375, 0.5, 0.25],
                                              figure_alt_en="Shape from the worksheet",
                                              figure_alt_ar="شكل من ورقة العمل")]})


def _dev_fake() -> bool:
    return os.environ.get("ATLAS_FAKE_AI") == "1" and os.environ.get("OIDC_DEV_LOGIN") == "1"


_override: Optional[ImportClient] = None


def set_client(client: Optional[ImportClient]) -> None:
    """Tests : injecter un faux client (None pour revenir au client réel)."""
    global _override
    _override = client


def get_client(s=None, usage=None) -> ImportClient:
    """Client d'IA, toujours enveloppé par le compteur (K0) : chaque appel laisse une ligne
    `ai_call`. `usage` (`src.imports.usage.Usage`) dit quelle action, qui et quelle école."""
    from src.imports.usage import metered
    return metered(_raw_client(s), s, usage)


def _raw_client(s=None) -> ImportClient:
    if _override is not None:
        return _override
    if _dev_fake():
        return DevFakeClient()
    from src.imports import credentials
    r = credentials.resolve(s)
    if r is None:
        raise ImportAIError("IA non configurée sur ce serveur")
    return AnthropicImportClient(api_key=r.key, model=r.model)


def available(s=None) -> bool:
    if _override is not None or _dev_fake():
        return True
    from src.imports import credentials
    return credentials.resolve(s) is not None


def parse_output(text: str) -> dict:
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        raise ImportAIError("sortie de l'IA illisible")
    return data
