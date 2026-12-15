"""SCIM 2.0 (RFC 7643/7644) : l'annuaire de l'école pousse ses comptes (phase M, M6).

Périmètre, comme l'annuaire OneRoster et la création à la première connexion :
- un jeton par école, créé et révoqué par son IT ; il ne voit et ne touche QUE son organisation ;
- `userName` = e-mail d'un domaine PROUVÉ de l'école ; un compte d'une autre organisation n'est
  jamais repris (409) ;
- rôle : enseignant seulement, et seulement si l'annuaire dit « personnel » (groupe désigné par
  l'IT, ou `userType` teacher/staff/faculty/employee) ; jamais un rôle d'administration ; les élèves
  restent fournis par l'annuaire OneRoster ou Google Classroom ;
- jamais de suppression : `active=false` et `DELETE` désactivent le compte (sessions fermées), les
  données restent jusqu'à la purge prévue ; au-delà d'un seuil par heure, les désactivations sont
  RETENUES et l'IT les confirme (même garde-fou que `pending_deactivations` de l'annuaire).
"""
from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from datetime import timedelta
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.models.audit import AuditLog
from src.models.base import Role, ensure_utc, utcnow
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization
from src.models.scim import ScimGroup, ScimGroupMember, ScimIdentity, ScimPending, ScimToken
from src.models.sign_in_policy import OrganizationSignInPolicy
from src.onboarding import domains as dom

USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User"
GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group"
LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse"
ERROR_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:Error"
PATCH_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:PatchOp"
STAFF_TYPES = {"teacher", "staff", "faculty", "employee"}
TOKEN_PREFIX = "scim_"
# garde-fou des désactivations : au moins FLOOR dans l'heure ET au moins RATIO des comptes poussés
DEACTIVATION_FLOOR = 10
DEACTIVATION_RATIO = 0.2


class ScimError(Exception):
    def __init__(self, status: int, detail: str, scim_type: Optional[str] = None):
        super().__init__(detail)
        self.status, self.detail, self.scim_type = status, detail, scim_type

    def body(self) -> dict:
        out = {"schemas": [ERROR_SCHEMA], "status": str(self.status), "detail": self.detail}
        if self.scim_type:
            out["scimType"] = self.scim_type
        return out


# ---------- jetons ----------

def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def create_token(s: Session, org: Organization, name: str, by: Optional[uuid.UUID]) -> Tuple[ScimToken, str]:
    raw = TOKEN_PREFIX + secrets.token_urlsafe(32)
    row = ScimToken(organization_id=org.id, token_hash=_hash(raw), prefix=raw[:12], name=(name or "SCIM")[:80],
                    created_by=by)
    s.add(row)
    s.flush()
    return row, raw


def authenticate(s: Session, authorization: Optional[str]) -> Organization:
    if not authorization or not authorization.startswith("Bearer "):
        raise ScimError(401, "jeton SCIM manquant")
    raw = authorization[len("Bearer "):].strip()
    row = s.execute(select(ScimToken).where(ScimToken.token_hash == _hash(raw))).scalar_one_or_none() \
        if raw.startswith(TOKEN_PREFIX) else None
    if row is None or row.revoked_at is not None:
        raise ScimError(401, "jeton SCIM invalide ou révoqué")
    org = s.get(Organization, row.organization_id)
    if org is None or org.deleted_at is not None:
        raise ScimError(401, "organisation fermée")
    now = utcnow()
    if row.last_used_at is None or ensure_utc(row.last_used_at) < now - timedelta(minutes=5):
        row.last_used_at = now
    return org


def tokens(s: Session, org: Organization) -> List[dict]:
    rows = s.execute(select(ScimToken).where(ScimToken.organization_id == org.id).order_by(ScimToken.created_at)).scalars()
    return [{"id": str(r.id), "name": r.name, "prefix": r.prefix, "created_at": r.created_at.isoformat(),
             "last_used_at": r.last_used_at.isoformat() if r.last_used_at else None,
             "revoked": r.revoked_at is not None} for r in rows]


