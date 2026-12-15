"""Réglages de connexion d'une organisation (phase M, M5 — `docs/refonte/25-sso-ecoles.md`).

Réglés par l'admin IT de l'école (IT > Sign-in) ou par le super admin (console). Appliqués à chaque
connexion par `src/api/app.py` (retour d'un fournisseur, liens par e-mail) :

- `directory_reason` : un compte d'un domaine de l'école n'entre par Microsoft ou Google que si le
  jeton vient de l'annuaire rattaché (`tid` Entra, `hd` Workspace) ;
- `tenant_email` : dans le locataire Entra rattaché, l'e-mail du jeton est garanti par l'école
  elle-même (son domaine est prouvé chez Atlas), même sans le claim `xms_edov` ;
- `provider_allowed` : moyens de connexion autorisés pour les comptes des domaines de l'école ;
- `jit_create` : création d'un compte ENSEIGNANT à la première connexion, si l'école l'a choisi, et
  seulement si l'annuaire de l'école dit que la personne fait partie du PERSONNEL (`staff_signal`) :
  rôle d'application Entra, eduPersonAffiliation transmis par le courtier, ou domaine réservé au
  personnel. Le signal vient de l'annuaire, jamais de l'utilisateur (attribut verrouillé dans Keycloak).
"""
from __future__ import annotations

import re
import uuid
from typing import List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.base import Role, utcnow
from src.models.measurement import School
from src.models.org import AppUser, Membership, Organization
from src.models.sign_in_policy import DEFAULT_AFFILIATIONS, DEFAULT_ENTRA_ROLES, OrganizationSignInPolicy
from src.onboarding import domains as dom

# Moyens de connexion qu'une école peut autoriser ou interdire pour ses comptes.
PROVIDERS = ("schools", "google", "microsoft", "clever", "classlink", "uaepass", "email_link")
# M8 : rôles de l'éducation qui comptent comme « personnel » (Clever `user_type`, ClassLink `Role`).
# `[À CLARIFIER]` liste ClassLink à confirmer avec un compte développeur.
CLEVER_STAFF = {"teacher", "staff", "school_admin", "district_admin"}
CLASSLINK_STAFF = {"teacher", "staff", "tenant administrator", "school administrator", "administrator"}
_EDU_ID = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
_GUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class PolicyError(ValueError):
    """`reason` : tenant | google_domain | edu_id | providers | lockout | jit_domains | jit_school | jit_signal"""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def get(s: Session, org: Organization) -> Optional[OrganizationSignInPolicy]:
    return s.get(OrganizationSignInPolicy, org.id)


def usable_providers(s: Session, org: Organization) -> List[str]:
    """Moyens réellement utilisables par les comptes de l'école sur ce serveur."""
    from src.onboarding import school_sso_setup
    from src.rbac import oidc
    on = set(oidc.enabled_providers())
    out = [p for p in PROVIDERS if p != "email_link" and p in on]
    if "schools" in out and not school_sso_setup.is_active(s, org):
        out.remove("schools")
    return out + ["email_link"]


def payload(s: Session, org: Organization, web_base: str) -> dict:
    p = get(s, org)
    schools = s.execute(select(School).where(School.organization_id == org.id).order_by(School.name)).scalars()
    return {
        "entra_tenant_ids": list(p.entra_tenant_ids or []) if p else [],
        "google_domains": list(p.google_domains or []) if p else [],
        "clever_district_ids": list(p.clever_district_ids or []) if p else [],
        "classlink_tenant_ids": list(p.classlink_tenant_ids or []) if p else [],
        "allowed_providers": (list(p.allowed_providers) if p and p.allowed_providers is not None else None),
        "jit_enabled": bool(p and p.jit_enabled),
        "jit_domains": list(p.jit_domains or []) if p else [],
        "jit_school_id": str(p.jit_school_id) if p and p.jit_school_id else None,
        "jit_entra_roles": list(p.jit_entra_roles) if p and p.jit_entra_roles is not None else list(DEFAULT_ENTRA_ROLES),
        "jit_affiliations": list(p.jit_affiliations) if p and p.jit_affiliations is not None else list(DEFAULT_AFFILIATIONS),
        "jit_staff_only_domains": list(p.jit_staff_only_domains or []) if p else [],
        "portal_link": bool(p and p.portal_link),
        "portal_url": f"{web_base}/api/sso/portal/{org.id}",
        "options": {"domains": dom.verified_domains(s, org),
                    "schools": [{"id": str(x.id), "name": x.name} for x in schools],
                    "providers": list(PROVIDERS), "usable": usable_providers(s, org)},
    }


