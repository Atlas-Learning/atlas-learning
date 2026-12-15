"""Sessions renouvelables et révocables (phase K, K1).

Deux jetons :

- le jeton d'ACCÈS, signé, court (une heure), envoyé en `Authorization: Bearer` : inchangé ;
- le jeton de RENOUVELLEMENT, aléatoire, long, que le navigateur garde dans un cookie `HttpOnly`
  (illisible par le code de la page). Il ne sert qu'à `POST /auth/refresh`, qui rend un nouveau
  jeton d'accès. La base n'en garde que l'empreinte.

Le jeton de renouvellement TOURNE : chaque renouvellement en émet un neuf et retire l'ancien. Un
ancien jeton présenté à nouveau signale une copie volée : la session est révoquée.

Un cookie par session (`atlas_rt_<identifiant>`) : deux onglets peuvent garder deux comptes côte à
côte (enseignant et élève), comme avant.

Limite connue : un jeton d'accès déjà émis reste valable jusqu'à son expiration (une heure au
plus) après la révocation de sa session. Un compte désactivé, lui, est refusé à chaque requête
(`deps.get_context`).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Optional

from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session

from src.models.base import ensure_utc as as_utc, utcnow
from src.models.identity import AuthSession
from src.models.org import AppUser
from src.rbac.auth import make_token

COOKIE_PREFIX = "atlas_rt_"


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


def max_age_s() -> int:
    """Durée de vie d'une session, quoi qu'il arrive (30 jours par défaut)."""
    return _int_env("AUTH_SESSION_DAYS", 30) * 86400


def idle_s() -> int:
    """Inactivité tolérée avant la fin de la session (14 jours par défaut)."""
    return _int_env("AUTH_SESSION_IDLE_DAYS", 14) * 86400


class SessionError(ValueError):
    """Renouvellement refusé. `reason` : invalid | expired | revoked | reuse | account | retry."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class Opened:
    token: str             # jeton d'accès (Bearer)
    sid: uuid.UUID         # identifiant de la session : pas un secret
    refresh: str           # jeton de renouvellement : ne va QUE dans le cookie
    max_age: int           # secondes restantes avant la fin de la session


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(s: Session, user_id: uuid.UUID, method: str, *, max_age: Optional[int] = None,
                 idle: Optional[int] = None, idp_sid: Optional[str] = None) -> Opened:
    """Ouvre une session pour un compte déjà authentifié. Ne commit pas."""
    refresh, now = secrets.token_urlsafe(48), utcnow()
    life = max_age or max_age_s()
    # Ménage : les sessions de ce compte closes depuis plus d'une semaine n'ont plus d'usage.
    old = now - timedelta(days=7)
    s.execute(delete(AuthSession).where(AuthSession.user_id == user_id,
                                        or_(AuthSession.expires_at < old, AuthSession.revoked_at < old)))
    sess = AuthSession(user_id=user_id, token_hash=_hash(refresh), method=method[:24], created_at=now,
                       last_used_at=now, expires_at=now + timedelta(seconds=life), idle_seconds=idle or idle_s(),
                       idp_sid=(idp_sid or None) and str(idp_sid)[:128])
    s.add(sess)
    s.flush()
    return Opened(make_token(str(user_id)), sess.id, refresh, life)


