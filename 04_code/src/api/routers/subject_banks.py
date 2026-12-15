"""Banques de matières : chargement, évaluation IA, relecture en lot, mise en mesure (2026-12-13).

Réservé au staff Atlas (relecteur de contenu, super admin) ; le chargement depuis le dépôt est
réservé au super admin. Tout changement de statut passe par la machine à états
(`review.approve`, `review.activate_with_provisional_arabic`) — jamais d'écriture directe.

- `GET  /ops/banks` : banques disponibles et état de leurs questions.
- `GET  /ops/banks/{code}` : détail par compétence, questions à corriger selon l'évaluateur IA.
- `POST /ops/banks/{code}/seed` : charger ou mettre à jour la banque depuis le dépôt.
- `POST /ops/banks/{code}/ai-review` : faire relire les questions par l'IA.
- `POST /ops/banks/{code}/approve` : relecture en lot (ai_generated → human_reviewed).
- `POST /ops/banks/{code}/activate` : mise en mesure avec arabe provisoire (human_reviewed → active).
"""
from __future__ import annotations

from collections import Counter, defaultdict
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.audit import log_action
from src.imports import ai
from src.items import review, subject_bank
from src.items.subject_seed import seed_subject
from src.models.base import ItemStatus
from src.models.competency import Competency
from src.models.item import Item
from src.rbac.authz import UserContext, can_review_items, is_super

router = APIRouter()


def _staff(ctx: UserContext) -> None:
    if not can_review_items(ctx):
        raise HTTPException(status_code=403, detail="réservé au staff Atlas (relecteur, super admin)")


def _bank_or_404(code: str) -> dict:
    try:
        return subject_bank.load_bank(code)
    except subject_bank.BankError as e:
        raise HTTPException(status_code=404, detail=str(e))


def _items(s: Session, bank: dict, codes: Optional[List[str]] = None) -> List[Item]:
    wanted = [c["code"] for c in bank["competencies"] if not codes or c["code"] in codes]
    rows = s.execute(select(Item).join(Competency, Competency.id == Item.competency_id)
                     .where(Competency.code.in_(wanted), Item.deleted_at.is_(None))).scalars().all()
    superseded = {it.supersedes_id for it in rows if it.supersedes_id}
    return [it for it in rows if it.id not in superseded and review.is_bank_item(it)]


def _verdict(it: Item) -> Optional[str]:
    return ((it.provenance or {}).get("ai_review") or {}).get("verdict")


def _summary(items: List[Item]) -> dict:
    st = Counter(it.status.value for it in items)
    return {
        "total": len(items), "by_status": dict(st),
        "ai_ok": sum(1 for it in items if _verdict(it) == "ok"),
        "ai_fix": sum(1 for it in items if _verdict(it) == "fix"),
        "ai_pending": sum(1 for it in items if _verdict(it) is None),
        "arabic_provisional": sum(1 for it in items if it.ar_provisional),
        "arabic_validated": sum(1 for it in items if it.ar_validated),
    }


@router.get("/ops/banks")
def banks_list_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    out = []
    for code in subject_bank.available_banks():
        bank = _bank_or_404(code)
        out.append({"code": code, "name_en": bank["subject"]["name_en"], "name_ar": bank["subject"]["name_ar"],
                    "n_competencies": len(bank["competencies"]), "n_questions": len(subject_bank.generate(bank)),
                    **_summary(_items(s, bank))})
    return {"banks": out, "ai_available": ai.available(s), "can_seed": is_super(ctx)}