def save(s: Session, org: Organization, body: dict, *, by: Optional[uuid.UUID] = None) -> OrganizationSignInPolicy:
    """Valide puis enregistre les réglages. Ne commit pas."""
    verified = set(dom.verified_domains(s, org))
    tenants = []
    for t in body.get("entra_tenant_ids") or []:
        t = str(t).strip().lower()
        if not t:
            continue
        if not _GUID.match(t):
            raise PolicyError("tenant")
        if t not in tenants:
            tenants.append(t)
    gdoms = []
    for d in body.get("google_domains") or []:
        d = dom.clean(d)
        if d not in verified:
            raise PolicyError("google_domain")
        if d not in gdoms:
            gdoms.append(d)
    edu = {}
    for field in ("clever_district_ids", "classlink_tenant_ids"):
        vals = []
        for v in body.get(field) or []:
            v = str(v).strip()
            if not v:
                continue
            if not _EDU_ID.match(v) or len(vals) >= 10:
                raise PolicyError("edu_id")
            if v not in vals:
                vals.append(v)
        edu[field] = vals
    allowed = body.get("allowed_providers")
    if allowed is not None:
        allowed = [p for p in PROVIDERS if p in set(allowed)]
        if len(allowed) != len(set(body.get("allowed_providers") or [])) or not allowed:
            raise PolicyError("providers")
        # garde-fou : il reste au moins un moyen de connexion réellement utilisable
        if not set(allowed) & set(usable_providers(s, org)):
            raise PolicyError("lockout")
    jit = bool(body.get("jit_enabled"))
    jit_domains = [dom.clean(d) for d in body.get("jit_domains") or [] if dom.clean(d)]
    jit_school = body.get("jit_school_id")
    school_ids = {str(x) for x in s.execute(select(School.id).where(School.organization_id == org.id)).scalars()}
    roles = _labels(body.get("jit_entra_roles"), DEFAULT_ENTRA_ROLES)
    affiliations = [x.lower() for x in _labels(body.get("jit_affiliations"), DEFAULT_AFFILIATIONS)]
    staff_only = sorted({dom.clean(d) for d in body.get("jit_staff_only_domains") or [] if dom.clean(d)})
    if not set(staff_only) <= set(jit_domains):
        raise PolicyError("jit_domains")
    if jit:
        if not jit_domains or not set(jit_domains) <= verified:
            raise PolicyError("jit_domains")
        if not jit_school or str(jit_school) not in school_ids:
            raise PolicyError("jit_school")
    elif jit_school and str(jit_school) not in school_ids:
        raise PolicyError("jit_school")
    p = get(s, org)
    if p is None:
        p = OrganizationSignInPolicy(organization_id=org.id)
        s.add(p)
    p.entra_tenant_ids, p.google_domains, p.allowed_providers = tenants, gdoms, allowed
    p.clever_district_ids, p.classlink_tenant_ids = edu["clever_district_ids"], edu["classlink_tenant_ids"]
    p.jit_enabled, p.jit_domains = jit, sorted(set(jit_domains))
    p.jit_school_id = uuid.UUID(str(jit_school)) if jit_school else None
    p.jit_entra_roles, p.jit_affiliations, p.jit_staff_only_domains = roles, affiliations, staff_only
    p.portal_link = bool(body.get("portal_link"))
    p.updated_at, p.updated_by = utcnow(), by
    s.flush()
    return p


