"""SSO OIDC (Epic 6) — seul mode d'authentification (plus de comptes directs).

Flux Authorization Code. La preuve d'identité repose sur la **validation cryptographique
du ID token** (`validate_id_token`) : signature RS256/ES256 vérifiée contre les clés
publiques de l'IdP (JWKS), plus `iss` / `aud` / `exp` / `nonce` (anti-rejeu). C'est ce
qu'attend une revue sécurité d'un « OIDC réel » ; l'appel `userinfo` ne sert plus que de
complément optionnel (ex. nom d'affichage), jamais de preuve d'identité.

Providers activés par variables d'environnement (rien en dur, rien de secret versionné) :
  OIDC_<PROVIDER>_CLIENT_ID, OIDC_<PROVIDER>_CLIENT_SECRET
  OIDC_<PROVIDER>_ISSUER (override ; presets google/microsoft sinon)
Un provider sans client_id/secret est simplement « non configuré » → 404 côté API.
"""
from __future__ import annotations

import base64
import os
import re
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urlencode

import httpx

_HTTP_TIMEOUT = 10.0
# Algorithmes de signature acceptés pour le ID token. RS256 = Google/Microsoft ;
# ES256 toléré pour les IdP génériques modernes. Jamais "none" ni HS* (clé symétrique).
_ID_TOKEN_ALGS = ["RS256", "ES256"]
_CLOCK_LEEWAY_S = 60  # tolérance de dérive d'horloge pour exp/iat


@dataclass(frozen=True)
class Provider:
    key: str
    issuer: str
    client_id: str
    client_secret: str
    scopes: str = "openid email profile"
    # Source d'identité : "id_token" = preuve cryptographique (signature JWKS), défaut sûr
    # pour Entra/Google/IdP conformes. "userinfo" = identité via l'endpoint userinfo over
    # TLS, UNIQUEMENT pour les IdP qui n'émettent pas de id_token signé standard (UAE PASS).
    identity_source: str = "id_token"
    acr_values: Optional[str] = None          # niveau d'assurance (UAE PASS : SOP)
    static_discovery: Optional[dict] = None    # endpoints fixes (IdP sans .well-known)
    # PKCE S256 (RFC 7636) : défaut pour les IdP conformes ; coupé pour ceux qui ne le prennent
    # pas en charge de façon documentée (UAE PASS, Clever, ClassLink).
    pkce: bool = True


# UAE PASS : SSO national (public + privé EAU). N'expose pas de .well-known/JWKS standard →
# endpoints fixes + identité via userinfo. Environnement stg/prod, override possible.
_UAEPASS_HOSTS = {
    "production": "https://id.uaepass.ae/idshub",
    "staging": "https://stg-id.uaepass.ae/idshub",
}
# acr web par défaut (SOP1, niveau « low ») ; scope profil général documenté par UAE PASS.
_UAEPASS_ACR = "urn:safelayer:tws:policies:authentication:level:low"
_UAEPASS_SCOPE = "urn:uae:digitalid:profile:general"


def _uaepass_issuer() -> str:
    override = os.environ.get("OIDC_UAEPASS_ISSUER")
    if override:
        return override.rstrip("/")
    env = os.environ.get("OIDC_UAEPASS_ENV", "production").lower()
    return _UAEPASS_HOSTS.get(env, _UAEPASS_HOSTS["production"])


def _uaepass_discovery(issuer: str) -> dict:
    return {
        "issuer": issuer,
        "authorization_endpoint": f"{issuer}/authorize",
        "token_endpoint": f"{issuer}/token",
        "userinfo_endpoint": f"{issuer}/userinfo",
        "end_session_endpoint": f"{issuer}/logout",
    }


# Phase M (M8) : fournisseurs de l'éducation pour les écoles de programme américain.
# Clever : OIDC conforme (découverte, id_token signé ; claims `district`, `user_type`).
# ClassLink : OAuth2, identité par l'endpoint « my/info » (champs TenantId, UserId, SourcedId,
# Email, Role…). `[À CLARIFIER]` noms de champs et portées à confirmer avec un compte
# développeur ClassLink ; tout est surchargeable par variable d'environnement.
_CLASSLINK_BASE = "https://launchpad.classlink.com"


