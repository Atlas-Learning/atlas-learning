"""Réglages de connexion d'une organisation (phase M, M5 — `docs/refonte/25-sso-ecoles.md`).

Réglés par l'admin IT de l'école (IT > Sign-in) ou par le super admin (console). Appliqués à chaque
connexion par `src/api/app.py` (retour d'un fournisseur, liens par e-mail) :

- `directory_reason` : un compte d'un domaine de l'école n'entre par Microsoft ou Google que si le
  jeton vient de l'annuaire rattaché (`tid` Entra, `hd` Workspace) ;
- `tenant_email` : dans le locataire Entra rattaché, l'e-mail du jeton est garanti par l'école
  elle-même (son domaine est prouvé chez Atlas), même sans le claim `xms_edov` ;
- `provider_allowed` : moyens de connexion autorisés pour les comptes des domaines de l'école ;
- `jit_create` : création d'un compte ENSEIGNANT à la première connexion, si l'école l'a choisi.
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
from src.models.sign_in_policy import OrganizationSignInPolicy
from src.onboarding import domains as dom

# Moyens de connexion qu'une école peut autoriser ou interdire pour ses comptes.
PROVIDERS = ("schools", "google", "microsoft", "uaepass", "email_link")
_GUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class PolicyError(ValueError):
    """`reason` : tenant | google_domain | providers | lockout | jit_domains | jit_school"""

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
        "allowed_providers": (list(p.allowed_providers) if p and p.allowed_providers is not None else None),
        "jit_enabled": bool(p and p.jit_enabled),
        "jit_domains": list(p.jit_domains or []) if p else [],
        "jit_school_id": str(p.jit_school_id) if p and p.jit_school_id else None,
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
    p.jit_enabled, p.jit_domains = jit, sorted(set(jit_domains))
    p.jit_school_id = uuid.UUID(str(jit_school)) if jit_school else None
    p.portal_link = bool(body.get("portal_link"))
    p.updated_at, p.updated_by = utcnow(), by
    s.flush()
    return p


# ---------- appliqué à la connexion ----------

def for_email(s: Session, email: Optional[str]) -> Tuple[Optional[Organization], Optional[OrganizationSignInPolicy]]:
    org = dom.org_for_email(s, email)
    return (org, get(s, org) if org is not None else None)


def tenant_email(s: Session, provider_key: str, claims: dict) -> Optional[str]:
    """Microsoft sans `xms_edov` : l'e-mail est digne de foi si le jeton vient du locataire Entra que
    l'école propriétaire de ce domaine (prouvé chez Atlas) a rattaché."""
    if provider_key != "microsoft":
        return None
    tid = str(claims.get("tid") or "").lower()
    for key in ("email", "preferred_username"):
        v = claims.get(key)
        if isinstance(v, str) and "@" in v:
            email = v.strip().lower()
            _org, p = for_email(s, email)
            if p is not None and tid and tid in (p.entra_tenant_ids or []):
                return email
    return None


def directory_reason(s: Session, provider_key: str, claims: dict, email: Optional[str]) -> Optional[str]:
    """« directory » si l'école de ce domaine a rattaché son annuaire et que le jeton vient d'ailleurs."""
    if provider_key not in ("microsoft", "google") or not email:
        return None
    _org, p = for_email(s, email)
    if p is None:
        return None
    if provider_key == "microsoft" and p.entra_tenant_ids:
        if str(claims.get("tid") or "").lower() not in p.entra_tenant_ids:
            return "directory"
    if provider_key == "google" and p.google_domains:
        if dom.clean(claims.get("hd") or "") not in p.google_domains:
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


def jit_create(s: Session, provider_key: str, email: str, first_name: Optional[str]) -> Optional[AppUser]:
    """Première connexion d'un compte inconnu : compte ENSEIGNANT créé si l'école l'a choisi pour ce
    domaine (jamais un rôle d'administration). Ne commit pas ; journalisé par l'appelant."""
    org, p = for_email(s, email)
    if org is None or p is None or not p.jit_enabled or p.jit_school_id is None:
        return None
    if dom.domain_of_email(email) not in (p.jit_domains or []):
        return None
    key = "schools" if provider_key == "generic" else provider_key
    if p.allowed_providers is not None and key not in p.allowed_providers:
        return None
    sch = s.get(School, p.jit_school_id)
    if sch is None or sch.organization_id != org.id:
        return None
    u = AppUser(email=email, first_name=first_name)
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
    return None
