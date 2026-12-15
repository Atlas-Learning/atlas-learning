"""Autorisation du connecteur d'assistants (phase J, J1) : OAuth 2.1 pour un client externe.

Un assistant (Claude, ChatGPT, Gemini, Copilot…) agit au nom d'un enseignant, et seulement sur
les outils du connecteur. Le serveur d'autorisation vit dans l'API (Q33) : il s'appuie sur les
comptes, les rôles et l'isolation entre écoles d'Atlas, sans second annuaire à tenir.

Ce qui est appliqué (spécification d'autorisation MCP du 2025-11-25, OAuth 2.1) :

- code d'autorisation avec PKCE `S256` obligatoire ; clients publics, sans secret ;
- adresse de retour comparée à l'identique à celles enregistrées ; `https` ou `localhost` seulement ;
- jetons liés au serveur visé (`resource`, RFC 8707) : un jeton émis pour un autre serveur est refusé ;
- jeton d'accès court (une heure), jeton de renouvellement tournant ; un ancien jeton de
  renouvellement présenté à nouveau révoque la connexion, comme un code présenté deux fois ;
- jetons OPAQUES, d'un autre format que les jetons de session : aucune route ordinaire ne les
  accepte (`deps.get_context`), et seule leur empreinte est en base.

Deux accords, vérifiés à l'émission ET à chaque usage (`usable`) : l'admin IT de l'école a
autorisé le connecteur, l'enseignant l'a activé pour lui. Un espace individuel (Atlas One) n'a pas
d'admin IT : l'enseignant décide seul. Retirer l'un des deux accords coupe l'accès tout de suite.

[À CLARIFIER] J6 : les documents de métadonnées de client (`client_id` en adresse https) ne sont
pas pris en charge ; ils demandent au serveur d'aller lire une adresse fournie par un inconnu.
L'enregistrement dynamique (RFC 7591) couvre les clients visés ; à revoir sur les vraies offres.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import uuid
from base64 import urlsafe_b64encode
from dataclasses import dataclass
from datetime import timedelta
from typing import Dict, List, Optional, Sequence, Set, Tuple
from urllib.parse import urlencode, urlsplit

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.db import active
from src.licensing.plans import INDIVIDUAL
from src.models.base import Role, ensure_utc as as_utc, utcnow
from src.models.connector import ConnectorGrant, OAuthClient, OAuthRequest
from src.models.measurement import School
from src.models.org import AppUser, Classroom, Organization
from src.rbac.authz import UserContext, build_user_context

ACCESS_PREFIX = "atc_"        # jeton d'accès du connecteur : reconnu et refusé par les routes ordinaires
REFRESH_PREFIX = "atr_"
SCOPES = ("exercises", "results")   # préparer et distribuer des exercices ; lire un bilan agrégé (J4)
DEFAULT_SCOPE = "exercises results"   # un seul accord pour tout (décision du 2026-12-15 : le moins de friction possible)
ACCESS_TTL_S = 3600
REFRESH_TTL_S = 30 * 86400
REQUEST_TTL_S = 600           # temps laissé à l'enseignant pour se connecter et répondre
CODE_TTL_S = 120
MAX_REDIRECTS = 5


class OAuthError(Exception):
    """Refus au format OAuth (`error`, `error_description`)."""

    def __init__(self, error: str, description: str = "", status: int = 400):
        super().__init__(error)
        self.error, self.description, self.status = error, description, status


class ConnectorDenied(Exception):
    """Jeton du connecteur refusé. `reason` : missing | invalid | expired | revoked | account | off."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def public_base() -> str:
    """Adresse publique de l'API : émetteur des jetons. En production, `https://<app>/api`."""
    return os.environ.get("CONNECTOR_PUBLIC_URL", _web_base() + "/api").rstrip("/")


def resource_url() -> str:
    """Adresse du serveur MCP (J2) : c'est pour elle, et elle seule, que les jetons valent."""
    return public_base() + "/mcp"


def _same_resource(given: str) -> bool:
    def norm(u: str) -> str:
        p = urlsplit(u.strip())
        return f"{p.scheme.lower()}://{p.netloc.lower()}{p.path.rstrip('/')}"
    return norm(given) == norm(resource_url())


# ---------- qui peut utiliser le connecteur ----------

@dataclass(frozen=True)
class Eligibility:
    teacher: bool                       # a un rôle d'enseignant et au moins une classe
    individual: bool                    # espace personnel : pas d'admin IT, l'enseignant décide seul
    schools: Tuple[Tuple[uuid.UUID, str, bool], ...]   # (école, nom, autorisé par son admin IT)
    self_enabled: bool

    @property
    def school_allowed(self) -> bool:
        return any(ok for _, _, ok in self.schools)

    @property
    def usable(self) -> bool:
        return self.teacher and self.school_allowed and self.self_enabled

    @property
    def allowed_school_ids(self) -> Set[uuid.UUID]:
        return {sid for sid, _, ok in self.schools if ok}


