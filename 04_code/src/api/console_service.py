"""F2b · Console d'administration des comptes clients (super admin Atlas).

Transposition à Atlas de la référence « Console d'administration des comptes clients »
(2026-12-12) : trois niveaux — organisation (O-…), école (S-…), personne (U-…) — chacun avec
un identifiant court, recopiable dans le CRM. La console montre le compte tel qu'il est (mêmes
données que l'application) et sert à le mettre en place et à corriger sa configuration.

Hors périmètre (pas dans Atlas) : abonnements, factures, avoirs, moyens de paiement, fiscalité,
commandes d'impression. Le CRM porte la relation commerciale ; le lien est l'identifiant O-….

Garde-fous : réservé au super admin (contrôlé par le routeur) ; toute modification est
journalisée ; une modification sensible (domaine d'une organisation qui en a déjà un) demande
une confirmation explicite ; un compte porté par l'annuaire (`external_ref`) ne se réactive pas
ici (c'est l'annuaire qui décide). Aucun résultat d'élève : des comptes, des rôles, des effectifs.
"""
from __future__ import annotations

import re
import uuid
from typing import Iterable, List, Optional

from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session

from src.audit import log_action
from src.licensing.plans import is_individual
from src.licensing.service import seat_usage
from src.models.audit import AuditLog
from src.models.base import Role
from src.models.measurement import School, Student
from src.models.org import AppUser, Classroom, Membership, Organization, TeacherClassroom
from src.models.subject import DEFAULT_SUBJECT, all_subjects, subject_names
from src.rbac import grants
from src.rbac import identity as identity_mod
from src.rbac import sessions as auth_sessions
from src.rbac.oidc import enabled_providers

ORG_TYPES = ("school_group", "single_school", "district")
# Rôles client attribuables depuis la console. Le staff Atlas (super admin, admin pédagogique,
# admin linguistique) passe par scripts/onboard_staff.py, jamais par la console.
ORG_ROLES = {Role.IT_ADMIN, Role.GROUP_ADMIN}
SCHOOL_ROLES = {Role.PED_ADMIN, Role.DEPT_LEAD}
CONSOLE_ROLES = ORG_ROLES | SCHOOL_ROLES
SHORT_RE = re.compile(r"^([OSU])-?([0-9A-F]{4,32})$", re.I)


class ConsoleError(ValueError):
    pass


def short_id(prefix: str, value: uuid.UUID) -> str:
    return f"{prefix}-{value.hex[:8].upper()}"


def _id_like(column, hexprefix: str):
    # Les deux dialectes rendent l'UUID en hexadécimal : sans tirets (SQLite), avec (Postgres) ;
    # les 8 premiers caractères sont les mêmes.
    return func.lower(cast(column, String)).like(hexprefix.lower()[:8] + "%")


# --- recherche ---------------------------------------------------------------------------

def search(s: Session, q: str, limit: int = 10) -> dict:
    q = (q or "").strip()
    orgs_q = select(Organization).where(Organization.deleted_at.is_(None))
    schools_q = select(School).where(School.deleted_at.is_(None))
    people_q = select(AppUser)
    m = SHORT_RE.match(q)
    if m:
        kind, hexp = m.group(1).upper(), m.group(2)
        orgs = s.execute(orgs_q.where(_id_like(Organization.id, hexp))).scalars().all() if kind == "O" else []
        schools = s.execute(schools_q.where(_id_like(School.id, hexp))).scalars().all() if kind == "S" else []
        people = s.execute(people_q.where(_id_like(AppUser.id, hexp))).scalars().all() if kind == "U" else []
    elif q:
        like = f"%{q.lower()}%"
        from src.models.org import OrganizationDomain
        dom_org = select(OrganizationDomain.organization_id).where(func.lower(OrganizationDomain.domain).like(like))
        orgs = s.execute(orgs_q.where(or_(func.lower(Organization.name).like(like),
                                          func.lower(Organization.domain).like(like),
                                          Organization.id.in_(dom_org)))
                         .order_by(Organization.name).limit(limit)).scalars().all()
        schools = s.execute(schools_q.where(func.lower(School.name).like(like))
                            .order_by(School.name).limit(limit)).scalars().all()
        people = s.execute(people_q.where(func.lower(AppUser.email).like(like))
                           .order_by(AppUser.email).limit(limit)).scalars().all()
    else:  # sans requête : toutes les organisations, pour démarrer
        # K2 : sans requête, les espaces personnels (un par enseignant individuel) ne noient pas la
        # liste ; ils se retrouvent par l'e-mail de l'enseignant.
        orgs = s.execute(orgs_q.where(or_(Organization.org_type.is_(None), Organization.org_type != "individual"))
                         .order_by(Organization.name).limit(50)).scalars().all()
        schools, people = [], []
    org_names = {o.id: o.name for o in s.execute(select(Organization)).scalars()}
    return {
        "organizations": [{"id": str(o.id), "short_id": short_id("O", o.id), "name": o.name,
                           "domain": o.domain, "stage": o.stage,
                           "n_schools": _count_schools(s, o.id)} for o in orgs],
        "schools": [{"id": str(x.id), "short_id": short_id("S", x.id), "name": x.name,
                     "organization": org_names.get(x.organization_id)} for x in schools],
        "people": [{"id": str(u.id), "short_id": short_id("U", u.id), "email": u.email,
                    "is_active": bool(u.is_active) and u.deleted_at is None,
                    "roles": sorted({mm.role.value for mm in _memberships(s, u.id)})} for u in people],
    }


