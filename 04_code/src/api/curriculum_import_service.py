"""F5 · Import de programmes — brouillon, revue, publication (super admin seulement, Q22).

Rien n'entre dans le graphe ni dans la banque avant `publish` :
- compétences → `competency` (statut actif, matière de l'import) ;
- prérequis → `competency_prerequisite` (poids « expert ») ;
- questions → `item` au statut `ai_generated`, origine `import` : elles attendent la revue
  humaine puis linguistique dans la file de revue (invariant 6), comme toute question.
"""
from __future__ import annotations

import uuid
from typing import List, Optional, Set, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.imports import ai as ai_mod
from src.imports.usage import Usage
from src.imports.parse import ImportFormatError, counts, normalize, parse_file, validate
from src.models.base import (
    AnswerFormat, CompetencyStatus, EdgeType, ItemOrigin, ItemStatus, WeightSource, utcnow,
)
from src.models.competency import Competency, CompetencyPrerequisite
from src.models.curriculum_import import CurriculumImport
from src.models.item import Item
from src.models.subject import subject_names


class ImportError_(ValueError):
    """Refus métier (matière inconnue, brouillon publié, erreurs bloquantes…)."""


def _subject(s: Session, code: str) -> dict:
    names = subject_names(s, code)
    if names is None:
        raise ImportError_("matière inconnue")
    return {"code": code, **names}


def _graph_context(s: Session, subject: str) -> Tuple[Set[str], Set[str], List[Tuple[str, str]]]:
    rows = s.execute(select(Competency.id, Competency.code, Competency.subject)).all()
    code_of = {r.id: r.code for r in rows}
    all_codes = {r.code for r in rows}
    subj = {r.code for r in rows if r.subject == subject}
    edges = [(code_of[a], code_of[b]) for a, b in s.execute(
        select(CompetencyPrerequisite.source_id, CompetencyPrerequisite.target_id)).all()
        if a in code_of and b in code_of and code_of[a] in subj and code_of[b] in subj]
    return all_codes, subj, edges


def issues_of(s: Session, imp: CurriculumImport) -> List[dict]:
    all_codes, subj, edges = _graph_context(s, imp.subject)
    return validate(imp.payload or {}, existing_codes=all_codes, subject_codes=subj, existing_edges=edges)


def view(s: Session, imp: CurriculumImport, *, with_payload: bool = True) -> dict:
    issues = issues_of(s, imp) if imp.status == "draft" else []
    n_err = sum(1 for i in issues if i["level"] == "error")
    out = {
        "id": str(imp.id), "subject": _subject(s, imp.subject), "source": imp.source,
        "filename": imp.filename, "status": imp.status, "ai_model": imp.ai_model,
        "created_at": imp.created_at.isoformat() if imp.created_at else None,
        "published_at": imp.published_at.isoformat() if imp.published_at else None,
        "counts": counts(imp.payload or {}), "summary": imp.summary,
        "n_errors": n_err, "n_warnings": len(issues) - n_err,
        "can_publish": imp.status == "draft" and n_err == 0,
    }
    if with_payload:
        out["payload"] = imp.payload
        out["issues"] = issues
    return out


def list_imports(s: Session) -> List[dict]:
    rows = s.execute(select(CurriculumImport).order_by(CurriculumImport.created_at.desc())).scalars().all()
    return [view(s, r, with_payload=False) for r in rows]


def _create(s: Session, *, subject: str, source: str, filename: str, payload: dict,
            actor: uuid.UUID, ai_model: Optional[str] = None) -> CurriculumImport:
    imp = CurriculumImport(subject=subject, source=source, filename=filename[:200] or "import",
                           payload=payload, ai_model=ai_model, created_by=actor, status="draft")
    s.add(imp)
    s.flush()
    log_action(s, action="super.import_create", user_id=actor, resource_type="curriculum_import",
               resource_id=imp.id, details={"subject": subject, "source": source, **counts(payload)})
    return imp


def create_from_file(s: Session, *, subject: str, filename: str, data: bytes,
                     actor: uuid.UUID) -> CurriculumImport:
    _subject(s, subject)
    try:
        payload = parse_file(filename, data)
    except ImportFormatError as e:
        raise ImportError_(str(e))
    return _create(s, subject=subject, source="file", filename=filename, payload=payload, actor=actor)


