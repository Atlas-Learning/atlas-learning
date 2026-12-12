"""Clé d'API d'IA : chiffrement, résolution, vérification auprès du fournisseur.

Ordre de résolution (fournisseur `anthropic`) :
1. la clé saisie par le super admin dans l'interface (`ai_credential`, portée `platform`),
   si elle n'a pas été refusée par le fournisseur ;
2. sinon la variable d'environnement `ANTHROPIC_API_KEY` (installation par fichier `.env`).

Chiffrement Fernet. Clé de chiffrement : `ATLAS_SECRETS_KEY` (clé Fernet dédiée) si elle est
définie, sinon dérivée de `AUTH_SECRET` (SHA-256, contexte « atlas-ai-credentials-v1 »).
Changer l'un ou l'autre rend la clé stockée illisible : il faut alors la ressaisir (l'écran
le signale). La clé en clair n'est jamais renvoyée par l'API ni journalisée.
"""
from __future__ import annotations

import base64
import hashlib
import os
from dataclasses import dataclass
from typing import Callable, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.ai_credential import AICredential
from src.models.base import utcnow

PROVIDER = "anthropic"


@dataclass(frozen=True)
class Resolved:
    key: str
    model: Optional[str]
    source: str           # "ui" | "env"


def _fernet():
    from cryptography.fernet import Fernet
    dedicated = os.environ.get("ATLAS_SECRETS_KEY")
    if dedicated:
        return Fernet(dedicated.encode())
    from src.rbac.auth import _secret
    digest = hashlib.sha256(b"atlas-ai-credentials-v1:" + _secret()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode()


def decrypt(token: str) -> Optional[str]:
    from cryptography.fernet import InvalidToken
    try:
        return _fernet().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None


def hint(key: str) -> str:
    return "…" + key[-4:] if len(key) >= 8 else "…"


def platform_credential(s: Session) -> Optional[AICredential]:
    return s.execute(select(AICredential).where(AICredential.scope == "platform",
                                                AICredential.provider == PROVIDER)).scalars().first()


def env_key() -> Optional[str]:
    import src.config  # noqa: F401  charge 04_code/.env en dev (l'environnement réel prime)
    return os.environ.get("ANTHROPIC_API_KEY") or None


def resolve(s: Optional[Session]) -> Optional[Resolved]:
    if s is not None:
        row = platform_credential(s)
        if row is not None and row.status != "invalid":
            key = decrypt(row.key_encrypted)
            if key:
                return Resolved(key=key, model=row.model, source="ui")
    key = env_key()
    if key:
        return Resolved(key=key, model=None, source="env")
    return None


# ---------- Vérification auprès du fournisseur ----------

def _check_anthropic(key: str) -> Tuple[str, Optional[str]]:
    """Appel sans coût (liste des modèles). Statut : valid | invalid | unverified ; motif en
    code (`rejected`, `no_permission`, `unreachable`, `provider_error`, `sdk_missing`), traduit
    par l'interface (`ai.err.<code>`)."""
    try:
        import anthropic
    except ImportError:
        return "unverified", "sdk_missing"
    try:
        anthropic.Anthropic(api_key=key, max_retries=0, timeout=20.0).models.list(limit=1)
        return "valid", None
    except anthropic.AuthenticationError:
        return "invalid", "rejected"
    except anthropic.PermissionDeniedError:
        return "invalid", "no_permission"
    except (anthropic.APIConnectionError, anthropic.APITimeoutError):
        return "unverified", "unreachable"
    except anthropic.APIStatusError as e:
        return "unverified", "provider_error"


_checker: Callable[[str], Tuple[str, Optional[str]]] = _check_anthropic


def set_checker(fn: Optional[Callable[[str], Tuple[str, Optional[str]]]]) -> None:
    """Tests : remplacer l'appel au fournisseur (None pour revenir au vrai)."""
    global _checker
    _checker = fn or _check_anthropic


def check(row: AICredential) -> None:
    key = decrypt(row.key_encrypted)
    if key is None:
        row.status, row.last_error = "invalid", "unreadable"
    else:
        row.status, row.last_error = _checker(key)
    row.last_checked_at = utcnow()


def looks_like_key(key: str) -> bool:
    return len(key) >= 20 and " " not in key and "\n" not in key and len(key) <= 300