def _count_schools(s: Session, org_id: uuid.UUID) -> int:
    return s.execute(select(func.count()).select_from(School)
                     .where(School.organization_id == org_id, School.deleted_at.is_(None))).scalar() or 0


def _memberships(s: Session, user_id: uuid.UUID) -> List[Membership]:
    return list(s.execute(select(Membership).where(Membership.user_id == user_id)).scalars())


def _history(s: Session, *, school_ids: Iterable[uuid.UUID] = (), user_id: Optional[uuid.UUID] = None,
             limit: int = 15) -> List[dict]:
    q = select(AuditLog)
    if user_id is not None:
        q = q.where(AuditLog.user_id == user_id)
    else:
        ids = list(school_ids)
        if not ids:
            return []
        q = q.where(AuditLog.school_id.in_(ids))
    rows = s.execute(q.order_by(AuditLog.created_at.desc()).limit(limit)).scalars()
    return [{"id": str(a.id), "action": a.action, "created_at": a.created_at.isoformat() if a.created_at else None}
            for a in rows]


# --- fiches -------------------------------------------------------------------------------

def _person_ref(u: AppUser) -> dict:
    return {"id": str(u.id), "short_id": short_id("U", u.id), "email": u.email,
            "is_active": bool(u.is_active) and u.deleted_at is None, "managed_by_directory": bool(u.external_ref)}


def _membership_ref(s: Session, m: Membership, user: Optional[AppUser] = None) -> dict:
    sch = s.get(School, m.school_id) if m.school_id else None
    org = s.get(Organization, m.organization_id) if m.organization_id else None
    return {
        "id": str(m.id), "role": m.role.value,
        "school": {"id": str(sch.id), "name": sch.name} if sch else None,
        "organization": {"id": str(org.id), "name": org.name} if org else None,
        "grades": grants._scope_grades(s, m.id) if m.role == Role.DEPT_LEAD else [],
        "revocable": m.role in CONSOLE_ROLES,
        "person": _person_ref(user) if user else None,
    }


def organization_payload(s: Session, org: Organization) -> dict:
    schools = s.execute(select(School).where(School.organization_id == org.id, School.deleted_at.is_(None))
                        .order_by(School.name)).scalars().all()
    usage = seat_usage(s, org)
    admins = []
    for m in s.execute(select(Membership).where(Membership.organization_id == org.id,
                                                Membership.role.in_(list(ORG_ROLES)))).scalars():
        u = s.get(AppUser, m.user_id)
        if u is not None:
            admins.append(_membership_ref(s, m, u))
    n_schools = len(schools)
    return {
        "id": str(org.id), "short_id": short_id("O", org.id), "name": org.name,
        "org_type": org.org_type, "structure": "single" if n_schools <= 1 else "multi",
        "domain": org.domain, "sso_providers": enabled_providers(),
        "domains": [_dom_payload(r, org.domain) for r in _dom_list(s, org)],
        "seats": usage["seats"], "seats_used": usage["used"], "over_capacity": usage["over"],
        "stage": org.stage, "plan_label": org.plan_label,
        "pilot_start": org.pilot_start.isoformat() if org.pilot_start else None,
        "pilot_end": org.pilot_end.isoformat() if org.pilot_end else None,
        "support_contact": org.support_contact, "notes": org.notes,
        "admins": admins,
        "schools": [{"id": str(x.id), "short_id": short_id("S", x.id), "name": x.name, "country": x.country,
                     "n_students": s.execute(select(func.count()).select_from(Student).where(
                         Student.school_id == x.id, Student.deleted_at.is_(None))).scalar() or 0}
                    for x in schools],
        "history": _history(s, school_ids=[x.id for x in schools]),
    }


