"""Limitation de débit des points d'entrée publics (phase K, K1).

Compteur à fenêtre fixe, tenu en base (`rate_bucket`) : il survit à un redémarrage et vaut pour
tous les processus. Une clé = une règle + ce qu'elle protège (une adresse IP, l'empreinte d'un
e-mail, un identifiant). Jamais un e-mail en clair dans une clé.

Usage : `enforce(s, [Rule("link:ip", ip, 20, 3600), Rule("link:mail", digest(email), 5, 3600)])`
au début d'une route. Tous les compteurs sont incrémentés et validés ; si l'un dépasse, la route
répond 429 avec `Retry-After`.
"""
from __future__ import annotations

import hashlib
import os
import random
from dataclasses import dataclass
from datetime import timedelta
from typing import Iterable, Optional

from fastapi import HTTPException, Request
from sqlalchemy import delete
from sqlalchemy.orm import Session

from src.models.base import ensure_utc as as_utc, utcnow
from src.models.identity import RateBucket


@dataclass(frozen=True)
class Rule:
    name: str          # « link:ip », « refresh:ip »…
    subject: str       # ce qui est compté : adresse IP, empreinte, identifiant
    limit: int         # nombre d'appels admis par fenêtre
    window_s: int


def digest(value: str) -> str:
    """Empreinte courte d'une valeur sensible (e-mail) pour en faire une clé de compteur."""
    return hashlib.sha256(value.strip().lower().encode()).hexdigest()[:32]


def client_ip(request: Optional[Request]) -> str:
    # uvicorn est lancé avec --proxy-headers : `request.client.host` est déjà l'adresse du visiteur.
    if request is None or request.client is None:
        return "unknown"
    return request.client.host or "unknown"


def disabled() -> bool:
    return os.environ.get("RATE_LIMIT_DISABLED") == "1"


def hit(s: Session, rule: Rule) -> Optional[int]:
    """Compte un appel. Rend None s'il est admis, sinon les secondes à attendre. Ne commit pas."""
    now = utcnow()
    key = f"{rule.name}:{rule.subject}"[:160]
    b = s.get(RateBucket, key)
    if b is None or as_utc(b.reset_at) <= now:
        if b is None:
            b = RateBucket(key=key, count=0, reset_at=now)
            s.add(b)
        b.count, b.reset_at = 0, now + timedelta(seconds=rule.window_s)
    b.count += 1
    if b.count > rule.limit:
        return max(1, int((as_utc(b.reset_at) - now).total_seconds()))
    return None


def enforce(s: Session, rules: Iterable[Rule]) -> None:
    """Applique les règles et VALIDE les compteurs (ils tiennent même si la suite échoue).
    À appeler en début de route, avant tout autre changement dans la session."""
    if disabled():
        return
    wait = [w for w in (hit(s, r) for r in rules) if w is not None]
    if random.random() < 0.02:                             # ménage occasionnel des fenêtres closes
        s.execute(delete(RateBucket).where(RateBucket.reset_at < utcnow() - timedelta(days=1)))
    s.commit()
    if wait:
        raise HTTPException(status_code=429, detail="trop de tentatives : réessayez plus tard",
                            headers={"Retry-After": str(max(wait))})