def create_from_document(s: Session, *, subject: str, filename: str, data: bytes,
                         actor: uuid.UUID) -> CurriculumImport:
    """Document → IA → brouillon. Seul le document part vers l'IA (aucune donnée d'élève)."""
    names = _subject(s, subject)
    if not ai_mod.available(s):
        raise ImportError_("IA non configurée sur ce serveur (ANTHROPIC_API_KEY)")
    block = ai_mod.document_block(filename, data)
    client = ai_mod.get_client(s, Usage(action="curriculum_import", user_id=actor))
    raw = client.extract(subject_code=subject, subject_name=names["name_en"], document=block)
    try:
        payload = normalize(ai_mod.parse_output(raw))
    except ImportFormatError as e:
        raise ai_mod.ImportAIError(f"sortie de l'IA inattendue : {e}")
    return _create(s, subject=subject, source="ai", filename=filename, payload=payload, actor=actor,
                   ai_model=getattr(client, "model", None))


def _draft(imp: CurriculumImport) -> None:
    if imp.status != "draft":
        raise ImportError_("cet import n'est plus un brouillon")


def update_payload(s: Session, imp: CurriculumImport, raw: dict, *, actor: uuid.UUID) -> None:
    _draft(imp)
    try:
        imp.payload = normalize(raw)
    except ImportFormatError as e:
        raise ImportError_(str(e))
    log_action(s, action="super.import_edit", user_id=actor, resource_type="curriculum_import",
               resource_id=imp.id, details=counts(imp.payload))


def discard(s: Session, imp: CurriculumImport, *, actor: uuid.UUID) -> None:
    _draft(imp)
    imp.status = "discarded"
    log_action(s, action="super.import_discard", user_id=actor, resource_type="curriculum_import",
               resource_id=imp.id)


def _prior(c: dict) -> float:
    if c.get("difficulty_prior") is not None:
        return float(c["difficulty_prior"])
    return 1100.0 + 100.0 * int(c.get("grade") or 0)      # même ordre de grandeur que le référentiel


def publish(s: Session, imp: CurriculumImport, *, actor: uuid.UUID) -> dict:
    _draft(imp)
    errors = [i for i in issues_of(s, imp) if i["level"] == "error"]
    if errors:
        raise ImportError_(f"{len(errors)} erreur(s) à corriger avant publication")
    p = imp.payload or {}
    by_code = {c.code: c for c in s.execute(select(Competency).where(Competency.subject == imp.subject)).scalars()}
    for c in p.get("competencies") or []:
        comp = Competency(code=c["code"], label_en=c["label_en"], label_ar=c["label_ar"],
                          description=c.get("description"), subject=imp.subject, grade=int(c["grade"]),
                          difficulty_prior=_prior(c), status=CompetencyStatus.ACTIVE)
        s.add(comp)
        by_code[comp.code] = comp
    s.flush()
    seen = set()
    n_edges = 0
    for e in p.get("prerequisites") or []:
        key = (e["source"], e["target"])
        if key in seen:
            continue
        seen.add(key)
        hard = e.get("type") == "HARD"
        s.add(CompetencyPrerequisite(
            source_id=by_code[e["source"]].id, target_id=by_code[e["target"]].id,
            edge_type=EdgeType.HARD if hard else EdgeType.SOFT,
            correlation_strength=float(e["strength"]) if e.get("strength") is not None else (0.7 if hard else 0.4),
            weight_source=WeightSource.EXPERT))
        n_edges += 1
    n_items = 0
    for it in p.get("items") or []:
        comp = by_code[it["competency"]]
        fmt = AnswerFormat(it["answer_format"])
        content_en = {"stem": it["stem_en"], "answer": it["answer"]}
        if fmt == AnswerFormat.MCQ:
            content_en["options"] = it["options"]
        content_ar = None
        if it.get("stem_ar"):
            content_ar = {"stem": it["stem_ar"]}
            if fmt == AnswerFormat.MCQ:
                oa = it.get("options_ar") or it["options"]
                content_ar["options"] = oa
                content_ar["answer"] = oa[it["options"].index(it["answer"])]
            else:
                content_ar["answer"] = it["answer"]
        s.add(Item(competency_id=comp.id, content_en=content_en, content_ar=content_ar,
                   answer_format=fmt, difficulty_prior=comp.difficulty_prior,
                   status=ItemStatus.AI_GENERATED, origin=ItemOrigin.IMPORT, ar_validated=False,
                   provenance={"import_id": str(imp.id), "source": imp.source,
                               "ai_model": imp.ai_model, "filename": imp.filename}))
        n_items += 1
    imp.status = "published"
    imp.published_at = utcnow()
    imp.summary = {"competencies": len(p.get("competencies") or []), "prerequisites": n_edges, "items": n_items}
    log_action(s, action="super.import_publish", user_id=actor, resource_type="curriculum_import",
               resource_id=imp.id, details={"subject": imp.subject, **imp.summary})
    return imp.summary