def _classlink_discovery() -> dict:
    return {
        "issuer": os.environ.get("OIDC_CLASSLINK_ISSUER", _CLASSLINK_BASE).rstrip("/"),
        "authorization_endpoint": os.environ.get("OIDC_CLASSLINK_AUTH_URL", f"{_CLASSLINK_BASE}/oauth2/v2/auth"),
        "token_endpoint": os.environ.get("OIDC_CLASSLINK_TOKEN_URL", f"{_CLASSLINK_BASE}/oauth2/v2/token"),
        "userinfo_endpoint": os.environ.get("OIDC_CLASSLINK_USERINFO_URL", "https://nodeapi.classlink.com/v2/my/info"),
    }


def _issuer_for(key: str) -> Optional[str]:
    """Issuer preset pour les providers connus (override possible par env)."""
    override = os.environ.get(f"OIDC_{key.upper()}_ISSUER")
    if override:
        return override.rstrip("/")
    if key == "google":
        return "https://accounts.google.com"
    if key == "microsoft":
        tenant = os.environ.get("OIDC_MICROSOFT_TENANT", "common")
        return f"https://login.microsoftonline.com/{tenant}/v2.0"
    if key == "uaepass":
        return _uaepass_issuer()
    if key == "clever":
        return "https://clever.com"
    if key == "classlink":
        return _CLASSLINK_BASE
    return None


def get_provider(key: str) -> Optional[Provider]:
    """Provider configuré, ou None si client_id/secret absents (= non activé)."""
    key = key.lower()
    cid = os.environ.get(f"OIDC_{key.upper()}_CLIENT_ID")
    csec = os.environ.get(f"OIDC_{key.upper()}_CLIENT_SECRET")
    issuer = _issuer_for(key)
    if not cid or not csec or not issuer:
        return None
    if key == "schools":
        # Phase M (M2) : Keycloak d'Atlas, courtier des SSO d'écoles (SAML, OIDC, LDAP en amont).
        # La portée `organization` ajoute l'organisation Keycloak (= organisation Atlas) au jeton.
        return Provider(key, issuer, cid, csec, scopes="openid email profile organization")
    if key == "uaepass":
        # UAE PASS : identité via userinfo (pas de id_token signé), endpoints fixes, acr SOP.
        return Provider(key, issuer, cid, csec, scopes=_UAEPASS_SCOPE,
                        identity_source="userinfo", acr_values=_UAEPASS_ACR,
                        static_discovery=_uaepass_discovery(issuer), pkce=False)
    if key == "clever":
        return Provider(key, issuer, cid, csec, scopes=os.environ.get("OIDC_CLEVER_SCOPES", "openid email profile"),
                        pkce=False)
    if key == "classlink":
        return Provider(key, issuer, cid, csec, scopes=os.environ.get("OIDC_CLASSLINK_SCOPES", "profile oneroster"),
                        identity_source="userinfo", static_discovery=_classlink_discovery(), pkce=False)
    return Provider(key, issuer, cid, csec)


def enabled_providers() -> list[str]:
    """Clés des providers activés (pour piloter les boutons SSO du front)."""
    return [k for k in ("google", "microsoft", "uaepass", "clever", "classlink", "schools", "generic")
            if get_provider(k) is not None]


# --- Discovery (cache process : les endpoints d'un IdP ne bougent pas) ---

_disco_cache: dict[str, dict] = {}


def discovery(provider: Provider) -> dict:
    # IdP sans .well-known (UAE PASS) : endpoints fixes fournis par le provider.
    if provider.static_discovery is not None:
        return provider.static_discovery
    if provider.issuer not in _disco_cache:
        url = f"{provider.issuer}/.well-known/openid-configuration"
        r = httpx.get(url, timeout=_HTTP_TIMEOUT)
        r.raise_for_status()
        _disco_cache[provider.issuer] = r.json()
    return _disco_cache[provider.issuer]


def authorize_url(provider: Provider, redirect_uri: str, state: str,
                  *, scopes: Optional[str] = None, nonce: Optional[str] = None,
                  login_hint: Optional[str] = None, extra: Optional[dict] = None) -> str:
    d = discovery(provider)
    params = {
        "response_type": "code",
        "client_id": provider.client_id,
        "redirect_uri": redirect_uri,
        "scope": scopes or provider.scopes,
        "state": state,
    }
    # nonce : lie la requête d'autorisation au ID token renvoyé (anti-rejeu). Revérifié
    # dans validate_id_token. On le passe systématiquement quand on en a un.
    if nonce:
        params["nonce"] = nonce
        # PKCE S256 : le code n'est échangeable qu'avec le vérificateur que seul Atlas recalcule
        if provider.pkce:
            params["code_challenge"] = pkce_challenge(pkce_verifier(nonce))
            params["code_challenge_method"] = "S256"
    # acr_values : niveau d'assurance exigé (UAE PASS : SOP). Posé par le provider.
    if provider.acr_values:
        params["acr_values"] = provider.acr_values
    # Phase M (M4) : e-mail déjà saisi chez Atlas → le courtier oriente directement vers l'IdP de l'école
    if login_hint:
        params["login_hint"] = login_hint
    # Phase M (M3) : paramètres propres au courtier (kc_idp_hint pour l'essai d'une connexion d'école)
    if extra:
        params.update({k: v for k, v in extra.items() if v})
    # access_type=offline + prompt=consent : nécessaire pour obtenir le consentement complet
    # (et un refresh token) sur les scopes admin demandés à l'onboarding.
    if scopes:
        params["access_type"] = "offline"
        params["prompt"] = "consent"
    return f"{d['authorization_endpoint']}?{urlencode(params)}"


