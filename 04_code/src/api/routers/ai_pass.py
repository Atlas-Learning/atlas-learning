"""AI Pass (phase K, K7) : écrans D4 (choisir), D5 (retour du paiement), reçu.

- `GET /me/ai-pass` : le pass, son prix, si l'achat est ouvert à ce compte.
- `POST /me/ai-pass/checkout` : crée la commande, rend l'adresse de la page de paiement hébergée.
- `GET /me/ai-pass/orders/{id}[?left=1]` : l'état de SA commande (payée, refusée, en attente, abandonnée).
- `POST /payments/stripe/webhook` (public) : message signé du prestataire. Sans signature valide, rien.
- `POST /dev/payments/simulate` (démo seulement) : joue l'issue d'un paiement simulé, par le même chemin.
"""
from __future__ import annotations

import os
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import ai_pass_service as svc
from src.api.deps import get_context, get_db, get_email_sender
from src.models.org import AppUser
from src.payments import provider as pay
from src.rbac import ratelimit
from src.rbac.authz import UserContext

router = APIRouter()


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def _fail(e: svc.PassError):
    raise HTTPException(status_code=e.status, detail={"reason": e.reason})


@router.get("/me/ai-pass")
def ai_pass_catalog(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    return svc.catalog(s, ctx.user_id)


class CheckoutIn(BaseModel):
    product: str = "teacher_100"
    country: str
    waiver: bool = False
    lang: Literal["en", "ar"] = "en"


@router.post("/me/ai-pass/checkout", status_code=201)
def ai_pass_checkout(body: CheckoutIn, request: Request, ctx: UserContext = Depends(get_context),
                     s: Session = Depends(get_db)):
    ratelimit.enforce(s, [ratelimit.Rule("pass:user", str(ctx.user_id), 10, 3600)])
    try:
        return svc.start(s, s.get(AppUser, ctx.user_id), product=body.product, country=body.country,
                         waiver=body.waiver, lang=body.lang, web_base=_web_base())
    except svc.PassError as e:
        _fail(e)
    except pay.PaymentError as e:
        raise HTTPException(status_code=e.status, detail={"reason": "provider"})


@router.get("/me/ai-pass/orders/{order_id}")
def ai_pass_order(order_id: uuid.UUID, left: bool = False, ctx: UserContext = Depends(get_context),
                  s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    try:
        return svc.payload(svc.refresh(s, ctx.user_id, order_id, left=left, sender=sender, web_base=_web_base()))
    except svc.PassError as e:
        _fail(e)


@router.post("/payments/stripe/webhook")
async def stripe_webhook(request: Request, s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    prov = pay.get_provider()
    if prov is None or prov.name != "stripe":
        raise HTTPException(status_code=404, detail="indisponible")
    try:
        ev = prov.parse_event(await request.body(), request.headers.get("stripe-signature", ""))
    except pay.PaymentError as e:
        raise HTTPException(status_code=e.status, detail=str(e))
    if ev is not None:
        svc.settle(s, ev.ref, ev.outcome, sender, _web_base())
    return {"received": True}                              # toujours 200 pour un message bien signé : pas de renvoi en boucle


class SimulateIn(BaseModel):
    ref: str
    outcome: Literal["paid", "failed", "canceled", "pending"]
    times: int = 1


@router.post("/dev/payments/simulate")
def simulate_payment(body: SimulateIn, s: Session = Depends(get_db), sender=Depends(get_email_sender)):
    """Démo : ce que ferait le prestataire. Le message est signé puis vérifié comme un vrai."""
    prov = pay.get_provider()
    if not pay.simulated_allowed() or prov is None or prov.name != "simulated":
        raise HTTPException(status_code=404, detail="indisponible")
    order = None
    for _ in range(max(1, min(body.times, 3))):            # `times` > 1 : le même message rejoué
        payload, sig = prov.event_for(body.ref, body.outcome)
        ev = prov.parse_event(payload, sig)
        order = svc.settle(s, ev.ref, ev.outcome, sender, _web_base())
    if order is None:
        raise HTTPException(status_code=404, detail="commande inconnue")
    return {"status": order.status}