# ---------- périmètre de l'organisation ----------

def _school_ids(s: Session, org: Organization) -> set:
    return set(s.execute(select(School.id).where(School.organization_id == org.id)).scalars())


def _in_org(s: Session, org: Organization, user_id: uuid.UUID) -> bool:
    if s.execute(select(ScimIdentity.id).where(ScimIdentity.organization_id == org.id,
                                               ScimIdentity.user_id == user_id)).first():
        return True
    sids = _school_ids(s, org)
    for m in s.execute(select(Membership).where(Membership.user_id == user_id)).scalars():
        if m.organization_id == org.id or (m.school_id is not None and m.school_id in sids):
            return True
    return False


def _other_org(s: Session, org: Organization, user_id: uuid.UUID) -> bool:
    """Le compte appartient-il à une AUTRE organisation (ou à l'équipe Atlas) ?"""
    sids = _school_ids(s, org)
    for m in s.execute(select(Membership).where(Membership.user_id == user_id)).scalars():
        if m.organization_id is not None and m.organization_id != org.id:
            return True
        if m.school_id is not None and m.school_id not in sids:
            return True
        if m.organization_id is None and m.school_id is None:
            return True                       # rôle global (équipe Atlas)
    return False


def get_user(s: Session, org: Organization, user_id: str) -> AppUser:
    try:
        uid = uuid.UUID(str(user_id))
    except ValueError:
        raise ScimError(404, "compte introuvable")
    u = s.get(AppUser, uid)
    if u is None or u.deleted_at is not None or not _in_org(s, org, u.id):
        raise ScimError(404, "compte introuvable")
    return u


def _identity(s: Session, org: Organization, user_id: uuid.UUID) -> Optional[ScimIdentity]:
    return s.execute(select(ScimIdentity).where(ScimIdentity.organization_id == org.id,
                                                ScimIdentity.user_id == user_id)).scalar_one_or_none()


def _policy(s: Session, org: Organization) -> Optional[OrganizationSignInPolicy]:
    return s.get(OrganizationSignInPolicy, org.id)


# ---------- représentation ----------

def user_resource(s: Session, org: Organization, u: AppUser, base: str) -> dict:
    ident = _identity(s, org, u.id)
    groups = s.execute(select(ScimGroup).join(ScimGroupMember, ScimGroupMember.group_id == ScimGroup.id)
                       .where(ScimGroup.organization_id == org.id, ScimGroupMember.user_id == u.id)).scalars()
    pending = s.execute(select(ScimPending.id).where(ScimPending.organization_id == org.id, ScimPending.user_id == u.id,
                                                     ScimPending.done.is_(False))).first()
    out = {"schemas": [USER_SCHEMA], "id": str(u.id), "userName": u.email,
           "active": bool(u.is_active) and pending is None,
           "emails": [{"value": u.email, "type": "work", "primary": True}],
           "groups": [{"value": str(g.id), "display": g.display_name} for g in groups],
           "meta": {"resourceType": "User", "location": f"{base}/Users/{u.id}",
                    "created": (ident.created_at if ident else utcnow()).isoformat(),
                    "lastModified": (ident.updated_at if ident else utcnow()).isoformat()}}
    if u.first_name:
        out["name"] = {"givenName": u.first_name}
        out["displayName"] = u.first_name
    if ident is not None:
        if ident.external_id:
            out["externalId"] = ident.external_id
        if ident.user_type:
            out["userType"] = ident.user_type
    return out


def group_resource(s: Session, org: Organization, g: ScimGroup, base: str) -> dict:
    members = s.execute(select(AppUser).join(ScimGroupMember, ScimGroupMember.user_id == AppUser.id)
                        .where(ScimGroupMember.group_id == g.id)).scalars()
    out = {"schemas": [GROUP_SCHEMA], "id": str(g.id), "displayName": g.display_name,
           "members": [{"value": str(m.id), "display": m.email} for m in members],
           "meta": {"resourceType": "Group", "location": f"{base}/Groups/{g.id}", "created": g.created_at.isoformat(),
                    "lastModified": g.created_at.isoformat()}}
    if g.external_id:
        out["externalId"] = g.external_id
    return out


