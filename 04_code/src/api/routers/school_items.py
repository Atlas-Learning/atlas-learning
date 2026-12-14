"""Phase E — items d'école (E1), bibliothèque et question de sortie (E2).

- `POST /school-items/check` : contrôles automatiques d'un brouillon (rien n'est enregistré).
- `POST /school-items` : crée l'item (`class_use`), refusé si un contrôle est bloquant.
- `GET /school-items?competency_id=` : bibliothèque visible par l'appelant.
- `GET /school-items/{id}`, `PATCH /school-items/{id}`, `DELETE /school-items/{id}`.
- `POST /school-items/{id}/check` : rejoue les contrôles sur un item enregistré.
- `GET /sessions/{id}/exit-question`, `POST /sessions/{id}/exit-answer` : question de sortie de
  l'élève, HORS MESURE.
Le passage en mesure (E3) passe par `POST /items/{id}/transition` (file de revue).
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import school_items_service as svc
from src.api.deps import get_context, get_db, get_live_school
from src.audit import log_action
from src.models.base import ItemOrigin, Role, utcnow
from src.models.competency import Competency
from src.models.item import Item
from src.models.measurement import School
from src.models.session import AssessmentSession
from src.rbac.authz import UserContext, is_super

router = APIRouter()


class DraftIn(BaseModel):
    answer_format: str
    stem_en: str
    answer: str
    options: Optional[List[str]] = None
    stem_ar: Optional[str] = None
    competency_id: Optional[uuid.UUID] = None   # F6 : la matière de la compétence choisit les contrôles


class SchoolItemIn(DraftIn):
    school_id: uuid.UUID
    competency_id: uuid.UUID
    options_ar: Optional[List[str]] = None
    share_scope: str = "private"
    figure: Optional[dict] = None              # phase I : {"asset_id"} ou {"svg"}, avec "alt"
    option_figures: Optional[List[Optional[dict]]] = None
    figure_alt_ar: Optional[str] = None


class SchoolItemPatch(BaseModel):
    share_scope: Optional[str] = None
    stem_en: Optional[str] = None
    answer: Optional[str] = None
    options: Optional[List[str]] = None
    stem_ar: Optional[str] = None
    figure: Optional[dict] = None
    option_figures: Optional[List[Optional[dict]]] = None
    clear_figure: bool = False


def _item_or_404(s: Session, ctx: UserContext, item_id: uuid.UUID) -> Item:
    it = s.get(Item, item_id)
    if it is None or it.origin != ItemOrigin.SCHOOL or it.deleted_at is not None:
        raise HTTPException(status_code=404, detail="exercice introuvable")
    if not svc.can_see(s, ctx, it):
        raise HTTPException(status_code=403, detail="exercice réservé à son auteur ou à son école")
    return it


def _out(s: Session, ctx: UserContext, it: Item) -> dict:
    out = svc.payload(s, it)
    out["mine"] = it.owner_user_id == ctx.user_id
    out["can_edit"] = svc.can_edit(ctx, it)
    return out


@router.post("/school-items/check")
def school_item_check_draft_ep(body: DraftIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if not ctx.has(Role.TEACHER, Role.DEPT_LEAD, Role.SUPER_ADMIN):
        raise HTTPException(status_code=403, detail="réservé aux enseignants")
    subject = "MATH"
    if body.competency_id is not None:
        comp = s.get(Competency, body.competency_id)
        if comp is not None:
            subject = comp.subject or "MATH"
    return svc.check_draft(stem_en=body.stem_en, answer=body.answer, answer_format=body.answer_format,
                           options=body.options, stem_ar=body.stem_ar, subject=subject)


@router.post("/school-items", status_code=201)
def school_item_create_ep(body: SchoolItemIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    get_live_school(s, body.school_id)
    if not svc.can_author(s, ctx, body.school_id):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    try:
        it = svc.create_item(s, ctx, school_id=body.school_id, competency_id=body.competency_id,
                             answer_format=body.answer_format, stem_en=body.stem_en, answer=body.answer,
                             options=body.options, stem_ar=body.stem_ar, options_ar=body.options_ar,
                             share_scope=body.share_scope, figure=body.figure, option_figures=body.option_figures,
                             figure_alt_ar=body.figure_alt_ar)
    except svc.SchoolItemError as e:
        s.rollback()
        raise HTTPException(status_code=422, detail=str(e))
    log_action(s, action="school_item.create", school_id=body.school_id, user_id=ctx.user_id,
               resource_type="item", resource_id=it.id, details={"share_scope": it.share_scope})
    s.commit()
    return _out(s, ctx, it)


@router.get("/school-items")
def school_items_list_ep(competency_id: Optional[uuid.UUID] = None, ctx: UserContext = Depends(get_context),
                         s: Session = Depends(get_db)):
    items = svc.visible_items(s, ctx, competency_id=competency_id)
    return {"items": [_out(s, ctx, it) for it in items], "min_responses": svc.min_responses()}


@router.get("/school-items/{item_id}")
def school_item_get_ep(item_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return _out(s, ctx, _item_or_404(s, ctx, item_id))


@router.post("/school-items/{item_id}/check")
def school_item_check_ep(item_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    it = _item_or_404(s, ctx, item_id)
    en, ar = it.content_en or {}, it.content_ar or {}
    return svc.check_draft(stem_en=en.get("stem", ""), answer=en.get("answer", ""),
                           answer_format=it.answer_format.value, options=en.get("options"), stem_ar=ar.get("stem"))


@router.patch("/school-items/{item_id}")
def school_item_patch_ep(item_id: uuid.UUID, body: SchoolItemPatch, ctx: UserContext = Depends(get_context),
                         s: Session = Depends(get_db)):
    it = _item_or_404(s, ctx, item_id)
    if not svc.can_edit(ctx, it):
        raise HTTPException(status_code=403, detail="réservé à l'auteur")
    try:
        svc.update_item(s, it, **body.model_dump(exclude_unset=True))
    except svc.SchoolItemError as e:
        s.rollback()
        raise HTTPException(status_code=422, detail=str(e))
    log_action(s, action="school_item.update", school_id=it.owner_school_id, user_id=ctx.user_id,
               resource_type="item", resource_id=it.id)
    s.commit()
    return _out(s, ctx, it)


@router.post("/school-items/{item_id}/duplicate", status_code=201)
def school_item_duplicate_ep(item_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    it = _item_or_404(s, ctx, item_id)
    if it.owner_school_id is None or not (svc.can_author(s, ctx, it.owner_school_id) or is_super(ctx)):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    copy = svc.duplicate_item(s, ctx, it)
    log_action(s, action="school_item.duplicate", school_id=it.owner_school_id, user_id=ctx.user_id,
               resource_type="item", resource_id=copy.id, details={"from": str(it.id)})
    s.commit()
    return _out(s, ctx, copy)


@router.delete("/school-items/{item_id}")
def school_item_delete_ep(item_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """Retrait (soft delete) par l'auteur, tant que l'item n'est pas entré en revue."""
    it = _item_or_404(s, ctx, item_id)
    if not svc.can_edit(ctx, it):
        raise HTTPException(status_code=403, detail="réservé à l'auteur")
    if it.status.value != "class_use" and not is_super(ctx):
        raise HTTPException(status_code=409, detail="item en revue ou en mesure : passer par la file de revue")
    it.deleted_at = utcnow()
    log_action(s, action="school_item.delete", school_id=it.owner_school_id, user_id=ctx.user_id,
               resource_type="item", resource_id=it.id)
    s.commit()
    return {"deleted": str(it.id)}