def pkce_verifier(nonce: str) -> str:
    """Vérificateur PKCE dérivé du `nonce` (déjà signé dans le `state`) et de la clé du serveur :
    rien à garder entre le départ et le retour, et personne d'autre ne peut le recalculer.
    43 caractères base64url, dans la plage de la RFC 7636 (43 à 128)."""
    import hashlib
    import hmac
    from src.rbac.auth import _secret
    digest = hmac.new(_secret(), b"pkce:" + nonce.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def pkce_challenge(verifier: str) -> str:
    import hashlib
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


def exchange_code(provider: Provider, code: str, redirect_uri: str, code_verifier: Optional[str] = None) -> dict:
    d = discovery(provider)
    data = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
        "client_id": provider.client_id,
        "client_secret": provider.client_secret,
    }
    if code_verifier:
        data["code_verifier"] = code_verifier
    r = httpx.post(
        d["token_endpoint"],
        data=data,
        headers={"Accept": "application/json"},
        timeout=_HTTP_TIMEOUT,
    )
    r.raise_for_status()
    return r.json()


def fetch_userinfo(provider: Provider, access_token: str) -> dict:
    d = discovery(provider)
    r = httpx.get(
        d["userinfo_endpoint"],
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=_HTTP_TIMEOUT,
    )
    r.raise_for_status()
    return r.json()


# --- Validation cryptographique du ID token (preuve d'identité) -----------------------------
#
# PyJWT + cryptography (RS256/ES256, impossible en stdlib pur) sont importés PARESSEUSEMENT,
# comme google-auth dans le rostering : le module s'importe sans la lib, et les chemins de
# test qui ne valident pas de token n'en dépendent pas.

_jwk_clients: dict = {}  # cache par jwks_uri (les clés d'un IdP changent rarement)


def _jwks_uri(provider: Provider) -> str:
    uri = discovery(provider).get("jwks_uri")
    if not uri:
        raise ValueError("IdP sans jwks_uri : impossible de valider le ID token")
    return uri


def _signing_key(provider: Provider, id_token: str):
    """Clé publique de signature de l'IdP pour ce token (résolue via le `kid` de l'entête).

    Isolée pour être monkeypatchable en test (clé RSA locale, aucun réseau).
    """
    from jwt import PyJWKClient

    from jwt import PyJWKClientError

    uri = _jwks_uri(provider)
    client = _jwk_clients.get(uri)
    if client is None:
        client = _jwk_clients.setdefault(uri, PyJWKClient(uri))
    try:
        return client.get_signing_key_from_jwt(id_token).key
    except PyJWKClientError:
        # Phase M (M2) : rotation des clés chez l'IdP (Keycloak, Google, Microsoft) — le jeu de
        # clés en cache ne connaît pas encore la nouvelle `kid`. On le recharge UNE fois.
        client = PyJWKClient(uri)
        _jwk_clients[uri] = client
        return client.get_signing_key_from_jwt(id_token).key


class IdTokenError(ValueError):
    """ID token invalide : signature, émetteur, audience, expiration ou nonce."""