def school_payload(s: Session, sch: School) -> dict:
    org = s.get(Organization, sch.organization_id) if sch.organization_id else None
    classes = s.execute(select(Classroom).where(Classroom.school_id == sch.id, Classroom.deleted_at.is_(None))
                        .order_by(Classroom.grade, Classroom.name)).scalars().all()
    class_ids = [c.id for c in classes]
    teacher_ids = set(s.execute(select(TeacherClassroom.user_id).where(TeacherClassroom.classroom_id.in_(class_ids))).scalars()) if class_ids else set()
    staff = []
    for m in s.execute(select(Membership).where(Membership.school_id == sch.id,
                                                Membership.role.in_(list(SCHOOL_ROLES)))).scalars():
        u = s.get(AppUser, m.user_id)
        if u is not None:
            staff.append(_membership_ref(s, m, u))
    return {
        "id": str(sch.id), "short_id": short_id("S", sch.id), "name": sch.name, "country": sch.country,
        "organization": {"id": str(org.id), "short_id": short_id("O", org.id), "name": org.name,
                         "individual": is_individual(org)} if org else None,
        "n_students": s.execute(select(func.count()).select_from(Student).where(
            Student.school_id == sch.id, Student.deleted_at.is_(None))).scalar() or 0,
        "n_teachers": len(teacher_ids),
        "classes": [{"id": str(c.id), "name": c.name, "grade": c.grade, "subject": c.subject or DEFAULT_SUBJECT}
                    for c in classes],
        "subjects": [{"code": code, "name_en": en, "name_ar": ar} for code, en, ar in all_subjects(s)],
        "staff": staff,
        "teachers": [_person_ref(u) for u in (s.get(AppUser, t) for t in sorted(teacher_ids, key=str)) if u is not None][:50],
        "family_mail_enabled": bool(sch.family_mail_enabled),
        "ai_import_enabled": bool(sch.ai_import_enabled),
        "history": _history(s, school_ids=[sch.id]),
    }


def person_payload(s: Session, u: AppUser) -> dict:
    classes = []
    for (cid,) in s.execute(select(TeacherClassroom.classroom_id).where(TeacherClassroom.user_id == u.id)).all():
        c = s.get(Classroom, cid)
        if c is not None and c.deleted_at is None:
            sch = s.get(School, c.school_id)
            classes.append({"id": str(c.id), "name": c.name, "grade": c.grade, "school": sch.name if sch else None})
    st = s.execute(select(Student).where(Student.user_id == u.id)).scalar_one_or_none()
    return {
        **_person_ref(u),
        "deleted": u.deleted_at is not None,
        "created_at": u.created_at.isoformat() if getattr(u, "created_at", None) else None,
        "memberships": [_membership_ref(s, m) for m in _memberships(s, u.id)],
        "classes": classes,
        "student": {"id": str(st.id), "school": (s.get(School, st.school_id).name if st.school_id else None)} if st else None,
        "history": _history(s, user_id=u.id),
        # K1 : identités de connexion rattachées (fournisseur, date) et sessions ouvertes.
        "identities": identity_mod.identities(s, u.id),
        "active_sessions": auth_sessions.active_count(s, u.id),
    }


def _dom_list(s: Session, org: Organization):
    from src.onboarding.domains import ensure_primary, list_for
    ensure_primary(s, org)
    return list_for(s, org)


def _dom_payload(row, primary):
    from src.onboarding.domains import payload
    return payload(row, primary)


# --- actions ------------------------------------------------------------------------------

def create_organization(s: Session, *, name: str, org_type: Optional[str], domain: Optional[str],
                        school_names: List[str], actor: uuid.UUID) -> Organization:
    name = (name or "").strip()
    if not name:
        raise ConsoleError("nom obligatoire")
    if org_type is not None and org_type not in ORG_TYPES:
        raise ConsoleError("type inconnu")
    domain = _clean_domain(domain)
    from src.onboarding import domains as dom
    if domain and (s.execute(select(Organization.id).where(Organization.domain == domain)).first()
                   or dom.org_for_domain(s, domain) is not None):
        raise ConsoleError("domaine déjà détenu par une autre organisation")
    org = Organization(name=name, org_type=org_type)
    s.add(org); s.flush()
    if domain:
        # Phase M (M1) : le domaine saisi par le super admin est prouvé d'emblée
        try:
            dom.add(s, org, domain, by=actor, trusted="super_admin")
        except dom.DomainError as e:
            raise ConsoleError({"invalid": "domaine invalide", "public": "domaine public refusé",
                                "taken": "domaine déjà détenu par une autre organisation"}.get(e.reason, e.reason))
    log_action(s, action="console.org_create", user_id=actor, resource_type="organization", resource_id=org.id,
               details={"name": name, "org_type": org_type, "domain": domain})
    add_schools(s, org, school_names or ([name] if org_type == "single_school" else []), actor=actor)
    return org