# ---------- filtres et pages ----------

_FILTER = re.compile(r'^\s*([A-Za-z][\w.]*)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$', re.IGNORECASE)


def parse_filter(flt: Optional[str], allowed: Tuple[str, ...]) -> Optional[Tuple[str, str]]:
    if not flt:
        return None
    m = _FILTER.match(flt)
    if not m or m.group(1).lower() not in allowed:
        raise ScimError(400, "filtre non pris en charge (attribut eq \"valeur\")", "invalidFilter")
    return m.group(1).lower(), m.group(2).replace('\\"', '"')


def page(items: list, start: int, count: Optional[int]) -> dict:
    start = max(1, start or 1)
    total = len(items)
    chunk = items[start - 1:] if count is None else items[start - 1:start - 1 + max(0, count)]
    return {"schemas": [LIST_SCHEMA], "totalResults": total, "startIndex": start, "itemsPerPage": len(chunk),
            "Resources": chunk}


def org_users(s: Session, org: Organization) -> List[AppUser]:
    sids = _school_ids(s, org)
    ids = set(s.execute(select(ScimIdentity.user_id).where(ScimIdentity.organization_id == org.id)).scalars())
    for m in s.execute(select(Membership)).scalars():
        if m.organization_id == org.id or (m.school_id is not None and m.school_id in sids):
            ids.add(m.user_id)
    if not ids:
        return []
    return list(s.execute(select(AppUser).where(AppUser.id.in_(ids), AppUser.deleted_at.is_(None))
                          .order_by(AppUser.email)).scalars())


# ---------- comptes ----------

def _bool(v) -> bool:
    if isinstance(v, str):
        return v.strip().lower() == "true"
    return bool(v)


def _email_of(body: dict) -> Optional[str]:
    v = body.get("userName")
    if not v:
        for e in body.get("emails") or []:
            if isinstance(e, dict) and (e.get("primary") or e.get("type") == "work"):
                v = e.get("value")
                break
    return str(v).strip().lower() if v else None


def _first_name(body: dict) -> Optional[str]:
    name = body.get("name") or {}
    v = (name.get("givenName") if isinstance(name, dict) else None) or body.get("displayName")
    return str(v).strip().split(" ")[0][:80] if v else None


def create_user(s: Session, org: Organization, body: dict, by_token: bool = True) -> AppUser:
    email = _email_of(body)
    if not email or "@" not in email:
        raise ScimError(400, "userName (e-mail) requis", "invalidValue")
    if dom.domain_of_email(email) not in dom.verified_domains(s, org):
        raise ScimError(400, "le domaine de cet e-mail n'est pas un domaine prouvé de l'école", "invalidValue")
    u = s.execute(select(AppUser).where(AppUser.email == email)).scalar_one_or_none()
    if u is not None:
        if u.deleted_at is not None or _other_org(s, org, u.id):
            raise ScimError(409, "ce compte existe déjà ailleurs sur Atlas", "uniqueness")
        if _identity(s, org, u.id) is not None:
            raise ScimError(409, "compte déjà poussé par l'annuaire", "uniqueness")
    else:
        u = AppUser(email=email, created_via="scim")
        s.add(u)
        s.flush()
    ident = ScimIdentity(organization_id=org.id, user_id=u.id)
    s.add(ident)
    _apply(s, org, u, ident, body, replace=True)
    return u


