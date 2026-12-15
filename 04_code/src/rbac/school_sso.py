"""SSO des écoles par le courtier Keycloak (phase M, M2 — `docs/refonte/25-sso-ecoles.md`).

Le Keycloak d'Atlas (royaume `schools`) accepte en amont le fournisseur d'identité de chaque école
(SAML 2.0, OIDC, LDAP) et ne présente à Atlas qu'un seul fournisseur OIDC : `schools`. Chaque école
ou groupe y est une « organisation » Keycloak dont l'alias est l'identifiant de l'organisation Atlas.

Ce module décide, au retour du courtier, si la connexion est acceptable. Il ne fait confiance ni au
seul e-mail, ni à la seule organisation annoncée :
1. l'e-mail doit être garanti (`email_verified`), donc vérifié par l'IdP de l'école ;
2. le jeton doit nommer au moins une organisation (portée `organization`) ;
3. le domaine de l'e-mail doit être un domaine PROUVÉ chez Atlas (M1) de CETTE organisation ;
4. une fois le compte retrouvé, il doit appartenir à cette organisation (une école ne peut pas
   ouvrir le compte d'une autre).
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.models.measurement import School
from src.models.org import Membership, Organization
from src.onboarding import domains as dom

PROVIDER = "schools"


@dataclass(frozen=True)
class Check:
    ok: bool
    reason: Optional[str] = None            # unverified | no_org | org | domain
    organization: Optional[Organization] = None


def claimed_org_aliases(claims: dict) -> List[str]:
    """Organisations annoncées par Keycloak. Selon le réglage du mappeur, la portée `organization`
    donne une liste d'alias (`["<alias>"]`) ou un objet `{alias: {...}}`, ou une seule chaîne."""
    raw = claims.get("organization")
    if isinstance(raw, str):
        return [raw]
    if isinstance(raw, list):
        return [str(x) for x in raw if x]
    if isinstance(raw, dict):
        return [str(k) for k in raw.keys() if k]
    return []


def _as_uuid(v: str) -> Optional[uuid.UUID]:
    try:
        return uuid.UUID(str(v))
    except (ValueError, TypeError):
        return None


def check(s: Session, claims: dict, email: Optional[str]) -> Check:
    """Contrôles 1 à 3 (avant de chercher le compte)."""
    if not email:
        return Check(False, "unverified")
    aliases = claimed_org_aliases(claims)
    # Phase M (M9) : compte de l'annuaire LDAP d'une école — attribut `atlas_org` posé par la
    # fédération de CETTE école (mappeur fixe, verrouillé : l'utilisateur ne peut pas le changer)
    org_attr = claims.get("atlas_org")
    aliases += [str(x) for x in (org_attr if isinstance(org_attr, list) else [org_attr]) if x]
    if not aliases:
        return Check(False, "no_org")
    owner = dom.org_for_email(s, email)                 # domaine PROUVÉ (M1), domaines publics exclus
    if owner is None:
        return Check(False, "domain")
    for a in aliases:
        oid = _as_uuid(a)
        if oid is not None and oid == owner.id:
            return Check(True, organization=owner)
    return Check(False, "org")


def user_in_org(s: Session, user_id: uuid.UUID, org: Organization) -> bool:
    """Contrôle 4 : le compte appartient à l'organisation (rôle d'organisation ou d'une de ses écoles)."""
    school_ids = set(s.execute(select(School.id).where(School.organization_id == org.id)).scalars())
    for m in s.execute(select(Membership).where(Membership.user_id == user_id)).scalars():
        if m.organization_id == org.id or (m.school_id is not None and m.school_id in school_ids):
            return True
    # élève : rattaché à une école par sa fiche, pas toujours par une adhésion
    from src.models.measurement import Student
    st = s.execute(select(Student.school_id).where(Student.user_id == user_id, Student.deleted_at.is_(None))).first()
    return bool(st and st[0] in school_ids)