# --- question de sortie (élève) -------------------------------------------------------

def _own_session(s: Session, ctx: UserContext, session_id: uuid.UUID) -> AssessmentSession:
    sess = s.get(AssessmentSession, session_id)
    if sess is None:
        raise HTTPException(status_code=404, detail="session introuvable")
    if not (Role.STUDENT in ctx.roles and sess.student_id == ctx.own_student_id):
        raise HTTPException(status_code=403, detail="réservé à l'élève de cette session")
    if sess.status != "completed":
        raise HTTPException(status_code=409, detail="la question de sortie vient en fin de session")
    return sess


class ExitAnswerIn(BaseModel):
    item_id: uuid.UUID
    answer: str


class VariantsIn(BaseModel):
    n: int = 5


@router.post("/school-items/{item_id}/variants")
def school_item_variants_ep(item_id: uuid.UUID, body: VariantsIn, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    """I7 : variantes d'un exercice de maths (nombres changés, réponse recalculée par Atlas), en
    brouillon relu et publié comme un dépôt (`/doc-imports/{id}`)."""
    from src.api import doc_import_service as dis
    from src.items import variants
    it = s.get(Item, item_id)
    if it is None or it.origin != ItemOrigin.SCHOOL or it.deleted_at is not None or not svc.can_see(s, ctx, it):
        raise HTTPException(status_code=404, detail="exercice introuvable")
    if not svc.can_author(s, ctx, it.owner_school_id):
        raise HTTPException(status_code=403, detail="réservé aux enseignants de cette école")
    comp = s.get(Competency, it.competency_id)
    if comp is None or (comp.subject or "MATH") != "MATH":
        raise HTTPException(status_code=422, detail="variantes : seulement les exercices de maths dont Atlas calcule la réponse")
    rows = variants.make(stem_en=it.content_en.get("stem", ""), answer=it.content_en.get("answer", ""),
                         answer_format=it.answer_format.value, options=it.content_en.get("options"),
                         stem_ar=(it.content_ar or {}).get("stem"), n=body.n, seed=str(it.id))
    if not rows:
        raise HTTPException(status_code=422, detail="Atlas ne calcule pas la réponse de cet exercice : pas de variante possible")
    # retours test 3 : les variantes gardent le partage de l'exercice d'origine
    share = it.share_scope.value if hasattr(it.share_scope, "value") else it.share_scope
    rows = [{**r, "share_hint": share, "variants_requested": body.n} for r in rows]
    imp = dis.create_from_rows(s, ctx, s.get(School, it.owner_school_id),
                               subject="MATH", filename=f"Variants · {it.content_en.get('stem', '')[:60]}",
                               method="variants", rows=rows, competency_code=comp.code,
                               details={"variant_of": str(it.id)})
    s.commit()
    return dis.payload(imp)


@router.post("/school-items/{item_id}/suspect-ok")
def school_item_suspect_ok_ep(item_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """I5 : l'auteur a vérifié un exercice signalé et le juge juste ; le signal se tait jusqu'à ce
    que les réponses doublent."""
    from src.api.suspect_service import mark_checked
    it = s.get(Item, item_id)
    if it is None or it.origin != ItemOrigin.SCHOOL or it.deleted_at is not None or not svc.can_see(s, ctx, it):
        raise HTTPException(status_code=404, detail="exercice introuvable")
    if not svc.can_edit(ctx, it):
        raise HTTPException(status_code=403, detail="réservé à l'auteur de l'exercice")
    mark_checked(s, it)
    log_action(s, action="school_item.suspect_checked", school_id=it.owner_school_id, user_id=ctx.user_id,
               resource_type="item", resource_id=it.id, details={})
    s.commit()
    return _out(s, ctx, it)


@router.get("/sessions/{session_id}/exit-question")
def exit_question_ep(session_id: uuid.UUID, lang: str = "en", ctx: UserContext = Depends(get_context),
                     s: Session = Depends(get_db)):
    sess = _own_session(s, ctx, session_id)
    return {"question": svc.exit_question(s, sess, lang=lang)}


@router.post("/sessions/{session_id}/exit-answer")
def exit_answer_ep(session_id: uuid.UUID, body: ExitAnswerIn, ctx: UserContext = Depends(get_context),
                   s: Session = Depends(get_db)):
    sess = _own_session(s, ctx, session_id)
    try:
        res = svc.record_exit_answer(s, sess, item_id=body.item_id, answer=body.answer)
    except svc.SchoolItemError as e:
        s.rollback()
        raise HTTPException(status_code=409, detail=str(e))
    s.commit()
    return res
