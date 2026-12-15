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
import re
import uuid
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.base import utcnow
from src.models.org import Organization
from src.models.sso import OrganizationSSO
from src.onboarding import domains as dom

PROTOCOLS = ("saml", "oidc", "ldap")
# M9 : réglages par type d'annuaire (Active Directory ou annuaire LDAP standard)
LDAP_VENDORS = {
    # identifiant de connexion = adresse complète (UPN ou mail) : unique entre écoles, là où
    # sAMAccountName ou uid (« jdoe ») se heurteraient dans le royaume partagé du courtier
    "ad": {"vendor": "ad", "usernameLDAPAttribute": "userPrincipalName", "rdnLDAPAttribute": "cn",
           "uuidLDAPAttribute": "objectGUID", "userObjectClasses": "person, organizationalPerson, user"},
    "other": {"vendor": "other", "usernameLDAPAttribute": "mail", "rdnLDAPAttribute": "uid",
              "uuidLDAPAttribute": "entryUUID", "userObjectClasses": "inetOrgPerson, organizationalPerson"},
}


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
    if protocol == "ldap":
        # l'école ouvre le port LDAPS de son annuaire aux seules adresses de sortie d'Atlas
        ips = [x.strip() for x in os.environ.get("ATLAS_EGRESS_IPS", "").split(",") if x.strip()]
        return {"protocol": "ldap", "egress_ips": ips, "port": 636,
                "account": "read-only service account (no write rights)",
                "attributes": ["mail", "givenName", "sn", "objectGUID / entryUUID"]}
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
            "last_error": c.last_error,
            "settings": dict(c.settings or {}) if c.protocol == "ldap" else None}


def save(s: Session, org: Organization, *, protocol: str, domain: str, source_url: Optional[str] = None,
         metadata_xml: Optional[str] = None, client_id: Optional[str] = None, client_secret: Optional[str] = None,
         ldap: Optional[dict] = None, by: Optional[uuid.UUID] = None) -> OrganizationSSO:
    """Crée ou remplace le fournisseur de l'école pour ce protocole, sans orientation. Ne commit pas."""
    if protocol not in PROTOCOLS:
        raise SetupError("protocol")
    d = dom.clean(domain)
    if d not in dom.verified_domains(s, org):
        raise SetupError("domain")
    if protocol == "ldap":
        return _save_ldap(s, org, d, url=source_url, bind_dn=client_id, bind_password=client_secret,
                          opts=ldap or {}, by=by)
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
            kc.ensure_username_mapper(alias, "saml")
            kc.ensure_saml_attribute_mappers(alias)
            kc.ensure_staff_mappers(alias, "saml")
        else:
            kc.ensure_idp(alias, "oidc", org.name, {
                "useDiscovery": "true", "metadataDescriptorUrl": source_url, **kc.oidc_endpoints(source_url),
                "clientId": client_id, "clientSecret": client_secret, "clientAuthMethod": "client_secret_post",
                "defaultScope": "openid email profile", "pkceEnabled": "true", "pkceMethod": "S256",
                "validateSignature": "true", "useJwksUrl": "true"})
            kc.ensure_username_mapper(alias, "oidc")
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


_DN = re.compile(r"^[^\x00-\x1f]{3,512}$")
_ATTR = re.compile(r"^[A-Za-z][A-Za-z0-9-]{0,63}$")


def _save_ldap(s: Session, org: Organization, domain: str, *, url: Optional[str], bind_dn: Optional[str],
               bind_password: Optional[str], opts: dict, by: Optional[uuid.UUID]) -> OrganizationSSO:
    """M9 : annuaire LDAP ou Active Directory de l'école, fédéré par Keycloak en LECTURE SEULE.

    LDAPS exigé (ou LDAP + StartTLS) ; LDAP en clair seulement pour un essai local hors production.
    Keycloak teste la connexion et le compte de lecture AVANT toute création. Le mot de passe du
    compte de lecture part directement dans Keycloak : Atlas ne le garde pas."""
    url = (url or "").strip()
    start_tls = bool(opts.get("start_tls"))
    low = url.lower()
    if not (low.startswith("ldaps://") or (low.startswith("ldap://") and (start_tls or _local_ok(url, "ldap")))):
        raise SetupError("source", "ldaps")
    users_dn = str(opts.get("users_dn") or "").strip()
    if not (bind_dn and bind_password and users_dn and _DN.match(bind_dn) and _DN.match(users_dn)):
        raise SetupError("ldap_fields")
    vendor = opts.get("vendor") or "ad"
    if vendor not in LDAP_VENDORS:
        raise SetupError("ldap_fields")
    flt = str(opts.get("user_filter") or "").strip()
    if flt and not (flt.startswith("(") and flt.endswith(")") and len(flt) <= 1024):
        raise SetupError("ldap_fields", "filter")
    aff = str(opts.get("affiliation_attr") or "").strip()
    if aff and not _ATTR.match(aff):
        raise SetupError("ldap_fields", "attribute")
    kc = _admin()
    if kc is None:
        raise SetupError("unavailable")
    name = alias_for(org, "ldap")
    from src.rbac.keycloak_admin import KeycloakError
    imported = None
    try:
        try:
            kc.test_ldap(url, bind_dn, bind_password, start_tls)
        except KeycloakError as e:
            raise SetupError("ldap_connect", str(e)[:300])
        kc.ensure_org(str(org.id), org.name, dom.verified_domains(s, org))
        cid = kc.ensure_ldap(name, str(org.id), {
            **LDAP_VENDORS[vendor], "connectionUrl": url, "bindDn": bind_dn, "bindCredential": bind_password,
            "usersDn": users_dn, "searchScope": "2", "startTls": "true" if start_tls else "false",
            "customUserSearchFilter": flt, "_affiliation_attr": aff})
        kc.ensure_locked_attributes()
        try:
            res = kc.sync_ldap(cid)
            imported = int(res.get("added", 0)) + int(res.get("updated", 0))
        except (KeycloakError, ValueError, TypeError):
            imported = None                       # la synchronisation se refera à la connexion
    except KeycloakError as e:
        raise SetupError("keycloak", str(e)[:300])
    finally:
        kc.close()
    row = s.execute(select(OrganizationSSO).where(OrganizationSSO.idp_alias == name)).scalar_one_or_none()
    if row is None:
        row = OrganizationSSO(organization_id=org.id, protocol="ldap", idp_alias=name, created_by=by)
        s.add(row)
    row.domain, row.source_url, row.client_id = domain, url, bind_dn
    row.settings = {"users_dn": users_dn, "vendor": vendor, "user_filter": flt or None,
                    "affiliation_attr": aff or None, "start_tls": start_tls, "imported": imported}
    row.status, row.tested_at, row.tested_by, row.activated_at, row.last_error = "draft", None, None, None, None
    s.flush()
    return row


def _local_ok(url: str, scheme: str = "http") -> bool:
    """Essais locaux seulement (Keycloak ou annuaire de test sur localhost)."""
    return os.environ.get("ATLAS_ENV", "dev") != "prod" and url.startswith((f"{scheme}://localhost", f"{scheme}://127.0.0.1"))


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
        if row.protocol == "ldap":
            kc.remove_component(row.idp_alias)       # M9 : fédération retirée, comptes importés compris
        else:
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
        if row.protocol == "ldap":
            # M9 : pas d'orientation pour un annuaire ; désactiver coupe les connexions par l'annuaire
            kc.set_component_enabled(row.idp_alias, enable)
            return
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
