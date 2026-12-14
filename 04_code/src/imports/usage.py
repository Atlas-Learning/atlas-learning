"""Mesure des appels à l'IA (phase K, K0) : le compteur posé au point unique d'appel.

`ai.get_client(s, usage=Usage(...))` renvoie un client enveloppé (`MeteredClient`) : chaque appel,
réussi ou non, laisse une ligne `ai_call` (durée, tokens, modèle servi, statut). L'appelant ne
change rien d'autre ; une erreur du modèle remonte telle quelle.

Deux règles :

- **Jamais de contenu.** On compte les pièces jointes, on ne garde ni demande, ni document, ni
  réponse.
- **La mesure ne casse jamais l'appel, et lui survit.** La ligne est écrite dans sa propre
  transaction : un appel réussi dont la suite échoue (réponse inexploitable, requête annulée)
  reste compté. Si cette écriture à part est impossible (base de test à connexion unique, base
  SQLite verrouillée), la ligne rejoint la transaction de l'appelant.

Le coût est ESTIMÉ à la lecture, à partir d'un barème par modèle : il ne remplace pas la facture
du fournisseur (un repli vers un autre modèle en cours d'appel est facturé à ses propres tarifs).
"""
from __future__ import annotations

import json
import logging
import os
import time
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Dict, List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from src.models.ai_usage import AI_ACTIONS, TEACHER_ACTIONS, AICall
from src.models.base import utcnow

log = logging.getLogger(__name__)

# Barème par million de tokens, en dollars : (entrée, sortie, lecture du cache). Tarifs publics
# d'Anthropic relevés le 2026-11-03 ; à surcharger sans redéployer par `ATLAS_AI_PRICES`
# (JSON : {"modèle": [entrée, sortie, lecture_cache]}). Un modèle absent = coût inconnu.
# Lecture du cache : tarif publié pour Opus 5.5, Sonnet 5.5 et Fable 5.2 ; pour les autres, la
# règle générale d'un dixième de l'entrée.
PRICES: Dict[str, Tuple[float, float, float]] = {
    "claude-opus-5-5": (4.0, 20.0, 0.20),
    "claude-opus-5": (5.0, 25.0, 0.50),
    "claude-sonnet-5-5": (2.0, 10.0, 0.10),
    "claude-sonnet-5": (2.0, 10.0, 0.20),
    "claude-haiku-5-5": (0.10, 0.50, 0.01),
    "claude-fable-5-2": (8.0, 40.0, 0.20),
}
CACHE_WRITE_FACTOR = 1.25            # une écriture dans le cache coûte 1,25 fois l'entrée


@dataclass(frozen=True)
class Usage:
    """Contexte d'un appel : de quoi le rattacher à une action, à une personne et à une école."""
    action: str = "other"
    user_id: Optional[uuid.UUID] = None
    school_id: Optional[uuid.UUID] = None
    organization_id: Optional[uuid.UUID] = None


def prices() -> Dict[str, Tuple[float, float, float]]:
    out = dict(PRICES)
    raw = os.environ.get("ATLAS_AI_PRICES")
    if raw:
        try:
            for model, row in json.loads(raw).items():
                out[str(model)] = (float(row[0]), float(row[1]), float(row[2]) if len(row) > 2 else float(row[0]) / 10)
        except (ValueError, TypeError, IndexError, AttributeError):
            log.warning("ATLAS_AI_PRICES illisible : barème par défaut gardé")
    return out


def cost_usd(model: Optional[str], *, input_tokens: int = 0, output_tokens: int = 0, cache_read_tokens: int = 0,
             cache_write_tokens: int = 0, table: Optional[Dict[str, Tuple[float, float, float]]] = None) -> Optional[float]:
    """Coût estimé d'un volume de tokens sur un modèle, ou None si le modèle n'a pas de tarif."""
    p = (table if table is not None else prices()).get(model or "")
    if p is None:
        return None
    return (input_tokens * p[0] + output_tokens * p[1] + cache_read_tokens * p[2]
            + cache_write_tokens * p[0] * CACHE_WRITE_FACTOR) / 1_000_000


def count_attachments(kwargs: dict) -> int:
    """Images et documents envoyés au modèle (blocs `image` / `document`), sans les lire."""
    n = 1 if isinstance(kwargs.get("document"), dict) else 0
    for block in kwargs.get("content") or []:
        if isinstance(block, dict) and block.get("type") in ("image", "document"):
            n += 1
    return n