def eligibility(s: Session, user: AppUser, ctx: Optional[UserContext] = None) -> Eligibility:
    ctx = ctx or build_user_context(s, user.id)
    schools: List[Tuple[uuid.UUID, str, bool]] = []
    individual = False
    if Role.TEACHER in ctx.roles and ctx.classroom_ids:
        school_ids = set(s.execute(select(Classroom.school_id).where(Classroom.id.in_(ctx.classroom_ids))).scalars())
        for sch in s.execute(active(School).where(School.id.in_(school_ids)).order_by(School.name)).scalars():
            org = s.get(Organization, sch.organization_id) if sch.organization_id else None
            personal = org is not None and org.org_type == INDIVIDUAL
            individual = individual or personal
            schools.append((sch.id, sch.name, personal or bool(sch.assistant_connector_enabled)))
    return Eligibility(teacher=bool(schools), individual=individual, schools=tuple(schools),
                       self_enabled=user.connector_enabled_at is not None)


def _live(user: Optional[AppUser]) -> bool:
    return user is not None and user.deleted_at is None and bool(user.is_active)


# ---------- clients ----------

def valid_redirect(uri: str) -> bool:
    """`https` partout, `http` seulement vers la machine de l'utilisateur ; jamais de fragment."""
    if not isinstance(uri, str) or not (0 < len(uri) <= 600) or re.search(r"[\s<>\"\\]", uri):
        return False
    p = urlsplit(uri)
    if p.fragment or not p.hostname or p.username or p.password:
        return False
    if p.scheme == "https":
        return True
    return p.scheme == "http" and p.hostname in ("localhost", "127.0.0.1", "::1")


def register(s: Session, name: Optional[str], redirect_uris: Sequence[str]) -> OAuthClient:
    uris = list(dict.fromkeys(redirect_uris or []))
    if not uris or len(uris) > MAX_REDIRECTS or not all(valid_redirect(u) for u in uris):
        raise OAuthError("invalid_redirect_uri", "redirect_uris: 1 to 5 https URLs (http only for localhost), no fragment")
    label = re.sub(r"[\x00-\x1f<>]", "", str(name or "")).strip()[:80] or "Assistant"
    client = OAuthClient(client_id="atl_" + secrets.token_urlsafe(18), name=label, redirect_uris=uris)
    s.add(client)
    s.commit()
    return client


def _client(s: Session, client_id: Optional[str]) -> OAuthClient:
    client = s.execute(select(OAuthClient).where(OAuthClient.client_id == (client_id or ""))).scalar_one_or_none()
    if client is None:
        raise OAuthError("invalid_client", "unknown client_id", 401)
    return client


def redirect_host(uri: str) -> str:
    return urlsplit(uri).hostname or ""


# ---------- demande d'autorisation ----------

def _scope(raw: Optional[str]) -> str:
    asked = [x for x in (raw or "").split() if x]
    if not asked:
        return DEFAULT_SCOPE
    if any(x not in SCOPES for x in asked):
        raise OAuthError("invalid_scope", "supported scopes: " + " ".join(SCOPES))
    return " ".join(x for x in SCOPES if x in asked)


def _back(redirect_uri: str, params: Dict[str, str]) -> str:
    sep = "&" if urlsplit(redirect_uri).query else "?"
    return redirect_uri + sep + urlencode({k: v for k, v in params.items() if v is not None})