def add_schools(s: Session, org: Organization, names: List[str], *, actor: uuid.UUID) -> List[School]:
    out = []
    for raw in names:
        n = (raw or "").strip()
        if not n:
            continue
        sch = School(name=n, organization_id=org.id)
        s.add(sch); s.flush()
        log_action(s, action="console.school_create", school_id=sch.id, user_id=actor,
                   resource_type="school", resource_id=sch.id, details={"name": n, "organization_id": str(org.id)})
        out.append(sch)
    return out


def _clean_domain(domain: Optional[str]) -> Optional[str]:
    d = (domain or "").strip().lower().lstrip("@")
    if not d:
        return None
    if "." not in d or " " in d or "/" in d:
        raise ConsoleError("domaine invalide (ex. ecole.ae)")
    return d


def update_organization(s: Session, org: Organization, data: dict, *, actor: uuid.UUID, confirm_sensitive: bool) -> None:
    changes = {}
    if "name" in data and data["name"] is not None:
        if not data["name"].strip():
            raise ConsoleError("nom obligatoire")
        changes["name"] = data["name"].strip()
    if "org_type" in data:
        if data["org_type"] is not None and data["org_type"] not in ORG_TYPES:
            raise ConsoleError("type inconnu")
        changes["org_type"] = data["org_type"]
    if "seats" in data:
        if data["seats"] is not None and data["seats"] < 0:
            raise ConsoleError("sièges : nombre positif")
        changes["seats"] = data["seats"]
    for k in ("support_contact", "notes"):
        if k in data:
            changes[k] = (data[k] or "").strip() or None
    if "domain" in data:
        new = _clean_domain(data["domain"])
        if new != org.domain:
            # Action sensible (référence) : changer le domaine d'une organisation qui en a déjà un
            # peut couper la connexion de ses utilisateurs → confirmation explicite.
            if org.domain and not confirm_sensitive:
                raise ConsoleError("sensitive")
            from src.onboarding import domains as dom
            other = dom.org_for_domain(s, new) if new else None
            if new and (s.execute(select(Organization.id).where(Organization.domain == new, Organization.id != org.id)).first()
                        or (other is not None and other.id != org.id)):
                raise ConsoleError("domaine déjà détenu par une autre organisation")
            if new:
                # Phase M (M1) : le domaine principal fait aussi partie des domaines prouvés
                try:
                    dom.add(s, org, new, by=actor, trusted="super_admin")
                except dom.DomainError as e:
                    raise ConsoleError({"invalid": "domaine invalide (ex. ecole.ae)", "public": "domaine public refusé",
                                        "taken": "domaine déjà détenu par une autre organisation"}.get(e.reason, e.reason))
            changes["domain"] = new
    for k, v in changes.items():
        setattr(org, k, v)
    if changes:
        log_action(s, action="console.org_update", user_id=actor, resource_type="organization", resource_id=org.id,
                   details={k: v for k, v in changes.items() if k != "notes"} | ({"notes": "…"} if "notes" in changes else {}))


def update_school(s: Session, sch: School, data: dict, *, actor: uuid.UUID) -> None:
    changes = {}
    if data.get("name") is not None:
        if not data["name"].strip():
            raise ConsoleError("nom obligatoire")
        changes["name"] = data["name"].strip()
    if "country" in data:
        c = (data["country"] or "").strip().upper() or None
        if c is not None and (len(c) != 2 or not c.isalpha()):
            raise ConsoleError("pays : code ISO à 2 lettres")
        changes["country"] = c
    for k, v in changes.items():
        setattr(sch, k, v)
    if changes:
        log_action(s, action="console.school_update", school_id=sch.id, user_id=actor, resource_type="school",
                   resource_id=sch.id, details=changes)