def refresh_session(s: Session, sid: uuid.UUID, refresh: str) -> Opened:
    """Rend un nouveau jeton d'accès et fait tourner le jeton de renouvellement. Ne commit pas,
    sauf pour révoquer une session dont un ancien jeton vient d'être rejoué."""
    sess = s.get(AuthSession, sid)
    if sess is None or not refresh:
        raise SessionError("invalid")
    now, h = utcnow(), _hash(refresh)
    if sess.revoked_at is not None:
        raise SessionError("revoked")
    if not hmac.compare_digest(h, sess.token_hash):
        if sess.prev_hash and hmac.compare_digest(h, sess.prev_hash):
            # Deux onglets qui renouvellent au même instant présentent le même jeton : le second
            # arrive juste après la rotation. Dans ce court délai, on répond « réessayez » (le
            # navigateur a déjà reçu le nouveau cookie) sans rien donner ni révoquer.
            if ensure_recent(sess.last_used_at, now):
                raise SessionError("retry")
            sess.revoked_at, sess.revoked_reason = now, "reuse"
            s.commit()                                   # la révocation tient même si la requête échoue
            raise SessionError("reuse")
        raise SessionError("invalid")
    if as_utc(sess.expires_at) <= now or as_utc(sess.last_used_at) + timedelta(seconds=sess.idle_seconds) <= now:
        sess.revoked_at, sess.revoked_reason = now, "expired"
        s.commit()
        raise SessionError("expired")
    user = s.get(AppUser, sess.user_id)
    if user is None or not user.is_active or user.deleted_at is not None:
        sess.revoked_at, sess.revoked_reason = now, "account"
        s.commit()
        raise SessionError("account")
    new = secrets.token_urlsafe(48)
    # Rotation atomique : la mise à jour ne passe que si le jeton en base est encore celui qu'on
    # vient de présenter. Deux renouvellements simultanés ne peuvent pas tous deux réussir ; le
    # perdant reçoit « réessayez » et relira le cookie que le gagnant a posé.
    done = s.execute(update(AuthSession).where(AuthSession.id == sess.id, AuthSession.token_hash == h,
                                               AuthSession.revoked_at.is_(None))
                     .values(prev_hash=h, token_hash=_hash(new), last_used_at=now)
                     .execution_options(synchronize_session=False))
    if done.rowcount != 1:
        s.rollback()
        raise SessionError("retry")
    s.expire(sess)
    return Opened(make_token(str(user.id)), sess.id, new, max(1, int((as_utc(sess.expires_at) - now).total_seconds())))


ROTATION_GRACE_S = 10


def ensure_recent(rotated_at, now) -> bool:
    return (now - as_utc(rotated_at)).total_seconds() <= ROTATION_GRACE_S


def revoke(s: Session, sid: uuid.UUID, *, reason: str = "logout") -> bool:
    sess = s.get(AuthSession, sid)
    if sess is None or sess.revoked_at is not None:
        return False
    sess.revoked_at, sess.revoked_reason = utcnow(), reason
    return True


def revoke_all(s: Session, user_id: uuid.UUID, *, reason: str = "logout_all") -> int:
    res = s.execute(update(AuthSession).where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
                    .values(revoked_at=utcnow(), revoked_reason=reason))
    return res.rowcount or 0


def owner(s: Session, sid: uuid.UUID, refresh: str) -> Optional[uuid.UUID]:
    """Compte d'une session, si le jeton présenté est bien le sien (en cours ou précédent)."""
    sess = s.get(AuthSession, sid)
    if sess is None or not refresh:
        return None
    h = _hash(refresh)
    if hmac.compare_digest(h, sess.token_hash) or (sess.prev_hash and hmac.compare_digest(h, sess.prev_hash)):
        return sess.user_id
    return None


def active_count(s: Session, user_id: uuid.UUID) -> int:
    return len(s.execute(select(AuthSession.id).where(AuthSession.user_id == user_id,
                                                      AuthSession.revoked_at.is_(None))).all())


# ---------- cookie ---------------------------------------------------------------------

def cookie_name(sid) -> str:
    return f"{COOKIE_PREFIX}{uuid.UUID(str(sid)).hex}"


def cookie_path() -> str:
    # Chemin vu par le NAVIGATEUR : l'API est servie sous /api (proxy du front, Caddy en prod).
    return os.environ.get("AUTH_COOKIE_PATH", "/api/auth")


def _secure() -> bool:
    if os.environ.get("AUTH_COOKIE_SECURE") in ("0", "1"):
        return os.environ["AUTH_COOKIE_SECURE"] == "1"
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").lower().startswith("https://")


def set_cookie(response, opened: Opened) -> None:
    response.set_cookie(cookie_name(opened.sid), opened.refresh, max_age=opened.max_age, path=cookie_path(),
                        httponly=True, secure=_secure(), samesite="lax")


def clear_cookie(response, sid) -> None:
    response.delete_cookie(cookie_name(sid), path=cookie_path(), httponly=True, secure=_secure(), samesite="lax")
