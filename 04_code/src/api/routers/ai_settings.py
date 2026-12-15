"""Clé d'API d'IA saisie par le super admin (`/super/ai`) — jamais renvoyée en clair.

- `GET /super/ai` : état (fournisseur, 4 derniers caractères, statut, modèle, source active).
- `PUT /super/ai` : enregistre la clé (chiffrée) et la vérifie aussitôt auprès du fournisseur.
- `POST /super/ai/check` : vérifie à nouveau. `DELETE /super/ai` : supprime (retour à l'env).
Journalisé (`super.ai_key_*`) sans la clé.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api.deps import get_context, get_db
from src.audit import log_action
from src.imports import ai as ai_mod
from src.imports import credentials as cred
from src.models.ai_credential import AI_PROVIDERS, AICredential
from src.models.base import utcnow
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _super(ctx: UserContext) -> None:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")


def _state(s: Session) -> dict:
    row = cred.platform_credential(s)
    active = cred.resolve(s)
    return {
        "providers": list(AI_PROVIDERS),
        "default_model": ai_mod.DEFAULT_MODEL,
        "key": None if row is None else {
            "provider": row.provider, "hint": row.key_hint, "status": row.status, "model": row.model,
            "last_error": row.last_error, "readable": cred.decrypt(row.key_encrypted) is not None,
            "last_checked_at": row.last_checked_at.isoformat() if row.last_checked_at else None,
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        },
        "env_key_present": cred.env_key() is not None,
        "active_source": active.source if active else None,
    }


@router.get("/super/ai")
def ai_state_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return _state(s)


class KeyIn(BaseModel):
    provider: str = "anthropic"
    api_key: str
    model: Optional[str] = None


@router.put("/super/ai")
def ai_set_ep(body: KeyIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    if body.provider not in AI_PROVIDERS:
        raise HTTPException(status_code=400, detail="fournisseur non pris en charge")
    key = body.api_key.strip()
    if not cred.looks_like_key(key):
        raise HTTPException(status_code=400, detail="clé invalide (format)")
    model = (body.model or "").strip() or None
    if model and (len(model) > 64 or " " in model):
        raise HTTPException(status_code=400, detail="nom de modèle invalide")
    row = cred.platform_credential(s)
    if row is None:
        row = AICredential(scope="platform", provider=body.provider, created_by=ctx.user_id,
                           key_encrypted="", key_hint="")
        s.add(row)
    row.provider = body.provider
    row.key_encrypted = cred.encrypt(key)
    row.key_hint = cred.hint(key)
    row.model = model
    row.updated_at = utcnow()
    cred.check(row)
    log_action(s, action="super.ai_key_set", user_id=ctx.user_id, resource_type="ai_credential",
               details={"provider": row.provider, "hint": row.key_hint, "status": row.status, "model": model})
    s.commit()
    return _state(s)


@router.post("/super/ai/check")
def ai_check_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    row = cred.platform_credential(s)
    if row is None:
        raise HTTPException(status_code=404, detail="aucune clé enregistrée")
    cred.check(row)
    log_action(s, action="super.ai_key_check", user_id=ctx.user_id, resource_type="ai_credential",
               details={"provider": row.provider, "hint": row.key_hint, "status": row.status})
    s.commit()
    return _state(s)


@router.delete("/super/ai")
def ai_delete_ep(ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    row = cred.platform_credential(s)
    if row is not None:
        log_action(s, action="super.ai_key_delete", user_id=ctx.user_id, resource_type="ai_credential",
                   details={"provider": row.provider, "hint": row.key_hint})
        s.delete(row)
        s.commit()
    return _state(s)


@router.get("/super/ai/usage")
def ai_usage_ep(days: int = 30, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """K0 · Mesure des appels à l'IA : volumes, tokens et coût estimé par action, par modèle, par
    école et par personne. Usage seulement, jamais un résultat (invariant 4) ; super admin seul."""
    _super(ctx)
    from src.imports import usage
    return usage.summary(s, days=days)