def status_of(exc: Optional[BaseException]) -> str:
    if exc is None:
        return "ok"
    kind = getattr(exc, "kind", None)
    return kind if kind in ("empty", "refused", "truncated") else "error"


def _organization_of(s: Session, school_id: Optional[uuid.UUID]) -> Optional[uuid.UUID]:
    if school_id is None:
        return None
    from src.models.measurement import School
    sch = s.get(School, school_id)
    return sch.organization_id if sch is not None else None


def record(s: Optional[Session], ctx: Usage, *, status: str, duration_ms: int, model: Optional[str],
           usage: Optional[dict] = None, attachments: int = 0, provider: str = "anthropic") -> None:
    """Écrit la ligne. Ne lève jamais : une mesure perdue vaut mieux qu'un appel cassé."""
    if s is None:
        return
    u = usage or {}
    try:
        org_id = ctx.organization_id or _organization_of(s, ctx.school_id)
        values = dict(
            action=ctx.action if ctx.action in AI_ACTIONS else "other", status=status, user_id=ctx.user_id,
            school_id=ctx.school_id, organization_id=org_id, provider=provider, model=(model or None),
            served_model=u.get("model") or model or None, input_tokens=u.get("input_tokens"),
            output_tokens=u.get("output_tokens"), cache_read_tokens=u.get("cache_read_tokens"),
            cache_write_tokens=u.get("cache_write_tokens"), duration_ms=max(0, int(duration_ms)),
            attachments=attachments, created_at=utcnow())
    except Exception:                                              # pragma: no cover - garde-fou
        log.exception("mesure IA : ligne non préparée")
        return
    bind = s.get_bind()
    if not isinstance(getattr(bind, "pool", None), StaticPool):
        try:
            with Session(bind=bind) as own:                        # transaction à part : survit à l'appelant
                own.add(AICall(**values))
                own.commit()
            return
        except Exception:
            log.warning("mesure IA : écriture à part impossible, ligne jointe à la transaction en cours")
    try:
        with s.no_autoflush:
            s.add(AICall(**values))
    except Exception:                                              # pragma: no cover - garde-fou
        log.exception("mesure IA : ligne perdue")


class MeteredClient:
    """Enveloppe un client d'IA : même interface, une ligne `ai_call` par appel."""

    METHODS = ("extract", "propose", "review", "structured")

    def __init__(self, inner, s: Optional[Session], ctx: Usage):
        self._inner, self._s, self._ctx = inner, s, ctx

    @property
    def model(self) -> Optional[str]:
        return getattr(self._inner, "model", None)

    @property
    def inner(self):
        return self._inner

    def __getattr__(self, name: str):
        target = getattr(self._inner, name)
        if name not in self.METHODS:
            return target

        def call(**kwargs):
            if hasattr(self._inner, "last_usage"):
                self._inner.last_usage = None
            t0, exc = time.monotonic(), None
            try:
                return target(**kwargs)
            except BaseException as e:                             # compté, puis relancé tel quel
                exc = e
                raise
            finally:
                record(self._s, self._ctx, status=status_of(exc), duration_ms=int((time.monotonic() - t0) * 1000),
                       model=self.model, usage=getattr(self._inner, "last_usage", None),
                       attachments=count_attachments(kwargs),
                       provider=getattr(self._inner, "provider", "anthropic"))
        return call


def metered(client, s: Optional[Session], ctx: Optional[Usage]) -> MeteredClient:
    if isinstance(client, MeteredClient):
        return client
    return MeteredClient(client, s, ctx or Usage())


# ---------- lecture (super admin) --------------------------------------------------------

def _bucket() -> dict:
    return {"calls": 0, "ok": 0, "failed": 0, "input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0,
            "cache_write_tokens": 0, "duration_ms": 0, "with_attachment": 0, "cost_usd": 0.0, "unpriced_calls": 0,
            "counted_calls": 0, "priced_ok": 0}