# Fournisseur à locataires multiples (Microsoft « common », « organizations », « consumers ») : la
# découverte annonce un émetteur à trou, `https://login.microsoftonline.com/{tenantid}/v2.0`, et
# chaque jeton porte l'émetteur de SON locataire. On vérifie alors que l'émetteur du jeton est
# exactement ce gabarit rempli par le locataire (`tid`) du même jeton signé.
_TENANT_SLOT = "{tenantid}"
_TENANT_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def validate_id_token(provider: Provider, id_token: str, *,
                      nonce: Optional[str] = None) -> dict:
    """Valide le ID token et renvoie ses claims. Lève `IdTokenError` sinon.

    Vérifie : signature (RS256/ES256 via JWKS de l'IdP), `iss` = issuer attendu,
    `aud` = notre client_id, `exp`/`iat` (avec tolérance d'horloge), et `nonce` si fourni.
    """
    import jwt

    issuer = discovery(provider).get("issuer") or provider.issuer
    multi_tenant = _TENANT_SLOT in issuer
    try:
        key = _signing_key(provider, id_token)
        claims = jwt.decode(
            id_token, key,
            algorithms=_ID_TOKEN_ALGS,
            audience=provider.client_id,
            issuer=None if multi_tenant else issuer,
            leeway=_CLOCK_LEEWAY_S,
            options={"require": ["exp", "iat", "aud", "iss"], "verify_iss": not multi_tenant},
        )
    except Exception as exc:  # PyJWTError, clé introuvable, etc. → message neutre
        raise IdTokenError(f"ID token rejeté : {type(exc).__name__}")
    if multi_tenant:
        tid = str(claims.get("tid") or "").lower()
        if not _TENANT_ID.match(tid) or claims.get("iss") != issuer.replace(_TENANT_SLOT, tid):
            raise IdTokenError("émetteur incohérent avec le locataire du jeton")
    # nonce : PyJWT ne le valide pas → on le fait explicitement (anti-rejeu).
    if nonce is not None:
        import hmac
        if not hmac.compare_digest(str(claims.get("nonce", "")), nonce):
            raise IdTokenError("nonce absent ou incohérent (rejeu)")
    return claims


BACKCHANNEL_EVENT = "http://schemas.openid.net/event/backchannel-logout"
_LOGOUT_MAX_AGE_S = 600


def validate_logout_token(provider: Provider, logout_token: str) -> dict:
    """Phase M (M7) : jeton de déconnexion OIDC Back-Channel Logout 1.0 (§2.6). Lève `IdTokenError`.

    Signature (JWKS de l'IdP), `iss`, `aud` = notre client, `iat` récent, `jti` présent (anti-rejeu
    par l'appelant), `events` portant l'événement de déconnexion, `sub` ou `sid`, et JAMAIS de
    `nonce` (un ID token ne peut pas se faire passer pour un jeton de déconnexion)."""
    import time

    import jwt

    issuer = discovery(provider).get("issuer") or provider.issuer
    try:
        key = _signing_key(provider, logout_token)
        claims = jwt.decode(logout_token, key, algorithms=_ID_TOKEN_ALGS, audience=provider.client_id,
                            issuer=issuer, leeway=_CLOCK_LEEWAY_S,
                            options={"require": ["iat", "aud", "iss", "jti"]})
    except Exception as exc:
        raise IdTokenError(f"jeton de déconnexion rejeté : {type(exc).__name__}")
    if "nonce" in claims:
        raise IdTokenError("nonce interdit dans un jeton de déconnexion")
    events = claims.get("events")
    if not isinstance(events, dict) or BACKCHANNEL_EVENT not in events:
        raise IdTokenError("événement de déconnexion absent")
    if not claims.get("sub") and not claims.get("sid"):
        raise IdTokenError("ni sub ni sid")
    if abs(time.time() - int(claims["iat"])) > _LOGOUT_MAX_AGE_S:
        raise IdTokenError("jeton de déconnexion trop ancien")
    return claims


def resolve_identity(provider: Provider, tokens: dict, *,
                     nonce: Optional[str] = None) -> dict:
    """Renvoie les claims d'identité selon la source du provider. Lève `IdTokenError` sinon.

    - `id_token` (défaut, Entra/Google/IdP conformes) : validation cryptographique stricte.
    - `userinfo` (UAE PASS) : pas de id_token signé standard → identité via l'endpoint
      userinfo over TLS, authentifié par l'access_token. Le `state` signé HMAC reste la
      protection anti-CSRF ; le nonce ne s'applique pas (aucun id_token à lier).
    """
    if provider.identity_source == "userinfo":
        access = tokens.get("access_token")
        if not access:
            raise IdTokenError("access_token manquant (flux userinfo)")
        try:
            info = fetch_userinfo(provider, access)
        except Exception as exc:
            raise IdTokenError(f"userinfo rejeté : {type(exc).__name__}")
        return normalize_classlink(info) if provider.key == "classlink" else info
    return validate_id_token(provider, tokens["id_token"], nonce=nonce)