def start(s: Session, q: Dict[str, str]) -> str:
    """Valide une demande d'autorisation et rend l'adresse où poursuivre.

    Client inconnu ou adresse de retour non enregistrée : `OAuthError`, sans aucune redirection
    (on ne renvoie jamais un navigateur vers une adresse que l'on ne connaît pas). Le reste des
    refus repart vers le client, au format OAuth. Sinon : l'écran d'accord d'Atlas."""
    client = _client(s, q.get("client_id"))
    redirect_uri = q.get("redirect_uri") or ""
    if redirect_uri not in (client.redirect_uris or []):
        raise OAuthError("invalid_request", "redirect_uri does not match a registered one")
    state = q.get("state")

    def refuse(error: str, description: str) -> str:
        return _back(redirect_uri, {"error": error, "error_description": description, "state": state})

    if q.get("response_type") != "code":
        return refuse("unsupported_response_type", "response_type must be code")
    challenge = q.get("code_challenge") or ""
    if q.get("code_challenge_method") != "S256" or not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", challenge):
        return refuse("invalid_request", "PKCE is required: code_challenge with code_challenge_method=S256")
    if state is not None and len(state) > 2000:
        return refuse("invalid_request", "state is too long")
    resource = q.get("resource")
    if resource and not _same_resource(resource):
        return refuse("invalid_target", "resource must be " + resource_url())
    try:
        scope = _scope(q.get("scope"))
    except OAuthError as e:
        return refuse(e.error, e.description)
    handle = secrets.token_urlsafe(32)
    now = utcnow()
    s.add(OAuthRequest(handle_hash=_hash(handle), client_pk=client.id, redirect_uri=redirect_uri, state=state,
                       code_challenge=challenge, scope=scope, resource=resource_url(),
                       created_at=now, expires_at=now + timedelta(seconds=REQUEST_TTL_S)))
    s.commit()
    return f"{_web_base()}/connect/authorize?request={handle}"


def pending(s: Session, handle: str) -> Tuple[OAuthRequest, OAuthClient]:
    """Demande encore ouverte (ni expirée, ni déjà tranchée), sinon `OAuthError`."""
    req = s.execute(select(OAuthRequest).where(OAuthRequest.handle_hash == _hash(handle or ""))).scalar_one_or_none()
    if req is None or req.code_hash is not None or as_utc(req.expires_at) <= utcnow():
        raise OAuthError("invalid_request", "authorization request expired or unknown", 404)
    return req, s.get(OAuthClient, req.client_pk)


def approve(s: Session, handle: str, user: AppUser) -> str:
    """L'enseignant accepte : rend l'adresse de retour du client, avec le code à usage unique."""
    req, client = pending(s, handle)
    if not eligibility(s, user).usable:
        raise OAuthError("access_denied", "the connector is not enabled for this account", 403)
    code = secrets.token_urlsafe(32)
    req.user_id, req.code_hash = user.id, _hash(code)
    req.code_expires_at = utcnow() + timedelta(seconds=CODE_TTL_S)
    log_action(s, action="connector.consent", user_id=user.id, resource_type="oauth_client", resource_id=client.id,
               details={"client": client.name, "host": redirect_host(req.redirect_uri), "scope": req.scope})
    s.commit()
    return _back(req.redirect_uri, {"code": code, "state": req.state})


def deny(s: Session, handle: str) -> str:
    req, _ = pending(s, handle)
    url = _back(req.redirect_uri, {"error": "access_denied", "error_description": "the teacher declined", "state": req.state})
    s.delete(req)
    s.commit()
    return url


# ---------- jetons ----------

@dataclass(frozen=True)
class Tokens:
    access: str
    refresh: str
    scope: str
    expires_in: int = ACCESS_TTL_S


def _issue(grant: ConnectorGrant) -> Tokens:
    access = ACCESS_PREFIX + secrets.token_urlsafe(32)
    refresh = REFRESH_PREFIX + secrets.token_urlsafe(32)
    now = utcnow()
    grant.prev_refresh_hash = grant.refresh_hash
    grant.access_hash, grant.access_expires_at = _hash(access), now + timedelta(seconds=ACCESS_TTL_S)
    grant.refresh_hash, grant.refresh_expires_at = _hash(refresh), now + timedelta(seconds=REFRESH_TTL_S)
    return Tokens(access=access, refresh=refresh, scope=grant.scope)


def revoke(s: Session, grant: ConnectorGrant, *, by: Optional[uuid.UUID], reason: str) -> None:
    """Coupe une connexion : ses jetons ne valent plus rien, dès la requête suivante."""
    if grant.revoked_at is not None:
        return
    grant.revoked_at, grant.revoked_by, grant.revoked_reason = utcnow(), by, reason
    grant.access_hash = grant.refresh_hash = grant.prev_refresh_hash = None
    log_action(s, action="connector.revoke", user_id=by, resource_type="connector_grant", resource_id=grant.id,
               details={"reason": reason, "teacher": str(grant.user_id)})


def _pkce_ok(verifier: str, challenge: str) -> bool:
    if not re.fullmatch(r"[A-Za-z0-9._~-]{43,128}", verifier or ""):
        return False
    digest = urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return hmac.compare_digest(digest, challenge)