def _labels(values, default) -> List[str]:
    """Liste de libellés courts (rôles, affiliations). None : valeurs par défaut ; [] : aucune."""
    if values is None:
        return list(default)
    out = []
    for v in values:
        v = str(v).strip()
        if not v:
            continue
        if len(v) > 64 or len(out) >= 10:
            raise PolicyError("jit_signal")
        if v not in out:
            out.append(v)
    return out


# ---------- appliqué à la connexion ----------

def for_email(s: Session, email: Optional[str]) -> Tuple[Optional[Organization], Optional[OrganizationSignInPolicy]]:
    org = dom.org_for_email(s, email)
    return (org, get(s, org) if org is not None else None)


def _directory_of(provider_key: str, claims: dict) -> Optional[str]:
    """Identifiant de l'annuaire d'où vient le jeton : locataire Entra, district Clever, tenant
    ClassLink, domaine Google Workspace."""
    if provider_key == "microsoft":
        return str(claims.get("tid") or "").lower() or None
    if provider_key == "clever":
        return str(claims.get("district") or "") or None
    if provider_key == "classlink":
        return str(claims.get("tenant_id") or claims.get("TenantId") or "") or None
    if provider_key == "google":
        return dom.clean(claims.get("hd") or "") or None
    return None


def _bound(p: OrganizationSignInPolicy, provider_key: str) -> List[str]:
    return list({"microsoft": p.entra_tenant_ids, "clever": p.clever_district_ids,
                 "classlink": p.classlink_tenant_ids, "google": p.google_domains}.get(provider_key) or [])


def tenant_email(s: Session, provider_key: str, claims: dict) -> Optional[str]:
    """E-mail garanti par l'annuaire rattaché de l'école propriétaire de ce domaine (prouvé chez
    Atlas) : Microsoft sans `xms_edov`, Clever et ClassLink (qui n'envoient pas de vérification)."""
    if provider_key not in ("microsoft", "clever", "classlink"):
        return None
    got = _directory_of(provider_key, claims)
    keys = ("email", "preferred_username") if provider_key == "microsoft" else ("email",)
    for key in keys:
        v = claims.get(key)
        if isinstance(v, str) and "@" in v:
            email = v.strip().lower()
            _org, p = for_email(s, email)
            if p is not None and got and got in _bound(p, provider_key):
                return email
    return None


def directory_reason(s: Session, provider_key: str, claims: dict, email: Optional[str]) -> Optional[str]:
    """« directory » si l'école de ce domaine a rattaché son annuaire et que le jeton vient d'ailleurs."""
    if provider_key not in ("microsoft", "google", "clever", "classlink") or not email:
        return None
    _org, p = for_email(s, email)
    if p is None:
        return None
    bound = _bound(p, provider_key)
    if bound and _directory_of(provider_key, claims) not in bound:
        return "directory"
    return None


def _orgs_of(s: Session, user_id: uuid.UUID) -> List[Organization]:
    out = {}
    for m in s.execute(select(Membership).where(Membership.user_id == user_id)).scalars():
        oid = m.organization_id
        if oid is None and m.school_id is not None:
            sch = s.get(School, m.school_id)
            oid = sch.organization_id if sch else None
        if oid is not None and oid not in out:
            o = s.get(Organization, oid)
            if o is not None:
                out[oid] = o
    from src.models.measurement import Student
    for sid in s.execute(select(Student.school_id).where(Student.user_id == user_id, Student.deleted_at.is_(None))).scalars():
        sch = s.get(School, sid)
        if sch is not None and sch.organization_id not in out:
            o = s.get(Organization, sch.organization_id)
            if o is not None:
                out[o.id] = o
    return list(out.values())