def normalize_classlink(info: dict) -> dict:
    """M8 : champs ClassLink (TenantId, UserId, SourcedId, Email, FirstName, LastName, Role) vers les
    noms des claims OIDC, sans rien perdre. Le sujet porte le tenant : un UserId n'est sûr qu'à
    l'intérieur d'un tenant. Aucun `email_verified` : l'e-mail n'est garanti que par le rattachement
    du tenant à une école (src/onboarding/sign_in_policy.py)."""
    out = dict(info)
    tenant, uid = info.get("TenantId"), info.get("UserId")
    if tenant is not None and uid is not None:
        out["sub"] = f"{tenant}:{uid}"
    out["tenant_id"] = str(tenant) if tenant is not None else None
    for src, dst in (("Email", "email"), ("FirstName", "given_name"), ("LastName", "family_name"),
                     ("SourcedId", "sourced_id"), ("Role", "role")):
        if info.get(src) is not None and dst not in out:
            out[dst] = info[src]
    return out


def extract_email(userinfo: dict) -> Optional[str]:
    """Email annoncé par l'IdP, ou None si absent / explicitement non vérifié.

    Sert à l'affichage et au fournisseur « generic » (un IdP choisi par le déploiement). Pour
    ouvrir un compte existant, c'est `trusted_email` qui décide (K1)."""
    if userinfo.get("email_verified") is False:
        return None
    email = userinfo.get("email") or userinfo.get("preferred_username")
    return email.lower() if email else None


def _true(v) -> bool:
    return v is True or (isinstance(v, str) and v.strip().lower() == "true")


def trusted_email(provider: Provider, claims: dict) -> Optional[str]:
    """E-mail dont le fournisseur garantit que la personne le possède, ou None (phase K, K1).

    Un e-mail ne sert qu'UNE fois : à rattacher une identité (émetteur + sujet) à un compte
    existant. Il doit donc être prouvé, pas seulement déclaré :

    - Google : `email_verified` vrai. Un domaine Workspace ne peut porter que des adresses de
      domaines qu'il a prouvés.
    - Microsoft : l'attribut e-mail est libre (un administrateur de locataire y met ce qu'il
      veut). Seul le claim facultatif `xms_edov` (domaine de l'e-mail vérifié par son
      propriétaire) le rend digne de foi. Sans lui : refus. Jamais `preferred_username`.
    - UAE PASS : identité nationale, e-mail vérifié à l'inscription [À CLARIFIER].
    - generic : l'IdP est choisi par le déploiement ; refus seulement si `email_verified` est faux.
    """
    email = claims.get("email")
    if provider.key == "generic":
        return extract_email(claims)
    if not isinstance(email, str) or "@" not in email:
        return None
    email = email.strip().lower()
    if provider.key == "google":
        return email if claims.get("email_verified") is True else None
    if provider.key == "microsoft":
        return email if _true(claims.get("xms_edov")) else None
    if provider.key == "uaepass":
        return email
    if provider.key == "schools":
        # Le courtier ne garantit l'e-mail que si l'IdP de l'école le garantit (« trust email »
        # réglé par organisation) ; Atlas exige EN PLUS que le domaine soit prouvé chez lui
        # (src/rbac/school_sso.py), au callback.
        return email if _true(claims.get("email_verified")) else None
    return None


def identity_of(provider: Provider, claims: dict) -> tuple:
    """(émetteur, sujet) : l'identifiant stable de la personne chez ce fournisseur, ou (…, None).

    Microsoft recommande le couple locataire + identifiant d'objet (`tid` + `oid`) : l'émetteur
    porte le locataire, `oid` est stable dans tout le locataire (`sub` l'est par application)."""
    issuer = str(claims.get("iss") or provider.issuer).rstrip("/")
    if provider.key == "microsoft":
        subject = claims.get("oid") or claims.get("sub")
    elif provider.key == "uaepass":
        subject = claims.get("sub") or claims.get("uuid")
    else:
        subject = claims.get("sub")
    return issuer, (str(subject) if subject else None)


def extract_first_name(userinfo: dict) -> Optional[str]:
    """Prénom affichable depuis les claims de l'IdP (refonte G0, Q26).

    `given_name` (OIDC standard, Google/Entra) sinon premier mot de `name` ; None sinon."""
    from src.rostering.directory import first_name_of
    given = userinfo.get("given_name")
    if isinstance(given, str) and given.strip():
        return first_name_of(given)
    name = userinfo.get("name")
    if isinstance(name, dict):              # Clever : {"first": …, "last": …}
        name = name.get("first")
    return first_name_of(name) if isinstance(name, str) else None
