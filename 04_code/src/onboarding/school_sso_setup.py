"""Mise en place du SSO d'une école par son admin IT (phase M, M3 — `docs/refonte/25-sso-ecoles.md`).

Parcours : 1. l'IT choisit SAML ou OIDC et lit ce qu'il doit saisir chez son fournisseur (URL de
retour, identifiant d'entité…) ; 2. il donne à Atlas l'URL (ou le fichier) des métadonnées SAML, ou
l'URL de découverte OIDC avec l'identifiant et le secret du client ; Atlas crée le fournisseur dans
Keycloak, SANS orientation ; 3. il l'essaie avec son propre compte ; 4. seulement après un essai
réussi, il l'active : le domaine est orienté vers ce fournisseur.

Garde-fous : seulement un domaine PROUVÉ de l'organisation (M1) ; un essai n'est valable que pour
le compte qui l'a lancé et pour un e-mail de ce domaine ; aucun secret n'est gardé chez Atlas.
"""
from __future__ import annotations

import os
import uuid
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.base import utcnow
from src.models.org import Organization
from src.models.sso import OrganizationSSO
from src.onboarding import domains as dom

PROTOCOLS = ("saml", "oidc")


class SetupError(ValueError):
    """`reason` : unavailable | protocol | domain | source | oidc_fields | not_found | not_tested | keycloak"""

    def __init__(self, reason: str, detail: str = ""):
        super().__init__(reason)
        self.reason = reason
        self.detail = detail


def _admin():
    """Client d'administration Keycloak (monkeypatchable en test)."""
    from src.rbac.keycloak_admin import KeycloakAdmin
    return KeycloakAdmin.from_env()


def public_base() -> Optional[str]:
    base = os.environ.get("KC_PUBLIC_URL") or os.environ.get("KC_ADMIN_BASE_URL")
    return base.rstrip("/") if base else None


def realm() -> str:
    return os.environ.get("KC_SCHOOLS_REALM", "schools")


def alias_for(org: Organization, protocol: str) -> str:
    return f"school-{str(org.id)[:8]}-{protocol}"


def sp_values(org: Organization, protocol: str) -> dict:
    """Ce que l'IT doit saisir chez son fournisseur d'identité."""
    base = public_base()
    if not base:
        raise SetupError("unavailable")
    alias = alias_for(org, protocol)
    endpoint = f"{base}/realms/{realm()}/broker/{alias}/endpoint"
    if protocol == "saml":
        return {"protocol": "saml", "entity_id": f"{base}/realms/{realm()}", "acs_url": endpoint,
                "sp_metadata_url": f"{endpoint}/descriptor",
                "name_id_format": "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
                "attributes": ["email (mail)", "givenName", "sn"]}
    return {"protocol": "oidc", "redirect_uri": endpoint, "scopes": "openid email profile",
            "claims": ["email", "email_verified", "given_name", "family_name"]}


def connections(s: Session, org: Organization) -> List[OrganizationSSO]:
    return list(s.execute(select(OrganizationSSO).where(OrganizationSSO.organization_id == org.id)
                          .order_by(OrganizationSSO.created_at)).scalars())


def is_active(s: Session, org: Organization, *, domain: Optional[str] = None) -> bool:
    """Une connexion de l'école est-elle active (pour ce domaine, si donné) ?"""
    return any(c.status == "active" and (domain is None or c.domain == domain) for c in connections(s, org))


def payload(c: OrganizationSSO) -> dict:
    return {"id": str(c.id), "protocol": c.protocol, "domain": c.domain, "status": c.status,
            "source_url": c.source_url, "client_id": c.client_id,
            "tested_at": c.tested_at.isoformat() if c.tested_at else None,
            "activated_at": c.activated_at.isoformat() if c.activated_at else None,
            "last_error": c.last_error}