def _add(b: dict, row: AICall, table) -> None:
    b["calls"] += 1
    b["ok" if row.status == "ok" else "failed"] += 1
    for k in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens"):
        b[k] += getattr(row, k) or 0
    b["duration_ms"] += row.duration_ms or 0
    b["with_attachment"] += 1 if row.attachments else 0
    if row.input_tokens is None and row.output_tokens is None:
        return                                                     # pas de tokens (IA simulée, échec avant réponse)
    b["counted_calls"] += 1
    c = cost_usd(row.served_model or row.model, input_tokens=row.input_tokens or 0, output_tokens=row.output_tokens or 0,
                 cache_read_tokens=row.cache_read_tokens or 0, cache_write_tokens=row.cache_write_tokens or 0, table=table)
    if c is None:
        b["unpriced_calls"] += 1
    else:
        b["cost_usd"] += c
        b["priced_ok"] += 1 if row.status == "ok" else 0


def _finish(b: dict) -> dict:
    n, counted = b["calls"], b["counted_calls"]
    out = {k: v for k, v in b.items() if k != "priced_ok"}
    # Sans aucun token compté (IA simulée), on ne sait rien du coût : None, jamais 0.
    known = counted > 0 and counted > b["unpriced_calls"]
    # Coût moyen d'un appel RÉUSSI : c'est lui qui se compare au prix d'un crédit. Les échecs sont
    # dans le total, puisqu'Atlas les paie sans rien débiter : le coût total (échecs compris) est
    # rapporté aux appels réussis dont le coût est connu.
    full = known and b["priced_ok"] > 0
    return dict(out, cost_usd=round(b["cost_usd"], 4) if known else None,
                avg_duration_ms=round(b["duration_ms"] / n) if n else None,
                avg_input_tokens=round(b["input_tokens"] / counted) if counted else None,
                avg_output_tokens=round(b["output_tokens"] / counted) if counted else None,
                avg_cost_usd=round(b["cost_usd"] / b["priced_ok"], 4) if full else None)


def summary(s: Session, *, days: int = 30, top: int = 20) -> dict:
    """Agrégats des `days` derniers jours : total, par action, par modèle, par école, par personne."""
    days = max(1, min(int(days), 366))
    since = utcnow() - timedelta(days=days)
    rows: List[AICall] = list(s.execute(select(AICall).where(AICall.created_at >= since)).scalars())
    table = prices()
    total = _bucket()
    by_action: Dict[str, dict] = {}
    by_model: Dict[str, dict] = {}
    by_school: Dict[Optional[uuid.UUID], dict] = {}
    by_user: Dict[Optional[uuid.UUID], dict] = {}
    by_status: Dict[str, int] = {}
    for r in rows:
        _add(total, r, table)
        _add(by_action.setdefault(r.action, _bucket()), r, table)
        _add(by_model.setdefault(r.served_model or r.model or "—", _bucket()), r, table)
        by_status[r.status] = by_status.get(r.status, 0) + 1
        if r.action in TEACHER_ACTIONS:
            _add(by_school.setdefault(r.school_id, _bucket()), r, table)
            _add(by_user.setdefault(r.user_id, _bucket()), r, table)

    from src.models.measurement import School
    from src.models.org import AppUser
    names = {sid: n for sid, n in s.execute(select(School.id, School.name).where(
        School.id.in_([k for k in by_school if k is not None]))).all()} if by_school else {}
    emails = {uid: e for uid, e in s.execute(select(AppUser.id, AppUser.email).where(
        AppUser.id.in_([k for k in by_user if k is not None]))).all()} if by_user else {}

    def ranked(d: dict, label) -> List[dict]:
        out = [dict(_finish(b), id=str(k) if k is not None else None, label=label(k)) for k, b in d.items()]
        return sorted(out, key=lambda x: (-x["calls"], x["label"] or ""))[:top]

    first = s.execute(select(func.min(AICall.created_at))).scalar_one_or_none()
    return {
        "days": days, "since": since.isoformat(), "first_call_at": first.isoformat() if first else None,
        "total": _finish(total), "by_status": by_status,
        "by_action": [dict(_finish(b), action=a) for a, b in sorted(by_action.items(), key=lambda kv: -kv[1]["calls"])],
        "by_model": [dict(_finish(b), model=m) for m, b in sorted(by_model.items(), key=lambda kv: -kv[1]["calls"])],
        # Usage, jamais un résultat (invariant 4) : réservé au super admin, actions d'enseignant seules.
        "by_school": ranked(by_school, lambda k: names.get(k)),
        "by_user": ranked(by_user, lambda k: emails.get(k)),
        "teachers": len([k for k in by_user if k is not None]),
        "priced_models": sorted(table),
    }