def provider_allowed(s: Session, user: AppUser, provider_key: str) -> bool:
    """Le moyen de connexion est-il permis à ce compte ? Seules les écoles dont il est membre ET dont
    il porte un domaine prouvé imposent leurs règles (un parent à l'adresse personnelle n'est pas
    concerné). `generic` (fournisseur du déploiement) suit la même règle que `schools`."""
    key = "schools" if provider_key == "generic" else provider_key
    d = dom.domain_of_email(user.email)
    for org in _orgs_of(s, user.id):
        p = get(s, org)
        if p is None or p.allowed_providers is None:
            continue
        if d in dom.verified_domains(s, org) and key not in p.allowed_providers:
            return False
    return True


def _values(claim) -> List[str]:
    if isinstance(claim, str):
        claim = [claim]
    if not isinstance(claim, (list, tuple)):
        return []
    # eduPersonScopedAffiliation : « staff@school.ae » → « staff »
    return [str(x).split("@", 1)[0].strip().lower() for x in claim if isinstance(x, (str, int))]


def staff_signal(provider_key: str, claims: dict, p: OrganizationSignInPolicy, email: str) -> bool:
    """L'annuaire de l'école dit-il que cette personne fait partie du personnel ?

    - domaine réservé au personnel (choisi par l'IT) : le domaine suffit, tout fournisseur ;
    - Microsoft en direct : rôle d'application Entra (claim `roles`, attribué par l'admin, signé) ;
    - courtier des écoles : claim `affiliation` (eduPersonAffiliation de l'école, attribut verrouillé
      dans Keycloak) ou rôle d'application relayé ;
    - Google : aucun rôle dans le jeton → seulement par un domaine réservé au personnel."""
    if dom.domain_of_email(email) in (p.jit_staff_only_domains or []):
        return True
    roles = {r.lower() for r in (p.jit_entra_roles if p.jit_entra_roles is not None else DEFAULT_ENTRA_ROLES)}
    affiliations = {a.lower() for a in (p.jit_affiliations if p.jit_affiliations is not None else DEFAULT_AFFILIATIONS)}
    if provider_key == "microsoft":
        return bool(roles & set(_values(claims.get("roles"))))
    if provider_key == "clever":
        return bool(CLEVER_STAFF & set(_values(claims.get("user_type"))))
    if provider_key == "classlink":
        return bool(CLASSLINK_STAFF & set(_values(claims.get("role") or claims.get("Role"))))
    if provider_key in ("schools", "generic"):
        got = set()
        for c in ("affiliation", "affiliation_oid", "affiliation_scoped", "affiliation_scoped_oid", "roles"):
            got |= set(_values(claims.get(c)))
        return bool((affiliations | roles) & got)
    return False


def jit_create(s: Session, provider_key: str, email: str, first_name: Optional[str],
               claims: Optional[dict] = None) -> Optional[AppUser]:
    """Première connexion d'un compte inconnu : compte ENSEIGNANT créé si l'école l'a choisi pour ce
    domaine ET que son annuaire le dit membre du personnel (jamais un rôle d'administration).
    Ne commit pas ; journalisé par l'appelant."""
    org, p = for_email(s, email)
    if org is None or p is None or not p.jit_enabled or p.jit_school_id is None:
        return None
    if dom.domain_of_email(email) not in (p.jit_domains or []):
        return None
    if not staff_signal(provider_key, claims or {}, p, email):
        return None
    key = "schools" if provider_key == "generic" else provider_key
    if p.allowed_providers is not None and key not in p.allowed_providers:
        return None
    sch = s.get(School, p.jit_school_id)
    if sch is None or sch.organization_id != org.id:
        return None
    u = AppUser(email=email, first_name=first_name, created_via=f"jit:{key}"[:24])
    s.add(u)
    s.flush()
    s.add(Membership(user_id=u.id, role=Role.TEACHER, school_id=sch.id))
    s.flush()
    return u


