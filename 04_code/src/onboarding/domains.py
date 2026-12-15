"""Domaines d'e-mail d'une organisation (phase M, M1 — `docs/refonte/25-sso-ecoles.md`).

Un groupe scolaire peut avoir plusieurs domaines (`school.ae`, `school.edu.ae`…). Un domaine n'a
d'effet qu'une fois PROUVÉ :
- par un enregistrement DNS TXT `_atlas-verify.<domaine>` contenant `atlas-verify=<jeton>` (l'IT de
  l'école ou le super admin) ;
- ou parce que le super admin Atlas l'a déclaré lui-même (il a vérifié hors ligne) ;
- ou à l'embarquement Google Workspace, où l'administrateur du domaine s'est authentifié.

Un domaine public de messagerie (gmail.com, outlook.com…) n'est jamais accepté : il ne désigne pas
une école, et l'accepter orienterait ou rattacherait n'importe qui.

Toutes les décisions « à quelle organisation appartient cet e-mail ? » passent par `org_for_email`,
qui ne regarde que les domaines prouvés.
"""
from __future__ import annotations

import re
import secrets
import uuid
from typing import Callable, Iterable, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.base import utcnow
from src.models.org import Organization, OrganizationDomain

TXT_PREFIX = "_atlas-verify"
TXT_VALUE = "atlas-verify="

# Domaines publics : jamais rattachés à une organisation (liste courte et volontairement prudente).
PUBLIC_DOMAINS = frozenset({
    "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
    "yahoo.fr", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "gmx.com",
    "gmx.net", "mail.com", "yandex.com", "zoho.com", "hotmail.fr", "outlook.fr", "live.fr", "orange.fr",
    "free.fr", "sfr.fr", "laposte.net", "qq.com", "163.com",
})

_DOMAIN_RE = re.compile(r"^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$")


class DomainError(ValueError):
    """`reason` : invalid | public | taken | not_found | last_primary"""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def clean(domain: Optional[str]) -> str:
    d = (domain or "").strip().lower().rstrip(".")
    if d.startswith("@"):
        d = d[1:]
    if "@" in d:
        d = d.rsplit("@", 1)[-1]
    return d


def domain_of_email(email: Optional[str]) -> str:
    return clean((email or "").rsplit("@", 1)[-1]) if email and "@" in email else ""


def validate(domain: str) -> str:
    d = clean(domain)
    if not _DOMAIN_RE.match(d):
        raise DomainError("invalid")
    if d in PUBLIC_DOMAINS:
        raise DomainError("public")
    return d


def txt_name(domain: str) -> str:
    return f"{TXT_PREFIX}.{domain}"


def txt_value(row: OrganizationDomain) -> str:
    return f"{TXT_VALUE}{row.verification_token}"


def payload(row: OrganizationDomain, primary: Optional[str] = None) -> dict:
    return {
        "id": str(row.id), "domain": row.domain, "verified": row.verified_at is not None,
        "verified_at": row.verified_at.isoformat() if row.verified_at else None, "method": row.method,
        "primary": primary is not None and row.domain == primary,
        "txt_name": txt_name(row.domain), "txt_value": txt_value(row),
    }


def ensure_primary(s: Session, org: Organization) -> None:
    """Le domaine principal posé directement (démo, anciennes données) a aussi sa ligne, prouvée. Ne commit pas."""
    d = clean(org.domain)
    if not d or d in PUBLIC_DOMAINS:
        return
    if s.execute(select(OrganizationDomain.id).where(OrganizationDomain.domain == d)).first() is None:
        s.add(OrganizationDomain(organization_id=org.id, domain=d, verification_token=secrets.token_hex(16),
                                 verified_at=utcnow(), method="legacy"))
        s.flush()


def list_for(s: Session, org: Organization) -> List[OrganizationDomain]:
    return list(s.execute(select(OrganizationDomain).where(OrganizationDomain.organization_id == org.id)
                          .order_by(OrganizationDomain.created_at, OrganizationDomain.domain)).scalars())