def _apply(s: Session, org: Organization, u: AppUser, ident: ScimIdentity, body: dict, *, replace: bool) -> None:
    if "externalId" in body or replace:
        ident.external_id = (str(body["externalId"])[:255] if body.get("externalId") else None)
    if "userType" in body or replace:
        ident.user_type = (str(body["userType"])[:64] if body.get("userType") else None)
    first = _first_name(body)
    if first:
        u.first_name = first
    email = _email_of(body)
    if email and email != u.email:
        if dom.domain_of_email(email) not in dom.verified_domains(s, org):
            raise ScimError(400, "le domaine de cet e-mail n'est pas un domaine prouvé de l'école", "invalidValue")
        if s.execute(select(AppUser.id).where(AppUser.email == email, AppUser.id != u.id)).first():
            raise ScimError(409, "un autre compte porte déjà cet e-mail", "uniqueness")
        u.email = email
    if "active" in body:
        set_active(s, org, u, _bool(body["active"]), reason="inactive")
    elif replace and not u.is_active:
        set_active(s, org, u, True, reason="inactive")
    ident.updated_at = utcnow()
    s.flush()
    sync_role(s, org, u)


def update_user(s: Session, org: Organization, u: AppUser, body: dict) -> None:
    ident = _identity(s, org, u.id)
    if ident is None:
        ident = ScimIdentity(organization_id=org.id, user_id=u.id)
        s.add(ident)
    _apply(s, org, u, ident, body, replace=True)


_PATH_MAP = {"active": "active", "username": "userName", "externalid": "externalId", "usertype": "userType",
             "displayname": "displayName", "name.givenname": "givenName", "name.familyname": "familyName"}


def patch_user(s: Session, org: Organization, u: AppUser, ops: list) -> None:
    ident = _identity(s, org, u.id) or ScimIdentity(organization_id=org.id, user_id=u.id)
    if ident.id is None:
        s.add(ident)
    changes: dict = {}
    for op in ops or []:
        kind = str(op.get("op", "")).lower()
        path = str(op.get("path") or "").strip()
        value = op.get("value")
        if kind not in ("add", "replace", "remove"):
            raise ScimError(400, f"opération inconnue : {kind}", "invalidSyntax")
        if not path:
            if not isinstance(value, dict):
                raise ScimError(400, "valeur attendue : objet", "invalidValue")
            for k, v in value.items():
                key = _PATH_MAP.get(k.lower(), k)
                if key == "name" and isinstance(v, dict):
                    changes["name"] = v
                else:
                    changes[key] = v
            continue
        low = path.lower()
        if low.startswith("emails"):
            changes["emails"] = [{"value": value if not isinstance(value, list) else value[0].get("value"),
                                  "type": "work", "primary": True}] if kind != "remove" else []
            continue
        key = _PATH_MAP.get(low)
        if key is None:
            continue                               # attribut non géré : ignoré (RFC 7644 §3.5.2)
        if key in ("givenName", "familyName"):
            changes.setdefault("name", {})[key] = None if kind == "remove" else value
        else:
            changes[key] = None if kind == "remove" else value
    _apply(s, org, u, ident, changes, replace=False)


def set_active(s: Session, org: Organization, u: AppUser, active: bool, *, reason: str) -> str:
    """Active ou désactive. Renvoie « done », « pending » (retenue) ou « noop »."""
    if active:
        for p in s.execute(select(ScimPending).where(ScimPending.organization_id == org.id, ScimPending.user_id == u.id,
                                                     ScimPending.done.is_(False))).scalars():
            s.delete(p)
        if not u.is_active:
            u.is_active = True
            return "done"
        return "noop"
    if not u.is_active:
        return "noop"
    if _hold(s, org):
        if not s.execute(select(ScimPending.id).where(ScimPending.organization_id == org.id,
                                                      ScimPending.user_id == u.id)).first():
            s.add(ScimPending(organization_id=org.id, user_id=u.id, reason=reason))
        return "pending"
    _deactivate(s, org, u)
    return "done"


def _deactivate(s: Session, org: Organization, u: AppUser) -> None:
    from src.audit import log_action
    from src.rbac import sessions as auth_sessions
    u.is_active = False
    auth_sessions.revoke_all(s, u.id, reason="deactivated")
    log_action(s, action="scim.user_deactivate", user_id=None, resource_type="app_user", resource_id=u.id,
               details={"organization_id": str(org.id)})