def portal_target(s: Session, org: Organization) -> Optional[Tuple[str, dict]]:
    """Lien de portail : fournisseur à lancer et paramètres (`kc_idp_hint`, `domain_hint`, `hd`)."""
    from src.onboarding import school_sso_setup
    from src.rbac import oidc
    p = get(s, org)
    if p is None or not p.portal_link:
        return None
    allowed = p.allowed_providers
    ok = lambda k: oidc.get_provider(k) is not None and (allowed is None or k in allowed)  # noqa: E731
    for c in school_sso_setup.connections(s, org):
        if c.status == "active" and ok("schools"):
            return "schools", {"kc_idp_hint": c.idp_alias}
    if p.entra_tenant_ids and ok("microsoft"):
        doms = dom.verified_domains(s, org)
        return "microsoft", {"domain_hint": doms[0]} if doms else {}
    if p.google_domains and ok("google"):
        return "google", {"hd": p.google_domains[0]}
    if p.clever_district_ids and ok("clever"):
        return "clever", {"district_id": p.clever_district_ids[0]}      # saute le choix du district
    if p.classlink_tenant_ids and ok("classlink"):
        return "classlink", {}
    return None


# ---------- comptes créés à la première connexion (vus et désactivés par l'IT) ----------

def jit_accounts(s: Session, org: Organization) -> List[dict]:
    school_ids = set(s.execute(select(School.id).where(School.organization_id == org.id)).scalars())
    out = []
    rows = s.execute(select(AppUser, Membership).join(Membership, Membership.user_id == AppUser.id)
                     .where(AppUser.created_via.like("jit:%"), AppUser.deleted_at.is_(None))
                     .order_by(AppUser.email)).all()
    seen = set()
    for u, m in rows:
        if u.id in seen or m.school_id not in school_ids:
            continue
        seen.add(u.id)
        out.append({"id": str(u.id), "email": u.email, "first_name": u.first_name, "active": u.is_active,
                    "via": (u.created_via or "")[4:], "school_id": str(m.school_id)})
    return out


def set_jit_active(s: Session, org: Organization, user_id: uuid.UUID, active: bool) -> AppUser:
    """Désactive (ou réactive) un compte créé à la première connexion, dans cette organisation
    seulement. Désactiver ferme ses sessions. Ne commit pas ; journalisé par l'appelant."""
    if str(user_id) not in {a["id"] for a in jit_accounts(s, org)}:
        raise PolicyError("not_found")
    u = s.get(AppUser, user_id)
    u.is_active = active
    if not active:
        from src.rbac import sessions as auth_sessions
        auth_sessions.revoke_all(s, u.id, reason="deactivated")
    return u


def roster_match(s: Session, provider_key: str, claims: dict) -> Optional[AppUser]:
    """M8 : rapprochement avec l'annuaire OneRoster déjà synchronisé. ClassLink transmet le
    `SourcedId` OneRoster de la personne ; dans un tenant ClassLink rattaché à l'école, il désigne
    le compte que la synchronisation a créé (`app_user.external_ref`), même sans e-mail (élèves).
    Le compte doit appartenir à cette école."""
    if provider_key != "classlink":
        return None
    sid, got = claims.get("sourced_id") or claims.get("SourcedId"), _directory_of(provider_key, claims)
    if not sid or not got:
        return None
    from src.rbac.school_sso import user_in_org
    for p in s.execute(select(OrganizationSignInPolicy)).scalars():
        if got not in (p.classlink_tenant_ids or []):
            continue
        org = s.get(Organization, p.organization_id)
        for u in s.execute(select(AppUser).where(AppUser.external_ref == str(sid), AppUser.deleted_at.is_(None))).scalars():
            if org is not None and u.is_active and user_in_org(s, u.id, org):
                return u
    return None