def set_classroom_subject(s: Session, cls: Classroom, code: str, *, actor: uuid.UUID) -> None:
    """F4 · matière d'une classe. Les check-ins, sessions et devoirs passés gardent leur propre
    matière : changer celle de la classe ne réécrit aucun historique, les vues de classe suivent
    simplement la nouvelle matière."""
    code = (code or "").strip().upper()
    if subject_names(s, code) is None:
        raise ConsoleError("matière inconnue")
    from src.models.subject import is_hidden
    if is_hidden(s, code):
        raise ConsoleError("matière masquée aux écoles")
    old = cls.subject or DEFAULT_SUBJECT
    if old == code:
        return
    cls.subject = code
    log_action(s, action="console.classroom_subject", school_id=cls.school_id, user_id=actor,
               resource_type="classroom", resource_id=cls.id, details={"from": old, "to": code})


def grant(s: Session, *, email: str, role: Role, organization_id: Optional[uuid.UUID],
          school_id: Optional[uuid.UUID], grades: Optional[List[int]], actor: uuid.UUID) -> Membership:
    if role not in CONSOLE_ROLES:
        raise ConsoleError("rôle non attribuable depuis la console")
    if role in (Role.DEPT_LEAD, Role.GROUP_ADMIN):
        try:
            res = grants.grant_role(s, email=email, role=role, organization_id=organization_id,
                                    school_id=school_id, grades=grades, actor_user_id=actor)
        except grants.GrantError as e:
            raise ConsoleError(str(e))
        return s.get(Membership, res.grant.membership_id)
    email = (email or "").strip().lower()
    if "@" not in email:
        raise ConsoleError("email invalide")
    if role == Role.IT_ADMIN:
        if organization_id is None or school_id is not None:
            raise ConsoleError("it_admin : portée = organisation")
        org = s.get(Organization, organization_id)
        if org is None or org.deleted_at is not None:
            raise ConsoleError("organisation introuvable")
    else:  # PED_ADMIN
        if school_id is None:
            raise ConsoleError("ped_admin : école obligatoire")
        sch = s.get(School, school_id)
        if sch is None or sch.deleted_at is not None:
            raise ConsoleError("école introuvable")
        organization_id = None
    try:
        user, created = grants._ensure_user(s, email)
    except grants.GrantError as e:
        raise ConsoleError(str(e))
    m = s.execute(select(Membership).where(Membership.user_id == user.id, Membership.role == role,
                                           Membership.organization_id == organization_id,
                                           Membership.school_id == school_id)).scalar_one_or_none()
    if m is None:
        m = Membership(user_id=user.id, role=role, organization_id=organization_id, school_id=school_id)
        s.add(m); s.flush()
    log_action(s, action="role.grant", school_id=school_id, user_id=actor, resource_type="membership", resource_id=m.id,
               details={"email": email, "role": role.value, "created_user": created, "via": "console"})
    return m


def revoke(s: Session, membership_id: uuid.UUID, *, actor: uuid.UUID) -> None:
    m = s.get(Membership, membership_id)
    if m is None or m.role not in CONSOLE_ROLES:
        raise ConsoleError("attribution introuvable ou non retirable depuis la console")
    if m.role in (Role.DEPT_LEAD, Role.GROUP_ADMIN):
        grants.revoke_role(s, membership_id=m.id, actor_user_id=actor)
        return
    u = s.get(AppUser, m.user_id)
    log_action(s, action="role.revoke", school_id=m.school_id, user_id=actor, resource_type="membership",
               resource_id=m.id, details={"email": u.email if u else None, "role": m.role.value, "via": "console"})
    s.delete(m); s.flush()


def set_locked(s: Session, u: AppUser, locked: bool, *, actor: uuid.UUID) -> None:
    if not locked and u.external_ref and u.deleted_at is not None:
        raise ConsoleError("compte désactivé par l'annuaire : le réactiver dans l'annuaire d'abord")
    if any(m.role == Role.SUPER_ADMIN for m in _memberships(s, u.id)):
        raise ConsoleError("un compte super admin ne se verrouille pas depuis la console")
    u.is_active = not locked
    if locked:
        auth_sessions.revoke_all(s, u.id, reason="locked")      # K1 : plus aucun renouvellement possible
    log_action(s, action="console.user_lock" if locked else "console.user_unlock", user_id=actor,
               resource_type="user", resource_id=u.id, details={"email": u.email})


def reset_sign_in(s: Session, u: AppUser, *, actor: uuid.UUID) -> None:
    """K1 : détache les identités de connexion du compte et ferme ses sessions."""
    n = identity_mod.unlink_all(s, u.id)
    closed = auth_sessions.revoke_all(s, u.id, reason="reset")
    log_action(s, action="console.user_reset_sign_in", user_id=actor, resource_type="user", resource_id=u.id,
               details={"email": u.email, "identities": n, "sessions": closed})
