"""F2b · Console d'administration des comptes clients — super admin Atlas seulement.

- `GET  /console/search?q=` : organisations, écoles, personnes (nom, e-mail, domaine ou
  identifiant court O-… / S-… / U-…). Sans requête : toutes les organisations.
- `POST /console/organizations` ; `GET|PATCH /console/organizations/{id}` ;
  `POST /console/organizations/{id}/schools` (plusieurs à la fois, une par ligne).
- `GET|PATCH /console/schools/{id}`.
- `GET /console/people/{id}` ; `POST /console/people/{id}/lock` ;
  `POST /console/roles` (attribuer) ; `DELETE /console/roles/{membership_id}` (retirer).

Tout autre rôle reçoit 403. Chaque modification est journalisée (`console.*`, `role.*`).
"""
from __future__ import annotations

import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.api import console_service as svc
from src.api.deps import get_context, get_db
from src.models.base import Role
from src.models.measurement import School
from src.models.org import AppUser, Classroom, Organization
from src.rbac.authz import UserContext, is_super

router = APIRouter()


def _super(ctx: UserContext) -> None:
    if not is_super(ctx):
        raise HTTPException(status_code=403, detail="réservé au super admin Atlas")


def _err(e: svc.ConsoleError):
    if str(e) == "sensitive":
        raise HTTPException(status_code=409, detail="sensitive")
    raise HTTPException(status_code=400, detail=str(e))


def _org(s: Session, oid: uuid.UUID) -> Organization:
    o = s.get(Organization, oid)
    if o is None or o.deleted_at is not None:
        raise HTTPException(status_code=404, detail="organisation introuvable")
    return o


def _school(s: Session, sid: uuid.UUID) -> School:
    x = s.get(School, sid)
    if x is None or x.deleted_at is not None:
        raise HTTPException(status_code=404, detail="école introuvable")
    return x


def _user(s: Session, uid: uuid.UUID) -> AppUser:
    u = s.get(AppUser, uid)
    if u is None:
        raise HTTPException(status_code=404, detail="personne introuvable")
    return u