def exchange_code(s: Session, f: Dict[str, str]) -> Tokens:
    client = _client(s, f.get("client_id"))
    req = s.execute(select(OAuthRequest).where(OAuthRequest.code_hash == _hash(f.get("code") or ""))).scalar_one_or_none()
    bad = OAuthError("invalid_grant", "authorization code is invalid, expired or already used")
    if req is None or req.client_pk != client.id:
        raise bad
    if req.used_at is not None:
        # Un code ne sert qu'une fois : le voir deux fois signale un vol, la connexion qui en est née tombe.
        grant = s.get(ConnectorGrant, req.grant_id) if req.grant_id else None
        if grant is not None:
            revoke(s, grant, by=None, reason="reuse")
            s.commit()
        raise bad
    if as_utc(req.code_expires_at) <= utcnow() or f.get("redirect_uri") != req.redirect_uri:
        raise bad
    if not _pkce_ok(f.get("code_verifier") or "", req.code_challenge):
        raise bad
    if f.get("resource") and not _same_resource(f["resource"]):
        raise OAuthError("invalid_target", "resource must be " + resource_url())
    user = s.get(AppUser, req.user_id)
    if not _live(user) or not eligibility(s, user).usable:
        raise OAuthError("access_denied", "the connector is not enabled for this account")
    # Une connexion par enseignant et par client : la nouvelle remplace l'ancienne.
    for old in s.execute(select(ConnectorGrant).where(ConnectorGrant.user_id == user.id, ConnectorGrant.client_pk == client.id,
                                                      ConnectorGrant.revoked_at.is_(None))).scalars():
        revoke(s, old, by=user.id, reason="replaced")
    grant = ConnectorGrant(user_id=user.id, client_pk=client.id, scope=req.scope, resource=req.resource)
    s.add(grant)
    s.flush()
    tokens = _issue(grant)
    req.used_at, req.grant_id = utcnow(), grant.id
    client.last_used_at = utcnow()
    s.commit()
    return tokens


def refresh(s: Session, f: Dict[str, str]) -> Tokens:
    client = _client(s, f.get("client_id"))
    digest = _hash(f.get("refresh_token") or "")
    bad = OAuthError("invalid_grant", "refresh token is invalid, expired or revoked")
    grant = s.execute(select(ConnectorGrant).where(ConnectorGrant.refresh_hash == digest)).scalar_one_or_none()
    if grant is None:
        stale = s.execute(select(ConnectorGrant).where(ConnectorGrant.prev_refresh_hash == digest)).scalar_one_or_none()
        if stale is not None:               # ancien jeton rejoué : copie volée, on coupe tout
            revoke(s, stale, by=None, reason="reuse")
            s.commit()
        raise bad
    if grant.client_pk != client.id or grant.revoked_at is not None or as_utc(grant.refresh_expires_at) <= utcnow():
        raise bad
    if f.get("resource") and not _same_resource(f["resource"]):
        raise OAuthError("invalid_target", "resource must be " + resource_url())
    user = s.get(AppUser, grant.user_id)
    if not _live(user) or not eligibility(s, user).usable:
        raise bad
    tokens = _issue(grant)
    client.last_used_at = utcnow()
    s.commit()
    return tokens


def revoke_token(s: Session, token: str) -> None:
    """RFC 7009 : le client rend un jeton (accès ou renouvellement). Toujours silencieux."""
    digest = _hash(token or "")
    grant = s.execute(select(ConnectorGrant).where(
        (ConnectorGrant.access_hash == digest) | (ConnectorGrant.refresh_hash == digest))).scalar_one_or_none()
    if grant is not None:
        revoke(s, grant, by=grant.user_id, reason="client")
        s.commit()


@dataclass(frozen=True)
class Connected:
    user: AppUser
    ctx: UserContext
    grant: ConnectorGrant
    client: OAuthClient
    school_ids: frozenset          # écoles où le connecteur est autorisé pour cet enseignant

    def has(self, scope: str) -> bool:
        return scope in self.grant.scope.split()


def authenticate(s: Session, bearer: Optional[str]) -> Connected:
    """Jeton d'accès du connecteur → enseignant et droits, ou `ConnectorDenied`.

    Tout est revérifié ici, à chaque requête : connexion non révoquée, jeton non expiré et émis pour
    ce serveur, compte actif, et les deux accords toujours donnés."""
    if not bearer or not bearer.startswith(ACCESS_PREFIX):
        raise ConnectorDenied("missing" if not bearer else "invalid")
    grant = s.execute(select(ConnectorGrant).where(ConnectorGrant.access_hash == _hash(bearer))).scalar_one_or_none()
    if grant is None:
        raise ConnectorDenied("invalid")
    if grant.revoked_at is not None:
        raise ConnectorDenied("revoked")
    if as_utc(grant.access_expires_at) <= utcnow():
        raise ConnectorDenied("expired")
    if not _same_resource(grant.resource):
        raise ConnectorDenied("invalid")
    user = s.get(AppUser, grant.user_id)
    if not _live(user):
        raise ConnectorDenied("account")
    ctx = build_user_context(s, user.id)
    el = eligibility(s, user, ctx)
    if not el.usable:
        raise ConnectorDenied("off")
    now = utcnow()
    if grant.last_used_at is None or (now - as_utc(grant.last_used_at)).total_seconds() > 60:
        grant.last_used_at = now
        s.commit()
    return Connected(user=user, ctx=ctx, grant=grant, client=s.get(OAuthClient, grant.client_pk),
                     school_ids=frozenset(el.allowed_school_ids))