def _hold(s: Session, org: Organization) -> bool:
    """Garde-fou : trop de désactivations dans l'heure pour cette école → on retient."""
    since = utcnow() - timedelta(hours=1)
    done = s.execute(select(func.count()).select_from(AuditLog).where(
        AuditLog.action == "scim.user_deactivate", AuditLog.created_at >= since,
        AuditLog.details["organization_id"].as_string() == str(org.id))).scalar_one()
    pending = s.execute(select(func.count()).select_from(ScimPending).where(
        ScimPending.organization_id == org.id, ScimPending.done.is_(False))).scalar_one()
    pushed = s.execute(select(func.count()).select_from(ScimIdentity).where(ScimIdentity.organization_id == org.id)).scalar_one()
    n = done + pending + 1
    return n >= DEACTIVATION_FLOOR and pushed > 0 and n / pushed >= DEACTIVATION_RATIO


def pending(s: Session, org: Organization) -> List[dict]:
    rows = s.execute(select(ScimPending, AppUser).join(AppUser, AppUser.id == ScimPending.user_id)
                     .where(ScimPending.organization_id == org.id, ScimPending.done.is_(False))
                     .order_by(ScimPending.requested_at)).all()
    return [{"user_id": str(u.id), "email": u.email, "requested_at": p.requested_at.isoformat(), "reason": p.reason}
            for p, u in rows]


def resolve_pending(s: Session, org: Organization, confirm: bool) -> int:
    n = 0
    for p in s.execute(select(ScimPending).where(ScimPending.organization_id == org.id,
                                                 ScimPending.done.is_(False))).scalars():
        u = s.get(AppUser, p.user_id)
        if confirm and u is not None and u.is_active:
            _deactivate(s, org, u)
        p.done = True
        n += 1
    return n


# ---------- rôle (enseignant seulement, si « personnel ») ----------

def is_staff(s: Session, org: Organization, u: AppUser) -> bool:
    ident = _identity(s, org, u.id)
    if ident is not None and ident.user_type and ident.user_type.strip().lower() in STAFF_TYPES:
        return True
    p = _policy(s, org)
    wanted = {g.strip().lower() for g in (p.scim_staff_groups or [])} if p else set()
    if not wanted:
        return False
    names = s.execute(select(ScimGroup.display_name).join(ScimGroupMember, ScimGroupMember.group_id == ScimGroup.id)
                      .where(ScimGroup.organization_id == org.id, ScimGroupMember.user_id == u.id)).scalars()
    return any(n.strip().lower() in wanted for n in names)


def sync_role(s: Session, org: Organization, u: AppUser) -> None:
    """Rôle enseignant dans l'école choisie par l'IT, donné ou retiré selon le signal « personnel ».
    Seul le rôle que SCIM a donné est retiré : ceux de l'annuaire OneRoster ou de l'IT restent."""
    from src.audit import log_action
    p = _policy(s, org)
    school_id = p.scim_school_id if p else None
    ident = _identity(s, org, u.id)
    if school_id is None or ident is None:
        return
    m = s.execute(select(Membership).where(Membership.user_id == u.id, Membership.role == Role.TEACHER,
                                           Membership.school_id == school_id)).scalars().first()
    if is_staff(s, org, u):
        if m is None:
            s.add(Membership(user_id=u.id, role=Role.TEACHER, school_id=school_id))
            ident.granted_teacher = True
            log_action(s, action="scim.role_granted", resource_type="app_user", resource_id=u.id,
                       details={"organization_id": str(org.id), "role": "teacher"})
    elif m is not None and ident.granted_teacher:
        s.delete(m)
        ident.granted_teacher = False
        log_action(s, action="scim.role_removed", resource_type="app_user", resource_id=u.id,
                   details={"organization_id": str(org.id), "role": "teacher"})