@router.get("/ops/banks/{code}")
def bank_detail_ep(code: str, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    bank = _bank_or_404(code)
    items = _items(s, bank)
    by_comp = defaultdict(list)
    for it in items:
        by_comp[it.competency_id].append(it)
    comps = {c.code: c for c in s.execute(select(Competency).where(
        Competency.code.in_([c["code"] for c in bank["competencies"]]))).scalars()}
    rows = []
    for c in sorted(bank["competencies"], key=lambda c: (c["grade"], c["domain"], c["code"])):
        db = comps.get(c["code"])
        its = by_comp.get(db.id, []) if db else []
        rows.append({"code": c["code"], "grade": c["grade"], "domain": c["domain"], "term": c.get("term"),
                     "label_en": c["label_en"], "label_ar": c["label_ar"], "loaded": db is not None,
                     "curriculum": c.get("curriculum") or {}, **_summary(its)})
    to_fix = [{"id": str(it.id), "key": it.template_key, "status": it.status.value,
               "stem_en": it.content_en.get("stem"), "answer_en": it.content_en.get("answer"),
               "stem_ar": (it.content_ar or {}).get("stem"),
               "issues": ((it.provenance or {}).get("ai_review") or {}).get("issues", [])}
              for it in items if _verdict(it) == "fix" and it.status == ItemStatus.AI_GENERATED]
    return {"code": code, "subject": bank["subject"], "competencies": rows, "to_fix": to_fix,
            "summary": _summary(items), "ai_available": ai.available(s), "can_seed": is_super(ctx),
            "expert_review": bool(bank["subject"].get("expert_review")),
            "hidden": _is_hidden(s, code)}


def _is_hidden(s: Session, code: str) -> bool:
    from src.models.subject import is_hidden
    return is_hidden(s, code)


@router.post("/ops/banks/{code}/seed")
def bank_seed_ep(code: str, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin")
    _bank_or_404(code)
    rep = seed_subject(s, code, actor=str(ctx.user_id))
    log_action(s, action="bank.seed", user_id=ctx.user_id, details={"subject": code, **rep.as_dict()})
    s.commit()
    return rep.as_dict()


class BatchIn(BaseModel):
    competency_codes: Optional[List[str]] = None
    include_unchecked: bool = False      # approuver aussi les questions que l'IA n'a pas encore relues
    limit: int = 400


@router.post("/ops/banks/{code}/ai-review")
def bank_ai_review_ep(code: str, body: BatchIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _staff(ctx)
    bank = _bank_or_404(code)
    if not ai.available(s):
        raise HTTPException(status_code=503, detail="IA non configurée : saisissez la clé dans « AI settings »")
    from src.items import ai_review
    todo = [it for it in _items(s, bank, body.competency_codes)
            if it.status == ItemStatus.AI_GENERATED and _verdict(it) is None][: max(1, body.limit)]
    try:
        counts = ai_review.review_items(s, todo, actor=ctx.user_id)
    except ai.ImportAIError as e:
        raise HTTPException(status_code=502, detail=str(e))
    log_action(s, action="bank.ai_review", user_id=ctx.user_id, details={"subject": code, **counts})
    s.commit()
    return {"reviewed": len(todo), **counts}


@router.post("/ops/banks/{code}/approve")
def bank_approve_ep(code: str, body: BatchIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Relecture humaine en lot : chaque question passe par `review.approve` (ai_generated →
    human_reviewed). Par défaut seulement celles que l'IA a jugées « ok »."""
    _staff(ctx)
    bank = _bank_or_404(code)
    # Éducation islamique (`expert_review`) : jamais d'approbation en lot, même partielle — chaque
    # question est relue une à une par une personne qualifiée (retours test 2).
    if bank["subject"].get("expert_review"):
        raise HTTPException(status_code=409, detail="banque à relecture qualifiée : pas d'approbation en lot")
    done, skipped = 0, 0
    for it in _items(s, bank, body.competency_codes):
        if it.status != ItemStatus.AI_GENERATED:
            continue
        v = _verdict(it)
        if v == "fix" or (v is None and not body.include_unchecked):
            skipped += 1
            continue
        review.approve(s, it, reviewer=str(ctx.user_id))
        done += 1
    log_action(s, action="bank.approve", user_id=ctx.user_id,
               details={"subject": code, "approved": done, "skipped": skipped})
    s.commit()
    return {"approved": done, "skipped": skipped}


@router.post("/ops/banks/{code}/activate")
def bank_activate_ep(code: str, body: BatchIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Mise en mesure avec arabe provisoire (décision du 2026-12-13) des questions relues."""
    _staff(ctx)
    bank = _bank_or_404(code)
    done = 0
    for it in _items(s, bank, body.competency_codes):
        if it.status != ItemStatus.HUMAN_REVIEWED:
            continue
        try:
            review.activate_with_provisional_arabic(s, it, reviewer=str(ctx.user_id))
            done += 1
        except review.InvalidTransition:
            continue
    log_action(s, action="bank.activate", user_id=ctx.user_id, details={"subject": code, "activated": done})
    s.commit()
    return {"activated": done}