def verified_domains(s: Session, org: Organization) -> List[str]:
    """Domaines prouvés, domaine principal compris : `organization.domain` n'est réglable que par le
    super admin ou à l'embarquement Google Workspace (administrateur authentifié)."""
    out = [r.domain for r in list_for(s, org) if r.verified_at is not None]
    primary = clean(org.domain)
    if primary and primary not in out and primary not in PUBLIC_DOMAINS:
        out.insert(0, primary)
    return out


def add(s: Session, org: Organization, domain: str, *, by: Optional[uuid.UUID] = None,
        trusted: Optional[str] = None) -> OrganizationDomain:
    """Ajoute un domaine. `trusted` (`super_admin` | `google_admin`) le marque prouvé d'emblée ;
    sinon il attend la preuve DNS. Ne commit pas."""
    d = validate(domain)
    holder = s.execute(select(Organization.id).where(Organization.domain == d, Organization.id != org.id,
                                                     Organization.deleted_at.is_(None))).first()
    if holder is not None:
        raise DomainError("taken")
    existing = s.execute(select(OrganizationDomain).where(OrganizationDomain.domain == d)).scalar_one_or_none()
    if existing is not None:
        if existing.organization_id != org.id:
            raise DomainError("taken")
        if trusted and existing.verified_at is None:
            existing.verified_at, existing.method = utcnow(), trusted
        return existing
    row = OrganizationDomain(organization_id=org.id, domain=d, verification_token=secrets.token_hex(16),
                             created_by=by)
    if trusted:
        row.verified_at, row.method = utcnow(), trusted
    s.add(row)
    s.flush()
    if not org.domain and row.verified_at is not None:
        org.domain = d                       # premier domaine prouvé : domaine principal
    return row


def remove(s: Session, org: Organization, domain_id: uuid.UUID) -> str:
    row = s.get(OrganizationDomain, domain_id)
    if row is None or row.organization_id != org.id:
        raise DomainError("not_found")
    d = row.domain
    s.delete(row)
    s.flush()
    if org.domain == d:
        nxt = next((r for r in list_for(s, org) if r.verified_at is not None), None)
        org.domain = nxt.domain if nxt else None
    return d


Resolver = Callable[[str], Iterable[str]]


def _dns_txt(name: str) -> List[str]:
    import dns.resolver  # dnspython
    try:
        answers = dns.resolver.resolve(name, "TXT", lifetime=5.0)
    except Exception:            # NXDOMAIN, NoAnswer, délai : pas de preuve
        return []
    out = []
    for rdata in answers:
        out.append(b"".join(rdata.strings).decode("utf-8", "replace"))
    return out


_resolver: Resolver = _dns_txt


def set_resolver(fn: Optional[Resolver]) -> None:
    """Tests : remplace la résolution DNS (None = vraie résolution)."""
    global _resolver
    _resolver = fn or _dns_txt


def verify(s: Session, org: Organization, domain_id: uuid.UUID) -> OrganizationDomain:
    """Cherche l'enregistrement TXT ; le domaine devient prouvé s'il porte le bon jeton. Ne commit pas."""
    row = s.get(OrganizationDomain, domain_id)
    if row is None or row.organization_id != org.id:
        raise DomainError("not_found")
    if row.verified_at is None:
        expected = txt_value(row)
        if any(v.strip().strip('"') == expected for v in _resolver(txt_name(row.domain))):
            row.verified_at, row.method = utcnow(), "dns"
            if not org.domain:
                org.domain = row.domain
    return row


def org_for_email(s: Session, email: Optional[str]) -> Optional[Organization]:
    """Organisation qui détient le domaine PROUVÉ de cet e-mail, ou None."""
    d = domain_of_email(email)
    return org_for_domain(s, d)


def org_for_domain(s: Session, domain: Optional[str]) -> Optional[Organization]:
    d = clean(domain)
    if not d or d in PUBLIC_DOMAINS:
        return None
    row = s.execute(select(OrganizationDomain).where(OrganizationDomain.domain == d,
                                                     OrganizationDomain.verified_at.isnot(None))).scalar_one_or_none()
    if row is not None:
        org = s.get(Organization, row.organization_id)
        return org if org is not None and org.deleted_at is None else None
    # domaine principal posé par le super admin ou l'embarquement Google (voir verified_domains)
    return s.execute(select(Organization).where(Organization.domain == d,
                                                Organization.deleted_at.is_(None))).scalars().first()
