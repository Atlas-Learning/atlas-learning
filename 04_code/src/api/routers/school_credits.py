"""Crédits IA d'une école cliente (phase K, K9) : écrans de l'IT et de la direction.

- `GET /schools/{id}/ai-credits` : cagnotte du mois, pass de l'école, enseignants sous 20 %.
- `GET /schools/{id}/ai-credits/teachers` : usage par enseignant (jamais un résultat d'élèves).
- `POST /schools/{id}/ai-credits/move` : d'un enseignant à un autre.
- `POST /schools/{id}/ai-credits/give` : du pass de l'école à un enseignant.
- `GET /schools/{id}/ai-pass`, `POST …/checkout`, `GET …/orders`, `GET …/orders/{order}` : AI Pass d'école.
- `GET /console/ai-pass/transfers`, `POST /console/ai-pass/orders/{order}/received` : l'équipe
  Atlas constate un virement.

Réservé à l'admin IT et à la direction de l'école (`can_manage_school_settings`). Un enseignant,
un coordinateur ou une direction de groupe n'y a pas accès.
"""
from __future__ import annotations

import os
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import ai_pass_service as pass_svc
from src.api import school_credits_service as svc
from src.api.deps import get_context, get_db, get_email_sender, get_live_school
from src.models.org import AppUser
from src.notify.templates import credits_moved_email
from src.payments import provider as pay
from src.rbac import ratelimit
from src.rbac.authz import UserContext, can_manage_school_settings, is_super

router = APIRouter()


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def _school(s: Session, ctx: UserContext, school_id: uuid.UUID):
    sch = get_live_school(s, school_id)
    if not can_manage_school_settings(ctx, sch.id, sch.organization_id):
        raise HTTPException(status_code=403, detail="réservé à l'admin IT et à la direction de l'école")
    if not svc.applies(s, sch):
        raise HTTPException(status_code=403, detail={"reason": "not_school"})
    return sch


def _fail(e):
    raise HTTPException(status_code=e.status, detail={"reason": e.reason, **getattr(e, "data", {})})


def _tell(sender, s: Session, school, moves) -> None:
    """Prévient chaque enseignant concerné. Un e-mail qui ne part pas ne défait pas le mouvement."""
    for email, delta, left in moves:
        try:
            subject, html, text = credits_moved_email(delta, left, school.name)
            sender.send(to=email, subject=subject, html=html, text=text)
        except Exception:
            import logging
            logging.getLogger(__name__).exception("crédits : enseignant non prévenu")


@router.get("/schools/{school_id}/ai-credits")
def school_credits(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    sch = _school(s, ctx, school_id)
    out = svc.overview(s, sch)
    s.commit()                                              # forfaits du mois écrits à la lecture
    return out


@router.get("/schools/{school_id}/ai-credits/teachers")
def school_credits_teachers(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    sch = _school(s, ctx, school_id)
    rows = svc.by_teacher(s, sch)
    s.commit()
    return {"teachers": rows, "per_teacher": 100}


class MoveIn(BaseModel):
    from_user: uuid.UUID
    to_user: uuid.UUID
    credits: int


@router.post("/schools/{school_id}/ai-credits/move")
def school_credits_move(school_id: uuid.UUID, body: MoveIn, ctx: UserContext = Depends(get_context),
                        s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    sch = _school(s, ctx, school_id)
    try:
        out = svc.move(s, sch, s.get(AppUser, ctx.user_id), from_user=body.from_user, to_user=body.to_user, credits=body.credits)
    except svc.MoveError as e:
        s.rollback()
        _fail(e)
    s.commit()
    _tell(sender, s, sch, [(out["from"]["email"], -out["credits"], out["from"]["left"]),
                           (out["to"]["email"], out["credits"], out["to"]["left"])])
    return out


class GiveIn(BaseModel):
    to_user: uuid.UUID
    credits: int


@router.post("/schools/{school_id}/ai-credits/give")
def school_credits_give(school_id: uuid.UUID, body: GiveIn, ctx: UserContext = Depends(get_context),
                        s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    sch = _school(s, ctx, school_id)
    try:
        out = svc.give(s, sch, s.get(AppUser, ctx.user_id), to_user=body.to_user, credits=body.credits)
    except svc.MoveError as e:
        s.rollback()
        _fail(e)
    s.commit()
    _tell(sender, s, sch, [(out["to"]["email"], out["credits"], out["to"]["left"])])
    return out


# --- AI Pass d'école ----------------------------------------------------------------------

@router.get("/schools/{school_id}/ai-pass")
def school_pass(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    sch = _school(s, ctx, school_id)
    return {**pass_svc.school_catalog(s, sch), "invoice_to": sch.name}


class SchoolCheckoutIn(BaseModel):
    quantity: int = 1
    method: Literal["card", "invoice"] = "card"
    invoice_to: str
    tax_no: Optional[str] = None
    lang: Literal["en", "ar"] = "en"


@router.post("/schools/{school_id}/ai-pass/checkout", status_code=201)
def school_pass_checkout(school_id: uuid.UUID, body: SchoolCheckoutIn, ctx: UserContext = Depends(get_context),
                         s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    sch = _school(s, ctx, school_id)
    ratelimit.enforce(s, [ratelimit.Rule("pass:school", str(sch.id), 20, 3600)])
    try:
        return pass_svc.start_school(s, s.get(AppUser, ctx.user_id), sch, quantity=body.quantity, method=body.method,
                                     invoice_to=body.invoice_to, tax_no=body.tax_no, lang=body.lang, web_base=_web_base(),
                                     sender=sender)
    except pass_svc.PassError as e:
        _fail(e)
    except pay.PaymentError as e:
        raise HTTPException(status_code=e.status, detail={"reason": "provider"})


@router.get("/schools/{school_id}/ai-pass/orders")
def school_pass_orders(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return {"orders": pass_svc.school_orders(s, _school(s, ctx, school_id))}


@router.get("/schools/{school_id}/ai-pass/orders/{order_id}")
def school_pass_order(school_id: uuid.UUID, order_id: uuid.UUID, left: bool = False, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    sch = _school(s, ctx, school_id)
    try:
        return pass_svc.payload(pass_svc.school_order(s, sch, order_id, left=left, sender=sender, web_base=_web_base()))
    except pass_svc.PassError as e:
        _fail(e)


# --- console Atlas : virements ------------------------------------------------------------

@router.get("/console/ai-pass/transfers")
def console_transfers(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin")
    return {"orders": pass_svc.awaiting_transfer(s)}


@router.post("/console/ai-pass/orders/{order_id}/received")
def console_transfer_received(order_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db),
                              sender=Depends(get_email_sender)):
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin")
    try:
        return pass_svc.payload(pass_svc.transfer_received(s, order_id, ctx.user_id, sender, _web_base()))
    except pass_svc.PassError as e:
        _fail(e)
