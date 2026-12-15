"""Administration du Keycloak courtier (phase M, M2 et M3 — `docs/refonte/25-sso-ecoles.md`).

Atlas tient Keycloak à jour pour chaque organisation cliente : une « organisation » Keycloak dont
l'alias est l'identifiant de l'organisation Atlas, ses domaines PROUVÉS chez Atlas (M1), et les
fournisseurs d'identité de l'école (OIDC ou SAML 2.0) liés à cette organisation, avec l'orientation
par domaine d'e-mail.

Accès : compte de service `atlas-admin` du royaume `schools` (identifiants client), limité à ce
royaume. Variables : `KC_ADMIN_BASE_URL` (ex. https://auth.atlaslearning.ae), `KC_SCHOOLS_REALM`
(défaut `schools`), `KC_ADMIN_CLIENT_ID` (défaut `atlas-admin`), `KC_ADMIN_CLIENT_SECRET`.
Aucun appel ne transporte de donnée d'élève : des noms d'organisation, des domaines, des réglages.
"""
from __future__ import annotations

import os
import time
from typing import Dict, List, Optional

import httpx

_TIMEOUT = 15.0


class KeycloakError(RuntimeError):
    pass


class KeycloakAdmin:
    def __init__(self, base_url: str, realm: str, client_id: str, client_secret: str,
                 transport: Optional[httpx.BaseTransport] = None):
        self.base = base_url.rstrip("/")
        self.realm = realm
        self.client_id = client_id
        self.client_secret = client_secret
        self._http = httpx.Client(timeout=_TIMEOUT, transport=transport)
        self._token: Optional[str] = None
        self._token_exp = 0.0

    # ---------- accès ----------

    @classmethod
    def from_env(cls) -> Optional["KeycloakAdmin"]:
        base = os.environ.get("KC_ADMIN_BASE_URL")
        secret = os.environ.get("KC_ADMIN_CLIENT_SECRET")
        if not base or not secret:
            return None
        return cls(base, os.environ.get("KC_SCHOOLS_REALM", "schools"),
                   os.environ.get("KC_ADMIN_CLIENT_ID", "atlas-admin"), secret)

    def _auth(self) -> Dict[str, str]:
        if not self._token or time.time() > self._token_exp - 30:
            r = self._http.post(f"{self.base}/realms/{self.realm}/protocol/openid-connect/token",
                                data={"grant_type": "client_credentials", "client_id": self.client_id,
                                      "client_secret": self.client_secret})
            if r.status_code != 200:
                raise KeycloakError(f"jeton d'administration refusé ({r.status_code})")
            j = r.json()
            self._token, self._token_exp = j["access_token"], time.time() + float(j.get("expires_in", 60))
        return {"Authorization": f"Bearer {self._token}"}

    def _url(self, path: str) -> str:
        return f"{self.base}/admin/realms/{self.realm}{path}"

    def _req(self, method: str, path: str, **kw) -> httpx.Response:
        headers = {**self._auth(), **kw.pop("headers", {})}
        r = self._http.request(method, self._url(path), headers=headers, **kw)
        if r.status_code >= 400:
            raise KeycloakError(f"{method} {path} → {r.status_code} {r.text[:200]}")
        return r

    # ---------- organisations ----------

    def find_org(self, alias: str) -> Optional[dict]:
        # `search` porte sur le nom et les domaines, pas sur l'alias : on parcourt la liste par pages.
        first = 0
        while True:
            page = self._req("GET", "/organizations", params={"first": first, "max": 200, "briefRepresentation": "false"}).json()
            hit = next((o for o in page if o.get("alias") == alias), None)
            if hit is not None or len(page) < 200:
                return hit
            first += 200

    def ensure_org(self, alias: str, name: str, domains: List[str]) -> dict:
        """Crée ou met à jour l'organisation (nom, domaines prouvés). Idempotent."""
        existing = self.find_org(alias)
        # garder l'orientation déjà réglée sur un domaine (fournisseur, redirection automatique)
        kept = {d["name"]: d for d in (existing or {}).get("domains", [])}
        body = {"name": name[:255], "alias": alias, "enabled": True,
                "domains": [{**kept.get(d, {}), "name": d, "verified": True} for d in sorted(set(domains))]}
        if existing is None:
            self._req("POST", "/organizations", json=body)
            existing = self.find_org(alias)
            if existing is None:
                raise KeycloakError("organisation introuvable après création")
            return existing
        self._req("PUT", f"/organizations/{existing['id']}", json={**existing, **body, "id": existing["id"]})
        return self.find_org(alias) or existing

    # ---------- fournisseurs d'identité des écoles ----------

    def import_saml_metadata(self, metadata_url: str) -> dict:
        """Lit les métadonnées SAML de l'école (URL), renvoie la configuration Keycloak."""
        r = self._req("POST", "/identity-provider/import-config", json={"providerId": "saml", "fromUrl": metadata_url})
        return r.json()

    def import_saml_xml(self, xml: str) -> dict:
        """Métadonnées SAML collées ou téléversées par l'IT (fichier XML)."""
        r = self._http.post(self._url("/identity-provider/import-config"), headers=self._auth(),
                            files={"file": ("metadata.xml", xml.encode("utf-8"), "text/xml")},
                            data={"providerId": "saml"})
        if r.status_code >= 400:
            raise KeycloakError(f"métadonnées SAML refusées ({r.status_code}) {r.text[:200]}")
        return r.json()

    def oidc_endpoints(self, discovery_url: str) -> dict:
        """Points d'accès d'un fournisseur OIDC, lus dans son document de découverte."""
        try:
            d = self._http.get(discovery_url).json()
            return {"issuer": d["issuer"], "authorizationUrl": d["authorization_endpoint"],
                    "tokenUrl": d["token_endpoint"], "jwksUrl": d["jwks_uri"],
                    "userInfoUrl": d.get("userinfo_endpoint", ""), "logoutUrl": d.get("end_session_endpoint", "")}
        except (httpx.HTTPError, KeyError, ValueError) as e:
            raise KeycloakError(f"découverte OIDC illisible : {e}")

    def unroute_domain(self, alias: str, domain: str, idp_alias: str) -> None:
        """Retire l'orientation automatique de ce domaine vers ce fournisseur (le lien reste)."""
        org = self.find_org(alias)
        if org is None:
            return
        doms = org.get("domains", [])
        changed = False
        for d in doms:
            if d.get("name") == domain and d.get("identityProviderAlias") == idp_alias:
                d["identityProviderAlias"], d["autoRedirect"] = None, False
                changed = True
        if changed:
            self._req("PUT", f"/organizations/{org['id']}", json={**org, "domains": doms})

    def ensure_idp(self, alias: str, provider_id: str, display_name: str, config: dict) -> None:
        """Crée ou remplace un fournisseur (`oidc` ou `saml`). L'e-mail est cru seulement parce que
        l'IdP est celui de l'école pour ses propres domaines (et Atlas revérifie le domaine)."""
        body = {"alias": alias, "providerId": provider_id, "displayName": display_name, "enabled": True,
                "trustEmail": True, "storeToken": False, "linkOnly": False, "hideOnLogin": True,
                "firstBrokerLoginFlowAlias": "first broker login", "config": {"syncMode": "FORCE", **config}}
        r = self._http.get(self._url(f"/identity-provider/instances/{alias}"), headers=self._auth())
        if r.status_code == 200:
            self._req("PUT", f"/identity-provider/instances/{alias}", json=body)
        else:
            self._req("POST", "/identity-provider/instances", json=body)

    def link_idp(self, org: dict, idp_alias: str, domain: Optional[str]) -> None:
        """Lie le fournisseur à l'organisation ; `domain` : orientation automatique pour ce domaine."""
        linked = self._req("GET", f"/organizations/{org['id']}/identity-providers").json()
        if not any(i.get("alias") == idp_alias for i in linked):
            self._req("POST", f"/organizations/{org['id']}/identity-providers", content=idp_alias.encode(),
                      headers={"Content-Type": "application/json"})
        if domain:
            # Keycloak 26.8 : l'orientation se règle sur le domaine de l'organisation
            cur = self.find_org(org["alias"]) or org
            doms = cur.get("domains", [])
            if not any(d.get("name") == domain for d in doms):
                doms.append({"name": domain, "verified": True})
            for d in doms:
                if d.get("name") == domain:
                    d["identityProviderAlias"], d["autoRedirect"] = idp_alias, True
            self._req("PUT", f"/organizations/{cur['id']}", json={**cur, "domains": doms})

    # Noms d'attributs SAML courants (LDAP, ADFS / Entra, eduPerson) → profil Keycloak.
    SAML_ATTRS = {
        "firstName": ["givenName", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname",
                      "urn:oid:2.5.4.42", "firstName"],
        "lastName": ["sn", "surname", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname",
                     "urn:oid:2.5.4.4", "lastName"],
        "email": ["email", "mail", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress",
                  "urn:oid:0.9.2342.19200300.100.1.3"],
    }

    def ensure_saml_attribute_mappers(self, idp_alias: str) -> int:
        """Importe prénom, nom et e-mail depuis les noms d'attributs SAML les plus répandus : sans
        eux, la première connexion demanderait à l'enseignant de retaper son nom. Idempotent."""
        have = {m["name"] for m in self._req("GET", f"/identity-provider/instances/{idp_alias}/mappers").json()}
        n = 0
        for user_attr, names in self.SAML_ATTRS.items():
            for attr in names:
                name = f"{user_attr} <- {attr}"[:255]
                if name in have:
                    continue
                self._req("POST", f"/identity-provider/instances/{idp_alias}/mappers", json={
                    "name": name, "identityProviderAlias": idp_alias, "identityProviderMapper": "saml-user-attribute-idp-mapper",
                    "config": {"syncMode": "FORCE", "attribute.name": attr, "user.attribute": user_attr,
                               "attribute.name.format": "ATTRIBUTE_FORMAT_BASIC" if ":" not in attr else "ATTRIBUTE_FORMAT_URI"}})
                n += 1
        return n

    # Signal « personnel » de l'annuaire de l'école (M5) : UN attribut Keycloak par nom d'attribut
    # source. Avec la synchronisation FORCE, deux mappeurs vers le même attribut s'effaceraient
    # (une source absente vide l'attribut). Atlas lit l'union des claims.
    STAFF_SAML = {
        "affiliation": "eduPersonAffiliation",
        "affiliation_oid": "urn:oid:1.3.6.1.4.1.5923.1.1.1.1",
        "affiliation_scoped": "eduPersonScopedAffiliation",
        "affiliation_scoped_oid": "urn:oid:1.3.6.1.4.1.5923.1.1.1.9",
        "school_roles": "http://schemas.microsoft.com/ws/2008/06/identity/claims/role",
    }
    STAFF_OIDC = {"affiliation": "eduperson_affiliation", "school_roles": "roles"}
    # Attributs que l'utilisateur ne peut ni voir ni modifier (écran « revoir mon profil », console
    # du compte) : seuls les mappeurs du fournisseur de l'école et les administrateurs les écrivent.
    LOCKED_ATTRS = ("affiliation", "affiliation_oid", "affiliation_scoped", "affiliation_scoped_oid", "school_roles",
                    "atlas_org")

    def ensure_username_mapper(self, idp_alias: str, protocol: str) -> bool:
        """Identifiant Keycloak des comptes venus de ce fournisseur : préfixé par l'alias de l'école.
        Le royaume du courtier est partagé : sans préfixe, deux écoles qui ont chacune un « jdoe »
        (ou un « itadmin ») se heurteraient à la première connexion. Idempotent."""
        name = "username (préfixé par l'école)"
        have = {m["name"] for m in self._req("GET", f"/identity-provider/instances/{idp_alias}/mappers").json()}
        if name in have:
            return False
        if protocol == "saml":
            kind, template = "saml-username-idp-mapper", "${ALIAS}.${NAMEID}"
        else:
            kind, template = "oidc-username-idp-mapper", "${ALIAS}.${CLAIM.sub}"
        self._req("POST", f"/identity-provider/instances/{idp_alias}/mappers", json={
            "name": name, "identityProviderAlias": idp_alias, "identityProviderMapper": kind,
            "config": {"syncMode": "IMPORT", "template": template, "target": "LOCAL"}})
        return True

    def ensure_staff_mappers(self, idp_alias: str, protocol: str) -> int:
        """Importe le signal « personnel » de l'école (eduPersonAffiliation, rôles). Idempotent."""
        have = {m["name"] for m in self._req("GET", f"/identity-provider/instances/{idp_alias}/mappers").json()}
        n = 0
        for user_attr, src in (self.STAFF_SAML if protocol == "saml" else self.STAFF_OIDC).items():
            name = f"{user_attr} <- {src}"[:255]
            if name in have:
                continue
            if protocol == "saml":
                cfg = {"syncMode": "FORCE", "attribute.name": src, "user.attribute": user_attr,
                       "attribute.name.format": "ATTRIBUTE_FORMAT_URI" if ":" in src else "ATTRIBUTE_FORMAT_BASIC"}
                kind = "saml-user-attribute-idp-mapper"
            else:
                cfg = {"syncMode": "FORCE", "claim": src, "user.attribute": user_attr}
                kind = "oidc-user-attribute-idp-mapper"
            self._req("POST", f"/identity-provider/instances/{idp_alias}/mappers", json={
                "name": name, "identityProviderAlias": idp_alias, "identityProviderMapper": kind, "config": cfg})
            n += 1
        return n

    def ensure_locked_attributes(self) -> int:
        """Déclare les attributs du signal « personnel » dans le profil utilisateur du royaume, en
        lecture et écriture réservées aux administrateurs. Idempotent."""
        cfg = self._req("GET", "/users/profile").json()
        attrs = cfg.setdefault("attributes", [])
        by_name = {a.get("name"): a for a in attrs}
        changed = 0
        locked = {"view": ["admin"], "edit": ["admin"]}
        for n in self.LOCKED_ATTRS:
            a = by_name.get(n)
            if a is None:
                attrs.append({"name": n, "displayName": n, "permissions": locked, "multivalued": True})
                changed += 1
            elif a.get("permissions") != locked:
                a["permissions"] = locked
                changed += 1
        if changed:
            self._req("PUT", "/users/profile", json=cfg)
        return changed

    # ---------- annuaire LDAP / Active Directory de l'école (M9) ----------

    _STORAGE = "org.keycloak.storage.UserStorageProvider"
    _LDAP_MAPPER = "org.keycloak.storage.ldap.mappers.LDAPStorageMapper"

    def realm_id(self) -> str:
        return self._req("GET", "").json()["id"]

    def test_ldap(self, url: str, bind_dn: str, bind_password: str, start_tls: bool = False) -> None:
        """Connexion puis authentification du compte de lecture, par Keycloak lui-même (c'est lui qui
        interrogera l'annuaire). Lève KeycloakError avec la raison."""
        for action in ("testConnection", "testAuthentication"):
            self._req("POST", "/testLDAPConnection", json={
                "action": action, "connectionUrl": url, "authType": "simple", "bindDn": bind_dn,
                "bindCredential": bind_password, "useTruststoreSpi": "always", "connectionTimeout": "8000",
                "startTls": "true" if start_tls else "false"})

    def find_component(self, name: str, ctype: str = _STORAGE) -> Optional[dict]:
        rows = self._req("GET", "/components", params={"type": ctype, "name": name}).json()
        return next((c for c in rows if c.get("name") == name), None)

    def ensure_ldap(self, name: str, org_alias: str, cfg: dict) -> str:
        """Crée ou met à jour la fédération LDAP de l'école, en LECTURE SEULE, puis ses mappeurs :
        attribut `atlas_org` fixé à l'organisation (verrouillé, lu par Atlas) et, si l'annuaire en a
        un, le signal « personnel » (`affiliation`). Renvoie l'identifiant du composant."""
        config = {k: [str(v)] for k, v in cfg.items() if v not in (None, "") and not k.startswith("_")}
        config.update({"editMode": ["READ_ONLY"], "enabled": ["true"], "importEnabled": ["true"],
                       "syncRegistrations": ["false"], "trustEmail": ["true"], "authType": ["simple"],
                       "useTruststoreSpi": ["always"], "pagination": ["true"], "cachePolicy": ["DEFAULT"]})
        body = {"name": name, "providerId": "ldap", "providerType": self._STORAGE, "parentId": self.realm_id(),
                "config": config}
        have = self.find_component(name)
        if have is None:
            r = self._req("POST", "/components", json=body)
            cid = r.headers.get("Location", "").rstrip("/").split("/")[-1] or self.find_component(name)["id"]
        else:
            cid = have["id"]
            self._req("PUT", f"/components/{cid}", json={**body, "id": cid})
        self._ensure_ldap_mapper(cid, "atlas_org (organisation Atlas)", "hardcoded-attribute-mapper",
                                 {"user.model.attribute": ["atlas_org"], "attribute.value": [org_alias]})
        aff = cfg.get("_affiliation_attr")
        if aff:
            self._ensure_ldap_mapper(cid, "affiliation (signal personnel)", "user-attribute-ldap-mapper",
                                     {"ldap.attribute": [aff], "user.model.attribute": ["affiliation"],
                                      "read.only": ["true"], "always.read.value.from.ldap": ["true"],
                                      "is.mandatory.in.ldap": ["false"], "is.binary.attribute": ["false"]})
        return cid

    def _ensure_ldap_mapper(self, parent: str, name: str, provider: str, config: dict) -> None:
        rows = self._req("GET", "/components", params={"parent": parent, "type": self._LDAP_MAPPER}).json()
        have = next((m for m in rows if m.get("name") == name), None)
        body = {"name": name, "providerId": provider, "providerType": self._LDAP_MAPPER, "parentId": parent,
                "config": config}
        if have is None:
            self._req("POST", "/components", json=body)
        else:
            self._req("PUT", f"/components/{have['id']}", json={**body, "id": have["id"]})

    def set_component_enabled(self, name: str, enabled: bool) -> None:
        have = self.find_component(name)
        if have is None:
            raise KeycloakError("annuaire absent du courtier")
        have.setdefault("config", {})["enabled"] = ["true" if enabled else "false"]
        self._req("PUT", f"/components/{have['id']}", json=have)

    def sync_ldap(self, component_id: str) -> dict:
        """Synchronisation complète (import des comptes de l'annuaire). Renvoie le bilan de Keycloak."""
        return self._req("POST", f"/user-storage/{component_id}/sync", params={"action": "triggerFullSync"}).json()

    def remove_component(self, name: str) -> None:
        have = self.find_component(name)
        if have is not None:
            r = self._http.delete(self._url(f"/components/{have['id']}"), headers=self._auth())
            if r.status_code not in (204, 404):
                raise KeycloakError(f"suppression de l'annuaire → {r.status_code}")

    def remove_idp(self, idp_alias: str) -> None:
        r = self._http.delete(self._url(f"/identity-provider/instances/{idp_alias}"), headers=self._auth())
        if r.status_code not in (204, 404):
            raise KeycloakError(f"suppression du fournisseur → {r.status_code}")

    # ---------- sessions (M7) ----------

    def delete_session(self, session_id: str) -> None:
        """Ferme une session utilisateur du royaume (claim `sid` du jeton). Déjà close : sans effet."""
        r = self._http.delete(self._url(f"/sessions/{session_id}"), headers=self._auth())
        if r.status_code not in (204, 404):
            raise KeycloakError(f"fermeture de session → {r.status_code}")

    def close(self) -> None:
        self._http.close()