@router.get("/console/search")
def console_search_ep(q: str = "", ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return svc.search(s, q)


class OrgCreateIn(BaseModel):
    name: str
    org_type: Optional[str] = None
    domain: Optional[str] = None
    schools: List[str] = []


@router.post("/console/organizations")
def console_org_create_ep(body: OrgCreateIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    try:
        org = svc.create_organization(s, name=body.name, org_type=body.org_type, domain=body.domain,
                                      school_names=body.schools, actor=ctx.user_id)
    except svc.ConsoleError as e:
        _err(e)
    s.commit()
    return svc.organization_payload(s, org)


@router.get("/console/organizations/{organization_id}")
def console_org_ep(organization_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return svc.organization_payload(s, _org(s, organization_id))


class OrgPatchIn(BaseModel):
    name: Optional[str] = None
    org_type: Optional[str] = None
    domain: Optional[str] = None
    seats: Optional[int] = None
    support_contact: Optional[str] = None
    notes: Optional[str] = None
    confirm_sensitive: bool = False


@router.patch("/console/organizations/{organization_id}")
def console_org_patch_ep(organization_id: uuid.UUID, body: OrgPatchIn, ctx: UserContext = Depends(get_context),
                         s: Session = Depends(get_db)):
    _super(ctx)
    org = _org(s, organization_id)
    data = body.model_dump(exclude_unset=True)
    confirm = data.pop("confirm_sensitive", False)
    try:
        svc.update_organization(s, org, data, actor=ctx.user_id, confirm_sensitive=confirm)
    except svc.ConsoleError as e:
        s.rollback()
        _err(e)
    s.commit()
    return svc.organization_payload(s, org)


class SchoolsIn(BaseModel):
    names: List[str]


@router.post("/console/organizations/{organization_id}/schools")
def console_org_schools_ep(organization_id: uuid.UUID, body: SchoolsIn, ctx: UserContext = Depends(get_context),
                           s: Session = Depends(get_db)):
    _super(ctx)
    org = _org(s, organization_id)
    created = svc.add_schools(s, org, body.names, actor=ctx.user_id)
    if not created:
        raise HTTPException(status_code=400, detail="au moins un nom d'école")
    s.commit()
    return svc.organization_payload(s, org)


@router.get("/console/schools/{school_id}")
def console_school_ep(school_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return svc.school_payload(s, _school(s, school_id))


class SchoolPatchIn(BaseModel):
    name: Optional[str] = None
    country: Optional[str] = None


@router.patch("/console/schools/{school_id}")
def console_school_patch_ep(school_id: uuid.UUID, body: SchoolPatchIn, ctx: UserContext = Depends(get_context),
                            s: Session = Depends(get_db)):
    _super(ctx)
    sch = _school(s, school_id)
    try:
        svc.update_school(s, sch, body.model_dump(exclude_unset=True), actor=ctx.user_id)
    except svc.ConsoleError as e:
        s.rollback()
        _err(e)
    s.commit()
    return svc.school_payload(s, sch)


class ClassroomPatchIn(BaseModel):
    subject: str


@router.patch("/console/classrooms/{classroom_id}")
def console_classroom_patch_ep(classroom_id: uuid.UUID, body: ClassroomPatchIn,
                               ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    """F4 · changer la matière d'une classe."""
    _super(ctx)
    cls = s.get(Classroom, classroom_id)
    if cls is None or cls.deleted_at is not None:
        raise HTTPException(status_code=404, detail="classe introuvable")
    try:
        svc.set_classroom_subject(s, cls, body.subject, actor=ctx.user_id)
    except svc.ConsoleError as e:
        s.rollback()
        _err(e)
    s.commit()
    return svc.school_payload(s, _school(s, cls.school_id))


@router.get("/console/people/{user_id}")
def console_person_ep(user_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    return svc.person_payload(s, _user(s, user_id))


class LockIn(BaseModel):
    locked: bool


@router.post("/console/people/{user_id}/lock")
def console_person_lock_ep(user_id: uuid.UUID, body: LockIn, ctx: UserContext = Depends(get_context),
                           s: Session = Depends(get_db)):
    _super(ctx)
    u = _user(s, user_id)
    if u.id == ctx.user_id:
        raise HTTPException(status_code=400, detail="impossible de verrouiller son propre compte")
    try:
        svc.set_locked(s, u, body.locked, actor=ctx.user_id)
    except svc.ConsoleError as e:
        _err(e)
    s.commit()
    return svc.person_payload(s, u)


@router.post("/console/people/{user_id}/reset-sign-in")
def console_person_reset_sign_in_ep(user_id: uuid.UUID, ctx: UserContext = Depends(get_context),
                                    s: Session = Depends(get_db)):
    """K1 : détache les identités de connexion d'un compte et ferme ses sessions. Sert quand le
    compte a été recréé chez le fournisseur (la connexion répond alors « conflict ») : la prochaine
    connexion rattache la nouvelle identité, si le fournisseur garantit l'e-mail."""
    _super(ctx)
    u = _user(s, user_id)
    svc.reset_sign_in(s, u, actor=ctx.user_id)
    s.commit()
    return svc.person_payload(s, u)


class GrantIn(BaseModel):
    email: str
    role: str
    organization_id: Optional[uuid.UUID] = None
    school_id: Optional[uuid.UUID] = None
    grades: Optional[List[int]] = None


@router.post("/console/roles")
def console_grant_ep(body: GrantIn, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    try:
        role = Role(body.role)
    except ValueError:
        raise HTTPException(status_code=400, detail="rôle inconnu")
    try:
        m = svc.grant(s, email=body.email, role=role, organization_id=body.organization_id, school_id=body.school_id,
                      grades=body.grades, actor=ctx.user_id)
    except svc.ConsoleError as e:
        s.rollback()
        _err(e)
    s.commit()
    return {"membership_id": str(m.id), "user_id": str(m.user_id)}


@router.delete("/console/roles/{membership_id}")
def console_revoke_ep(membership_id: uuid.UUID, ctx: UserContext = Depends(get_context), s: Session = Depends(get_db)):
    _super(ctx)
    try:
        svc.revoke(s, membership_id, actor=ctx.user_id)
    except svc.ConsoleError as e:
        _err(e)
    s.commit()
    return {"ok": True}