# ---------- groupes ----------

def get_group(s: Session, org: Organization, gid: str) -> ScimGroup:
    try:
        g = s.get(ScimGroup, uuid.UUID(str(gid)))
    except ValueError:
        g = None
    if g is None or g.organization_id != org.id:
        raise ScimError(404, "groupe introuvable")
    return g


def _members(s: Session, org: Organization, g: ScimGroup, values: list, *, add: bool) -> None:
    for v in values or []:
        uid = v.get("value") if isinstance(v, dict) else v
        u = get_user(s, org, uid)                          # 404 si hors de l'école
        have = s.get(ScimGroupMember, (g.id, u.id))
        if add and have is None:
            s.add(ScimGroupMember(group_id=g.id, user_id=u.id))
        elif not add and have is not None:
            s.delete(have)
        s.flush()
        sync_role(s, org, u)


def create_group(s: Session, org: Organization, body: dict) -> ScimGroup:
    name = str(body.get("displayName") or "").strip()
    if not name:
        raise ScimError(400, "displayName requis", "invalidValue")
    if s.execute(select(ScimGroup.id).where(ScimGroup.organization_id == org.id, ScimGroup.display_name == name)).first():
        raise ScimError(409, "un groupe porte déjà ce nom", "uniqueness")
    g = ScimGroup(organization_id=org.id, display_name=name[:255],
                  external_id=str(body["externalId"])[:255] if body.get("externalId") else None)
    s.add(g)
    s.flush()
    _members(s, org, g, body.get("members"), add=True)
    return g


def replace_group(s: Session, org: Organization, g: ScimGroup, body: dict) -> None:
    if body.get("displayName"):
        g.display_name = str(body["displayName"])[:255]
    current = {m.user_id for m in s.execute(select(ScimGroupMember).where(ScimGroupMember.group_id == g.id)).scalars()}
    wanted = set()
    for v in body.get("members") or []:
        wanted.add(get_user(s, org, v.get("value") if isinstance(v, dict) else v).id)
    _members(s, org, g, [str(x) for x in current - wanted], add=False)
    _members(s, org, g, [str(x) for x in wanted - current], add=True)


_MEMBER_PATH = re.compile(r'^members\[value eq "([^"]+)"\]$', re.IGNORECASE)


def patch_group(s: Session, org: Organization, g: ScimGroup, ops: list) -> None:
    for op in ops or []:
        kind = str(op.get("op", "")).lower()
        path = str(op.get("path") or "").strip()
        value = op.get("value")
        if kind not in ("add", "replace", "remove"):
            raise ScimError(400, f"opération inconnue : {kind}", "invalidSyntax")
        m = _MEMBER_PATH.match(path)
        if m and kind == "remove":
            _members(s, org, g, [m.group(1)], add=False)
        elif path.lower() == "members":
            if kind == "add":
                _members(s, org, g, value if isinstance(value, list) else [value], add=True)
            elif kind == "remove":
                _members(s, org, g, value if isinstance(value, list) else [value], add=False)
            else:
                replace_group(s, org, g, {"members": value or []})
        elif path.lower() == "displayname" or (not path and isinstance(value, dict)):
            name = value.get("displayName") if isinstance(value, dict) else value
            if name:
                g.display_name = str(name)[:255]
                for uid in s.execute(select(ScimGroupMember.user_id).where(ScimGroupMember.group_id == g.id)).scalars():
                    sync_role(s, org, s.get(AppUser, uid))
        elif path.lower() == "externalid":
            g.external_id = str(value)[:255] if value else None


def delete_group(s: Session, org: Organization, g: ScimGroup) -> None:
    uids = list(s.execute(select(ScimGroupMember.user_id).where(ScimGroupMember.group_id == g.id)).scalars())
    s.delete(g)
    s.flush()
    for uid in uids:
        u = s.get(AppUser, uid)
        if u is not None:
            sync_role(s, org, u)
