"""F6 · Exercices hors maths — couverture, question écrite par le staff Atlas, propositions IA.

Les maths gardent leurs gabarits déterministes (`src/items/deterministic.py`) : on n'écrit pas
de question de maths à la main ici. Pour les autres matières, une question est :
- écrite par le staff Atlas (origine `authored`), ou
- proposée par l'IA pour une compétence existante (origine `ai_proposed`), HORS runtime : l'IA
  ne reçoit que la compétence (code, libellés, niveau) et les énoncés déjà en banque.
Dans les deux cas elle entre au statut `ai_generated` et suit la machine à états (invariant 6).
Règle des quatre yeux : l'auteur d'une question ne peut pas l'approuver lui-même.
"""
from __future__ import annotations

import uuid
from typing import Dict, List

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.imports import ai as ai_mod
from src.imports.usage import Usage
from src.imports.parse import ImportFormatError, normalize, validate
from src.models.base import AnswerFormat, ItemOrigin, ItemStatus
from src.models.competency import Competency
from src.models.item import Item
from src.models.subject import all_subjects, subject_names

# Matières dotées de générateurs déterministes : pas d'écriture manuelle ni de proposition IA.
TEMPLATE_SUBJECTS = frozenset({"MATH"})
IN_REVIEW = (ItemStatus.AI_GENERATED, ItemStatus.HUMAN_REVIEWED, ItemStatus.LINGUIST_VALIDATED)
MAX_PROPOSE = 5


class QuestionError(ValueError):
    pass


def subjects(s: Session) -> List[dict]:
    counts = dict(s.execute(select(Competency.subject, func.count()).group_by(Competency.subject)).all())
    return [{"code": c, "name_en": en, "name_ar": ar, "n_skills": counts.get(c, 0)}
            for c, en, ar in all_subjects(s) if c not in TEMPLATE_SUBJECTS]


def _subject(s: Session, code: str) -> dict:
    names = subject_names(s, code)
    if names is None:
        raise QuestionError("matière inconnue")
    if code in TEMPLATE_SUBJECTS:
        raise QuestionError("les maths gardent leurs gabarits déterministes")
    return {"code": code, **names}


def coverage(s: Session, subject: str) -> dict:
    subj = _subject(s, subject)
    comps = s.execute(select(Competency).where(Competency.subject == subject, Competency.deleted_at.is_(None))
                      .order_by(Competency.grade, Competency.code)).scalars().all()
    by: Dict[uuid.UUID, Dict[str, int]] = {c.id: {"active": 0, "in_review": 0, "quarantined": 0} for c in comps}
    if comps:
        rows = s.execute(select(Item.competency_id, Item.status, func.count())
                         .where(Item.competency_id.in_(list(by)), Item.deleted_at.is_(None))
                         .group_by(Item.competency_id, Item.status)).all()
        for cid, status, n in rows:
            if status == ItemStatus.ACTIVE:
                by[cid]["active"] += n
            elif status in IN_REVIEW:
                by[cid]["in_review"] += n
            elif status == ItemStatus.QUARANTINED:
                by[cid]["quarantined"] += n
    return {"subject": subj, "ai_available": ai_mod.available(s), "skills": [
        {"id": str(c.id), "code": c.code, "label_en": c.label_en, "label_ar": c.label_ar, "grade": c.grade, **by[c.id]}
        for c in comps]}


def _competency(s: Session, competency_id: uuid.UUID) -> Competency:
    comp = s.get(Competency, competency_id)
    if comp is None or comp.deleted_at is not None:
        raise QuestionError("compétence introuvable")
    _subject(s, comp.subject or "MATH")
    return comp


def _check(comp: Competency, raw_items: List[dict]) -> List[dict]:
    """Normalise et valide des questions avec les mêmes règles que l'import (F5)."""
    try:
        items = normalize({"competencies": [], "items": raw_items})["items"]
    except ImportFormatError as e:
        raise QuestionError(str(e))
    for it in items:
        it["competency"] = comp.code
    issues = [i for i in validate({"competencies": [], "prerequisites": [], "items": items},
                                  existing_codes=set(), subject_codes={comp.code}) if i["level"] == "error"]
    if issues:
        raise QuestionError("; ".join(f"{i['where']} : {i['message']}" for i in issues[:5]))
    return items


def _item(comp: Competency, it: dict, origin: ItemOrigin, provenance: dict) -> Item:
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
    return Item(competency_id=comp.id, content_en=content_en, content_ar=content_ar, answer_format=fmt,
                difficulty_prior=comp.difficulty_prior, status=ItemStatus.AI_GENERATED, origin=origin,
                ar_validated=False, provenance=provenance)


def create(s: Session, *, competency_id: uuid.UUID, data: dict, actor: uuid.UUID) -> Item:
    comp = _competency(s, competency_id)
    (it,) = _check(comp, [data])
    item = _item(comp, it, ItemOrigin.AUTHORED, {"author_id": str(actor), "source": "atlas_staff"})
    s.add(item)
    s.flush()
    log_action(s, action="atlas.question_create", user_id=actor, resource_type="item", resource_id=item.id,
               details={"competency": comp.code})
    return item


def propose(s: Session, *, competency_id: uuid.UUID, n: int, actor: uuid.UUID) -> List[Item]:
    comp = _competency(s, competency_id)
    if not ai_mod.available(s):
        raise QuestionError("IA non configurée sur ce serveur (ANTHROPIC_API_KEY)")
    n = max(1, min(int(n), MAX_PROPOSE))
    existing = [(c or {}).get("stem", "") for (c,) in s.execute(
        select(Item.content_en).where(Item.competency_id == comp.id, Item.deleted_at.is_(None))).all()][:30]
    names = subject_names(s, comp.subject)
    instruction = ai_mod.propose_instruction(
        subject_name=names["name_en"], code=comp.code, label_en=comp.label_en, label_ar=comp.label_ar,
        grade=comp.grade, description=comp.description, existing=[e for e in existing if e], n=n)
    client = ai_mod.get_client(s, Usage(action="propose_questions", user_id=actor))
    raw = ai_mod.parse_output(client.propose(instruction=instruction))
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        raise ai_mod.ImportAIError("sortie de l'IA inattendue")
    try:
        items = _check(comp, raw["items"][:n])
    except QuestionError as e:
        raise ai_mod.ImportAIError(f"questions proposées invalides : {e}")
    out = []
    model = getattr(client, "model", None)
    for it in items:
        item = _item(comp, it, ItemOrigin.AI_PROPOSED, {"ai_model": model, "requested_by": str(actor)})
        s.add(item)
        out.append(item)
    s.flush()
    log_action(s, action="atlas.question_propose", user_id=actor, resource_type="competency",
               resource_id=comp.id, details={"competency": comp.code, "n": len(out), "ai_model": model})
    return out


def author_of(item: Item) -> str:
    return str((item.provenance or {}).get("author_id") or "")