# ---------- réglages et connexions ----------

def _row(grant: ConnectorGrant, client: OAuthClient) -> dict:
    iso = lambda d: as_utc(d).isoformat() if d else None  # noqa: E731
    return {"id": str(grant.id), "client": client.name, "scope": grant.scope.split(),
            "created_at": iso(grant.created_at), "last_used_at": iso(grant.last_used_at)}


def connections(s: Session, user_id: uuid.UUID) -> List[dict]:
    rows = s.execute(select(ConnectorGrant, OAuthClient).join(OAuthClient, OAuthClient.id == ConnectorGrant.client_pk)
                     .where(ConnectorGrant.user_id == user_id, ConnectorGrant.revoked_at.is_(None))
                     .order_by(ConnectorGrant.created_at.desc())).all()
    return [_row(g, c) for g, c in rows]


def set_self(s: Session, user: AppUser, enabled: bool) -> None:
    """L'enseignant active ou coupe le connecteur pour lui. Couper déconnecte ses assistants."""
    if enabled and user.connector_enabled_at is None:
        user.connector_enabled_at = utcnow()
        log_action(s, action="connector.self_on", user_id=user.id)
    elif not enabled and user.connector_enabled_at is not None:
        user.connector_enabled_at = None
        for g in s.execute(select(ConnectorGrant).where(ConnectorGrant.user_id == user.id, ConnectorGrant.revoked_at.is_(None))).scalars():
            revoke(s, g, by=user.id, reason="off")
        log_action(s, action="connector.self_off", user_id=user.id)
    s.commit()


def school_teacher_ids(s: Session, school_id: uuid.UUID) -> Set[uuid.UUID]:
    """Enseignants qui ont une classe dans l'école."""
    from src.models.org import TeacherClassroom
    return set(s.execute(select(TeacherClassroom.user_id).join(Classroom, Classroom.id == TeacherClassroom.classroom_id)
                         .where(Classroom.school_id == school_id)).scalars())


def school_connections(s: Session, school: School) -> List[dict]:
    """Connexions ouvertes des enseignants de l'école : qui, quel assistant, depuis quand. Un usage,
    jamais un résultat (invariant 4)."""
    ids = school_teacher_ids(s, school.id)
    if not ids:
        return []
    rows = s.execute(select(ConnectorGrant, OAuthClient, AppUser.email)
                     .join(OAuthClient, OAuthClient.id == ConnectorGrant.client_pk)
                     .join(AppUser, AppUser.id == ConnectorGrant.user_id)
                     .where(ConnectorGrant.user_id.in_(ids), ConnectorGrant.revoked_at.is_(None))
                     .order_by(AppUser.email, ConnectorGrant.created_at.desc())).all()
    return [{**_row(g, c), "teacher": email} for g, c, email in rows]


def set_school(s: Session, school: School, enabled: bool, by: uuid.UUID) -> None:
    """L'admin IT autorise ou coupe le connecteur pour l'école. Couper déconnecte les enseignants
    à qui il ne reste aucune école où il est autorisé."""
    if bool(school.assistant_connector_enabled) == bool(enabled):
        return
    school.assistant_connector_enabled = bool(enabled)
    log_action(s, action="connector.school_on" if enabled else "connector.school_off", school_id=school.id, user_id=by)
    s.flush()
    if not enabled:
        for uid in school_teacher_ids(s, school.id):
            user = s.get(AppUser, uid)
            if user is None or eligibility(s, user).school_allowed:
                continue
            for g in s.execute(select(ConnectorGrant).where(ConnectorGrant.user_id == uid, ConnectorGrant.revoked_at.is_(None))).scalars():
                revoke(s, g, by=by, reason="school_off")
    s.commit()


def purge(s: Session) -> None:
    """Ménage : demandes d'autorisation closes depuis plus d'un jour."""
    from sqlalchemy import delete
    s.execute(delete(OAuthRequest).where(OAuthRequest.expires_at < utcnow() - timedelta(days=1)))
    s.commit()
