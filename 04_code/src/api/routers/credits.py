"""Crédits IA (phase K, K6) : écrans D1 (solde) et D6 (historique).

- `GET /me/credits` : le solde, ses deux réserves, la date de recharge, les prix.
- `GET /me/credits/history?month=AAAA-MM` : les mouvements du mois.

Chacun ne lit que SES crédits : aucun identifiant n'est accepté en paramètre.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.api import credits_service as svc
from src.api.deps import get_context, get_db
from src.rbac.authz import UserContext

router = APIRouter()


@router.get("/me/credits")
def my_credits(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    out = svc.summary(s, ctx.user_id)
    s.commit()                                              # le forfait du mois, s'il vient d'être écrit
    return {"applies": out is not None, **(out or {})}


@router.get("/me/credits/history")
def my_credit_history(month: Optional[str] = None, ctx: UserContext = Depends(get_context),
                      s: Session = Depends(get_db)):
    if svc.summary(s, ctx.user_id) is None:
        return {"applies": False, "entries": []}
    s.commit()
    return {"applies": True, **svc.history(s, ctx.user_id, month)}