def save(s: Session, org: Organization, *, protocol: str, domain: str, source_url: Optional[str] = None,
         metadata_xml: Optional[str] = None, client_id: Optional[str] = None, client_secret: Optional[str] = None,
         by: Optional[uuid.UUID] = None) -> OrganizationSSO:
    """Crée ou remplace le fournisseur de l'école pour ce protocole, sans orientation. Ne commit pas."""
    if protocol not in PROTOCOLS:
        raise SetupError("protocol")
    d = dom.clean(domain)
    if d not in dom.verified_domains(s, org):
        raise SetupError("domain")
    if protocol == "saml" and not (source_url or metadata_xml):
        raise SetupError("source")
    if protocol == "oidc" and not (source_url and client_id and client_secret):
        raise SetupError("oidc_fields")
    if source_url and not source_url.lower().startswith("https://") and not _local_ok(source_url):
        raise SetupError("source", "https")
    kc = _admin()
    if kc is None:
        raise SetupError("unavailable")
    alias = alias_for(org, protocol)
    from src.rbac.keycloak_admin import KeycloakError
    try:
        kc_org = kc.ensure_org(str(org.id), org.name, dom.verified_domains(s, org))
        if protocol == "saml":
            cfg = kc.import_saml_metadata(source_url) if source_url else kc.import_saml_xml(metadata_xml)
            cfg.update({"nameIDPolicyFormat": "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
                        "principalType": "SUBJECT", "postBindingResponse": "true", "postBindingAuthnRequest": "true",
                        "wantAssertionsSigned": "true"})
            if source_url:
                cfg["metadataDescriptorUrl"] = source_url
            kc.ensure_idp(alias, "saml", org.name, cfg)
            kc.ensure_saml_attribute_mappers(alias)
            kc.ensure_staff_mappers(alias, "saml")
        else:
            kc.ensure_idp(alias, "oidc", org.name, {
                "useDiscovery": "true", "metadataDescriptorUrl": source_url, **kc.oidc_endpoints(source_url),
                "clientId": client_id, "clientSecret": client_secret, "clientAuthMethod": "client_secret_post",
                "defaultScope": "openid email profile", "pkceEnabled": "true", "pkceMethod": "S256",
                "validateSignature": "true", "useJwksUrl": "true"})
            kc.ensure_staff_mappers(alias, "oidc")
        kc.ensure_locked_attributes()             # le signal « personnel » n'est pas modifiable par l'utilisateur
        kc.link_idp(kc_org, alias, None)          # lié à l'organisation, mais pas encore orienté
    except KeycloakError as e:
        raise SetupError("keycloak", str(e)[:300])
    finally:
        kc.close()
    row = s.execute(select(OrganizationSSO).where(OrganizationSSO.idp_alias == alias)).scalar_one_or_none()
    if row is None:
        row = OrganizationSSO(organization_id=org.id, protocol=protocol, idp_alias=alias, created_by=by)
        s.add(row)
    was_active = row.status == "active"
    row.domain, row.source_url = d, source_url
    row.client_id = client_id if protocol == "oidc" else None
    row.status, row.tested_at, row.tested_by, row.activated_at, row.last_error = "draft", None, None, None, None
    s.flush()
    if was_active:
        # changer un fournisseur actif coupe l'orientation jusqu'au nouvel essai
        _route(org, row, enable=False)
    return row


def _local_ok(url: str) -> bool:
    """Essais locaux seulement (Keycloak de test en http://localhost)."""
    return os.environ.get("ATLAS_ENV", "dev") != "prod" and url.startswith(("http://localhost", "http://127.0.0.1"))


def get(s: Session, org: Organization, sso_id: uuid.UUID) -> OrganizationSSO:
    row = s.get(OrganizationSSO, sso_id)
    if row is None or row.organization_id != org.id:
        raise SetupError("not_found")
    return row


def record_test(s: Session, row: OrganizationSSO, *, user_id: uuid.UUID, email: Optional[str],
                error: Optional[str] = None) -> None:
    """Résultat d'un essai. Ne commit pas."""
    if error is None and email and dom.domain_of_email(email) == row.domain:
        row.status = "tested" if row.status != "active" else "active"
        row.tested_at, row.tested_by, row.last_error = utcnow(), user_id, None
    else:
        row.last_error = (error or "domain")[:200]


def activate(s: Session, org: Organization, row: OrganizationSSO, *, without_test: bool = False) -> None:
    """Oriente le domaine vers le fournisseur de l'école. Exige un essai réussi, sauf pour l'outil de
    l'équipe Atlas (`without_test`, journalisé par l'appelant). Ne commit pas."""
    if not without_test and (row.status not in ("tested", "active") or row.tested_at is None):
        raise SetupError("not_tested")
    _route(org, row, enable=True)
    row.status, row.activated_at = "active", row.activated_at or utcnow()


def deactivate(s: Session, org: Organization, row: OrganizationSSO) -> None:
    _route(org, row, enable=False)
    if row.status == "active":
        row.status = "tested"
    row.activated_at = None


def remove(s: Session, org: Organization, row: OrganizationSSO) -> None:
    kc = _admin()
    if kc is None:
        raise SetupError("unavailable")
    from src.rbac.keycloak_admin import KeycloakError
    try:
        kc.unroute_domain(str(org.id), row.domain, row.idp_alias)
        kc.remove_idp(row.idp_alias)
    except KeycloakError as e:
        raise SetupError("keycloak", str(e)[:300])
    finally:
        kc.close()
    s.delete(row)


def _route(org: Organization, row: OrganizationSSO, *, enable: bool) -> None:
    kc = _admin()
    if kc is None:
        raise SetupError("unavailable")
    from src.rbac.keycloak_admin import KeycloakError
    try:
        if enable:
            kc_org = kc.find_org(str(org.id))
            if kc_org is None:
                raise SetupError("keycloak", "organisation absente de Keycloak")
            kc.link_idp(kc_org, row.idp_alias, row.domain)
        else:
            kc.unroute_domain(str(org.id), row.domain, row.idp_alias)
    except KeycloakError as e:
        raise SetupError("keycloak", str(e)[:300])
    finally:
        kc.close()
