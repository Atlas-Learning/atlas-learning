"""Démo (refonte B7) : une école qui a vécu six semaines de boucle hebdomadaire.

Produit, sur la base courante (SQLite par défaut) :
- un groupe scolaire « Al Noor Education » (AE) avec deux écoles : Al Noor Academy (classe 4B,
  26 élèves, 6 semaines) et Riverside School (classe 4A, 10 élèves, 2 semaines) ;
- la banque déterministe activée (clés de gabarit, arabe proposé puis validé) si elle est vide ;
- une leçon par cause racine possible (fichiers data/lessons/ s'ils existent, sinon une leçon
  marquée par sa clé « .demo » — l'écran l'annonce « leçon de démo générique » —, version 0 pour
  céder la place à une vraie leçon) ;
- pour chaque semaine : check-in complet (les élèves répondent selon un profil latent), plan,
  actions enseignées, re-checks ciblés (quelques absents), preuves, une correction de groupe,
  une action abandonnée, deux signalements d'items ;
- des comptes pour chaque persona (SSO simulé : OIDC_DEV_LOGIN=1, POST /dev/login {"email"}).

Tout est horodaté sur les six dernières semaines. Relancer reconstruit la démo (l'organisation
demo.atlas est effacée puis recréée ; la banque est conservée). Données fictives.

Usage : python demo/seed_demo_school.py [--weeks 6] [--students 26] [--seed 42]
"""
from __future__ import annotations

import argparse
import math
import random
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from src.api import checkin_service, lesson_service, plan_service, proof_service
from src.api.session_service import grade_answer, next_item, submit_response
from src.compliance.service import erase_tenant
from src.db import SessionLocal, make_engine
from src.engine.stopping import StopConfig
from src.items import deterministic, review
from src.items.arabic_deterministic import render_arabic
from src.items.generation import GeneratedItem
from src.models.audit import AuditLog
from src.models.base import AnswerFormat, CheckInKind, EdgeType, ItemFlagReason, ItemStatus, Role, utcnow
from src.models.checkin import CheckIn
from src.models.competency import Competency, CompetencyPrerequisite
from src.models.item import Item
from src.models.measurement import Response, School, Student
from src.models.org import (
    AppUser, Classroom, DeptLeadScope, Membership, Organization, ParentStudent, StudentClassroom,
    TeacherClassroom,
)
from src.models.plan import PlanAction, PlanActionMember, PlanStatus, Proof, WeeklyPlan
from src.models.session import AssessmentSession

DOMAIN = "demo.atlas"
ACCOUNTS = {
    "super": "ops@atlas.io", "reviewer": "relecteur@atlas.io", "linguist": "linguiste@atlas.io",
    "it": "it@demo.atlas", "ped": "admin@demo.atlas", "coord": "coord@demo.atlas", "group": "group@demo.atlas",
    "teacher": "prof@demo.atlas", "teacher2": "prof2@demo.atlas", "teacher3": "prof3@demo.atlas",
    "parent": "parent1@demo.atlas",
}
# Profils latents : (racine en déficit, part de la classe). Le reste est « fluide ».
PROFILES = [("MATH.G3.NF.EQUIVALENCE_VISUAL", 0.30), ("MATH.G3.NF.UNIT_FRACTION", 0.23), ("MATH.G4.NS.LCM", 0.27)]
STOP = StopConfig()


# --- utilitaires -------------------------------------------------------------------------

def _user(s: Session, email: str) -> AppUser:
    u = s.execute(select(AppUser).where(AppUser.email == email)).scalar_one_or_none()
    if u is None:
        u = AppUser(email=email); s.add(u); s.flush()
    u.is_active, u.deleted_at = True, None
    return u


def _membership(s: Session, user: AppUser, role: Role, **scope) -> Membership:
    m = s.execute(select(Membership).where(Membership.user_id == user.id, Membership.role == role)).scalar_one_or_none()
    if m is None:
        m = Membership(user_id=user.id, role=role, **scope); s.add(m); s.flush()
    else:
        for k, v in scope.items():
            setattr(m, k, v)
    return m


def _backdate(s: Session, since: datetime, target: datetime) -> None:
    """Décale vers `target` tout ce qui a été horodaté depuis `since` (la simulation tourne
    « maintenant », la démo doit s'étaler sur six semaines)."""
    delta = target - since
    for model, cols in ((CheckIn, ("opened_at", "closed_at")), (AssessmentSession, ("started_at", "ended_at")),
                        (Response, ("created_at",)), (WeeklyPlan, ("generated_at",)),
                        (PlanAction, ("done_at", "dismissed_at")), (Proof, ("computed_at",)),
                        (AuditLog, ("created_at",))):
        for col in cols:
            column = getattr(model, col)
            rows = s.execute(select(model).where(column >= since)).scalars().all()
            for r in rows:
                v = getattr(r, col)
                if v is not None:
                    if v.tzinfo is None:
                        v = v.replace(tzinfo=timezone.utc)
                    setattr(r, col, v + delta)
    s.flush()


def _graph(s: Session, subject: str = "MATH"):
    comps = {c.id: c for c in s.execute(select(Competency).where(Competency.subject == subject)).scalars()}
    code_of = {cid: c.code for cid, c in comps.items()}
    down: Dict[str, set] = {}
    for e in s.execute(select(CompetencyPrerequisite).where(CompetencyPrerequisite.edge_type == EdgeType.HARD)).scalars():
        if e.source_id in code_of and e.target_id in code_of:
            down.setdefault(code_of[e.source_id], set()).add(code_of[e.target_id])

    def closure(code: str) -> set:
        seen, stack = set(), [code]
        while stack:
            c = stack.pop()
            for t in down.get(c, ()):
                if t not in seen:
                    seen.add(t); stack.append(t)
        return seen
    return comps, code_of, closure


# --- banque ------------------------------------------------------------------------------

def ensure_bank(s: Session) -> int:
    comps = {c.code: c for c in s.execute(select(Competency)).scalars()}
    if not comps:
        raise SystemExit("référentiel absent : lancer scripts/seed_referentiel.py d'abord")
    n_items = s.execute(select(Item).where(Item.deleted_at.is_(None))).scalars().all()
    if not n_items:
        gen: List[GeneratedItem] = []
        for code in deterministic.all_codes():
            comp = comps.get(code)
            if comp is None:
                continue
            for e in deterministic.bank_items(code, comp.difficulty_prior):
                gen.append(GeneratedItem(competency_id=comp.id, content_en=e["content"], answer_format=AnswerFormat.MCQ,
                                         difficulty_prior=e["difficulty_prior"], context_tags={**e["context_tags"], "gen": "deterministic"},
                                         provenance={"generator": "deterministic", "method": "exact-fraction"},
                                         template_key=e["template_key"], content_ar=render_arabic(e["content"])))
        review.insert_generated_items(s, gen)
    activated = 0
    for it in s.execute(select(Item).where(Item.deleted_at.is_(None), Item.status != ItemStatus.ACTIVE,
                                           Item.status != ItemStatus.QUARANTINED)).scalars().all():
        # Banques de matières : traitées par `add_science` (voie rapide, jamais pour l'éducation
        # islamique, qui attend une relecture qualifiée). Ici, seulement les gabarits de fractions.
        if not it.content_ar or review.is_bank_item(it):
            continue
        try:
            if it.status == ItemStatus.AI_GENERATED:
                review.approve(s, it, reviewer="demo")
            if it.status == ItemStatus.HUMAN_REVIEWED:
                review.validate_arabic(s, it, linguist="demo")
            if it.status == ItemStatus.LINGUIST_VALIDATED:
                review.promote_to_active(s, it, reviewer="demo")
            activated += 1
        except review.InvalidTransition:
            continue
    s.commit()
    return activated


def ensure_lessons(s: Session) -> int:
    rep = lesson_service.seed_lessons(s, lesson_service.LESSONS_DIR)
    created = len(rep["created"])
    for cov in lesson_service.coverage(s):
        if cov["lessons"]:
            continue
        doc = lesson_service.doc_from_payload({
            "key": f"{cov['code']}.demo", "competency": cov["code"], "version": 0, "duration_min": 12,
            # Retours test H30 : texte propre à la compétence, sans « [DEMO] » ; la clé « .demo »
            # suffit à l'écran pour dire « leçon de démo générique » (pas une leçon relue).
            "title_en": f"Reteach: {cov['label_en']}", "title_ar": f"إعادة تدريس: {cov['label_ar']}",
            "steps": [
                {"kind": "warmup", "minutes": 2,
                 "body_en": f"Ask the whole class one quick question on “{cov['label_en']}” and look at the answers together.",
                 "body_ar": f"اطرح على الصف كله سؤالًا سريعًا عن «{cov['label_ar']}» وانظروا معًا في الإجابات."},
                {"kind": "model", "minutes": 4,
                 "body_en": f"Work one example of “{cov['label_en']}” on the board, saying each step aloud.",
                 "body_ar": f"حُلّ مثالًا واحدًا عن «{cov['label_ar']}» على السبورة، ناطقًا بكل خطوة."},
                {"kind": "guided", "minutes": 4,
                 "body_en": "Pairs try two examples; listen for the error seen in the check-in.",
                 "body_ar": "يحلّ الطلاب مثالَين في أزواج؛ واستمع إلى الخطأ الذي ظهر في التقييم السريع."},
                {"kind": "exit", "minutes": 2,
                 "body_en": f"Each student answers one question on “{cov['label_en']}”.",
                 "body_ar": f"يجيب كل طالب عن سؤال واحد عن «{cov['label_ar']}»."},
            ]})
        lesson_service.upsert_lesson(s, doc)
        created += 1
    s.commit()
    return created


# --- tenant ------------------------------------------------------------------------------

def reset_tenant(s: Session) -> None:
    org = s.execute(select(Organization).where(Organization.domain == DOMAIN)).scalar_one_or_none()
    if org is not None:
        erase_tenant(s, org)
        s.commit()


def build_tenant(s: Session, *, n_students: int, rng: random.Random):
    today = utcnow().date()
    # D2/D6 : suivi du pilote (Q8 : critères `{label, status}` sur l'organisation).
    org = Organization(
        # retours test 2 : places cohérentes avec la démo (≈ 230 élèves, toutes matières)
        name="Al Noor Education", domain=DOMAIN, seats=300, stage="pilot",
        plan_label="Pilot · all subjects K-12", pilot_start=today - timedelta(weeks=6),
        pilot_end=today + timedelta(weeks=4),
        pilot_criteria=[
            {"label": "Every Grade 4 class runs a weekly check-in", "status": "on_track"},
            {"label": "At least 10 loops closed (lesson taught, then re-measured)", "status": "met"},
            {"label": "Arabic interface used by at least one class", "status": "met"},
        ])
    s.add(org); s.flush()
    alnoor = School(name="Al Noor Academy", organization_id=org.id, country="AE", family_mail_enabled=True)
    riverside = School(name="Riverside School", organization_id=org.id, country="AE")
    s.add_all([alnoor, riverside]); s.flush()
    cls4b = Classroom(school_id=alnoor.id, name="4B", grade=4)
    cls4a = Classroom(school_id=riverside.id, name="4A", grade=4)
    # D1 : une deuxième classe de grade 4 à Al Noor, pour que la revue de département compare.
    cls4c = Classroom(school_id=alnoor.id, name="4C", grade=4)
    s.add_all([cls4b, cls4a, cls4c]); s.flush()

    # staff Atlas (global) et rôles du tenant
    _membership(s, _user(s, ACCOUNTS["super"]), Role.SUPER_ADMIN)
    _membership(s, _user(s, ACCOUNTS["reviewer"]), Role.CONTENT_REVIEWER)
    _membership(s, _user(s, ACCOUNTS["linguist"]), Role.LINGUIST)
    _membership(s, _user(s, ACCOUNTS["it"]), Role.IT_ADMIN, organization_id=org.id)
    _membership(s, _user(s, ACCOUNTS["ped"]), Role.PED_ADMIN, school_id=alnoor.id)
    m_coord = _membership(s, _user(s, ACCOUNTS["coord"]), Role.DEPT_LEAD, school_id=alnoor.id)
    s.add(DeptLeadScope(membership_id=m_coord.id, grade=4))
    s.add(DeptLeadScope(membership_id=m_coord.id, grade=10))   # retours test 2 : sélecteur 4e / 10e
    _membership(s, _user(s, ACCOUNTS["group"]), Role.GROUP_ADMIN, organization_id=org.id)
    t1 = _user(s, ACCOUNTS["teacher"]); _membership(s, t1, Role.TEACHER, school_id=alnoor.id)
    s.add(TeacherClassroom(user_id=t1.id, classroom_id=cls4b.id))
    t2 = _user(s, ACCOUNTS["teacher2"]); _membership(s, t2, Role.TEACHER, school_id=riverside.id)
    s.add(TeacherClassroom(user_id=t2.id, classroom_id=cls4a.id))
    t3 = _user(s, ACCOUNTS["teacher3"]); _membership(s, t3, Role.TEACHER, school_id=alnoor.id)
    s.add(TeacherClassroom(user_id=t3.id, classroom_id=cls4c.id))

    # Refonte G0 (Q26) : en production le prénom vient de l'IdP de l'école ; ici, fictif.
    first_names = (
        "Adam Aisha Ali Amira Dana Fatima Hamdan Hassan Hind Jana Khalid Layla Lina Mariam Maya "
        "Noor Omar Rashid Rayan Reem Saif Salma Sara Tariq Yousef Zayed Ahmed Huda Faisal Nada "
        "Majid Rania Sultan Yara Bilal Dalia Karim Leen Mansour Noura Ibrahim Sofia Hamza Lulwa "
        "Nasser Maha Waleed Shamma Obaid Meera"
    ).split()

    def make_students(school, cls, n, prefix, offset=0):
        out = []
        for i in range(n):
            u = _user(s, f"{prefix}{i + 1 + offset:02d}@demo.atlas")
            _membership(s, u, Role.STUDENT, school_id=school.id)
            st = Student(school_id=school.id, classroom_id=cls.id, user_id=u.id, external_ref=f"{cls.name}-{i + 1:02d}",
                         first_name=first_names[(i + offset) % len(first_names)])
            s.add(st); s.flush()
            s.add(StudentClassroom(student_id=st.id, classroom_id=cls.id))
            out.append(st)
        return out
    students_4b = make_students(alnoor, cls4b, n_students, "eleve")
    students_4a = make_students(riverside, cls4a, max(6, n_students // 3), "eleve", offset=n_students)
    students_4c = make_students(alnoor, cls4c, max(6, n_students // 2), "eleve",
                                offset=n_students + max(6, n_students // 3))
    parent = _user(s, ACCOUNTS["parent"]); _membership(s, parent, Role.PARENT, organization_id=org.id)
    s.add(ParentStudent(user_id=parent.id, student_id=students_4b[0].id, source="staff"))
    s.commit()
    return org, alnoor, riverside, cls4b, cls4a, cls4c, t1, t2, t3, students_4b, students_4a, students_4c


# --- simulation --------------------------------------------------------------------------

class Latent:
    """Niveau latent par élève et compétence : un profil de déficit (racine + aval) ou fluide."""

    def __init__(self, students: List[Student], code_of_ids: List[str], closure, rng: random.Random,
                 profiles=None, levels=(1150, 1560, 1760)):
        self.rng = rng
        self.level: Dict[uuid.UUID, Dict[str, float]] = {}
        weak_lv, ok_lv, fluent_lv = levels
        order = list(students); rng.shuffle(order)
        i = 0
        for root, share in (profiles or PROFILES):
            n = round(len(order) * share)
            weak = {root} | closure(root)
            for st in order[i:i + n]:
                self.level[st.id] = {c: (rng.gauss(weak_lv, 70) if c in weak else rng.gauss(ok_lv, 70)) for c in code_of_ids}
            i += n
        for st in order[i:]:
            self.level[st.id] = {c: rng.gauss(fluent_lv, 60) for c in code_of_ids}

    def answer(self, student_id: uuid.UUID, item: Item, code: str) -> str:
        p = 1.0 / (1.0 + 10 ** ((item.difficulty_elo - self.level[student_id][code]) / 400.0))
        content = item.content_en
        if self.rng.random() < p:
            return content["answer"]
        wrong = [o for o in content.get("options", []) if o != content["answer"]] or [content["answer"]]
        return self.rng.choice(wrong)

    def teach(self, student_ids: List[uuid.UUID], root: str, closure, rng: random.Random) -> None:
        """Effet d'une mini-leçon : 70 % des membres progressent nettement sur la racine (et un
        peu en aval), les autres peu."""
        for sid in student_ids:
            gain = rng.gauss(330, 60) if rng.random() < 0.7 else rng.gauss(50, 30)
            self.level[sid][root] += gain
            for c in closure(root):
                self.level[sid][c] += gain * 0.35


def run_session(s: Session, sess: AssessmentSession, latent: Latent, code_of, max_items: int = 14) -> int:
    n = 0
    nxt = next_item(s, sess, STOP)
    while not nxt.get("done") and n < max_items:
        item = s.get(Item, uuid.UUID(nxt["item_id"]))
        selected = latent.answer(sess.student_id, item, code_of[item.competency_id])
        correct = grade_answer(item, selected, "en")
        nxt = submit_response(s, sess, item_id=item.id, is_correct=correct, config=STOP, selected=selected)
        n += 1
    return n


def simulate_class(s: Session, *, school: School, cls: Classroom, teacher: AppUser, students: List[Student],
                   weeks: int, latent: Latent, closure, code_of, comps, rng: random.Random, log) -> None:
    now = utcnow()
    this_monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    for k in range(weeks, 0, -1):
        monday = this_monday - timedelta(weeks=k)
        # --- jeudi : check-in complet → plan pour la semaine suivante ---
        marker = utcnow()
        ci = checkin_service.open_checkin(s, classroom=cls, created_by=teacher.id, kind=CheckInKind.FULL, rng=rng)
        s.commit()
        joined = 0
        for st in students:
            if rng.random() < 0.08:
                continue                                                     # absent ce jour-là
            sess = checkin_service.join_checkin(s, code=ci.code, student=st, locale=rng.choice(["en", "en", "ar"]))
            run_session(s, sess, latent, code_of); joined += 1
        checkin_service.close_checkin(s, ci, by=teacher.id)
        plan = plan_service.generate_plan_for_checkin(s, ci, by=teacher.id, week_start=(monday + timedelta(weeks=1)).date())
        s.commit()
        _backdate(s, marker, monday + timedelta(days=3, hours=10)); s.commit()
        actions = s.execute(select(PlanAction).where(PlanAction.plan_id == plan.id).order_by(PlanAction.rank)).scalars().all()
        log(f"  {cls.name} · semaine du {monday.date()} : {joined} élèves, plan {len(actions)} action(s)")
        if k == 1:
            break                                                            # le plan courant reste « à faire »
        # --- semaine suivante : enseigner les 2 premières actions, re-mesurer ---
        for j, action in enumerate(actions):
            marker = utcnow()
            if j >= 2:
                if j == 2 and rng.random() < 0.5:
                    plan_service.dismiss(s, action, by=teacher.id); s.commit()
                    _backdate(s, marker, monday + timedelta(weeks=1, days=1, hours=8)); s.commit()
                continue
            if k == weeks - 1 and j == 0:                                    # une correction de groupe enregistrée
                members = plan_service._members(s, action.id)
                others = [st.id for st in students if st.id not in {m.student_id for m in members}]
                if members and others:
                    plan_service.set_members(s, action, add=[rng.choice(others)], remove=[members[0].student_id],
                                             class_student_ids={st.id for st in students}, by=teacher.id)
                    s.commit()
            _, recheck = proof_service.mark_done(s, action, by=teacher.id); s.commit()
            root_code = code_of[action.root_cause_competency_id]
            member_ids = [uuid.UUID(x) for x in recheck.student_ids]
            latent.teach(member_ids, root_code, closure, rng)
            proof_service.start_checkin(s, recheck, by=teacher.id); s.commit()
            for sid in member_ids:
                if rng.random() < 0.15:
                    continue                                                 # absent au re-check
                st = s.get(Student, sid)
                sess = checkin_service.join_checkin(s, code=recheck.code, student=st)
                run_session(s, sess, latent, code_of, max_items=8)
            checkin_service.close_checkin(s, recheck, by=teacher.id)
            proof_service.compute_proofs(s, recheck, by=teacher.id)
            s.commit()
            _backdate(s, marker, monday + timedelta(weeks=1, days=1 + j, hours=9)); s.commit()


def add_flags(s: Session, teacher: AppUser, school: School, rng: random.Random) -> None:
    # Signalements cohérents avec la question signalée (retours test 2 : un motif tiré au hasard
    # ne correspondait pas à la question affichée dans la file de revue).
    items = s.execute(select(Item).where(Item.status == ItemStatus.ACTIVE)).scalars().all()
    items = [it for it in items if (it.provenance or {}).get("generator") == "deterministic"]
    rng.shuffle(items)

    def first(word: str):
        return next((it for it in items if word in (it.content_en or {}).get("stem", "").lower()), None)
    for it, reason, comment in (
            (first("lowest terms"), ItemFlagReason.UNCLEAR_WORDING, "Students read 'lowest terms' as 'smallest numbers'."),
            (first("compared to 1/2"), ItemFlagReason.UNCLEAR_WORDING, "The sentence stops at 'is…': several students did not know what to choose.")):
        if it is not None:
            review.flag_item(s, it, raised_by=teacher.id, reason=reason, comment=comment, school_id=school.id)
    s.commit()


def add_school_items(s: Session, teacher: AppUser, school: School, students: List[Student], rng: random.Random,
                     log=print) -> None:
    """Phase E : deux exercices écrits par l'enseignant de 4B (exemple de la maquette : les bus,
    PPCM), l'un partagé au département avec des réponses de sortie (hors mesure), l'autre privé."""
    from src.api import school_items_service as si
    from src.models.item import SchoolItemResponse
    from src.rbac.authz import UserContext
    comp = s.execute(select(Competency).where(Competency.code == "MATH.G4.NS.LCM")).scalar_one_or_none()
    if comp is None:
        return
    ctx = UserContext(teacher.id, roles=frozenset({Role.TEACHER}))
    bus = si.create_item(s, ctx, school_id=school.id, competency_id=comp.id, answer_format="NUMERIC",
                         stem_en="Two school buses leave at 8:00. One is back every 4 minutes, the other every 6 minutes. "
                                 "After how many minutes are they back together for the first time?",
                         answer="12", share_scope="department")
    lcm = si.create_item(s, ctx, school_id=school.id, competency_id=comp.id, answer_format="MCQ",
                         stem_en="What is the least common multiple of 6 and 8?", answer="24",
                         options=["12", "24", "48", "14"], share_scope="private")
    # retours test 5 (V5) : avec les réponses de l'évaluation, l'exercice dépasse le seuil de 30 réponses
    # et arrive dans la file « From schools » d'Atlas dès la démo neuve
    for st in students[:24]:
        s.add(SchoolItemResponse(item_id=bus.id, student_id=st.id, school_id=school.id, is_correct=rng.random() < 0.6))
        bus.n_responses += 1
    s.commit()
    log(f"Exercices d'école : 2 (dont 1 avec {bus.n_responses} réponses de sortie)")
    add_teacher_sequence(s, ctx, teacher, school, students, [lcm, bus], rng, log=log)


def add_suspect_exercise(s: Session, teacher: AppUser, school: School, students: List[Student], rng: random.Random,
                         log=print) -> None:
    """Phase I (I5) : un exercice de l'enseignant dont la réponse attendue est FAUSSE (8 côtés pour
    un hexagone), volontairement, pour montrer le signalement « exercice suspect » dans la démo."""
    from src.api import school_items_service as si
    from src.models.item import SchoolItemResponse
    from src.rbac.authz import UserContext
    ctx = UserContext(teacher.id, roles=frozenset({Role.TEACHER}))
    comp = s.execute(select(Competency).where(Competency.code.in_(["MATH.G1.GEO.SHAPES2D", "MATH.K.GEO.SHAPES"]))
                     .order_by(Competency.grade.desc())).scalars().first()
    if comp is None:
        return
    it = si.create_item(s, ctx, school_id=school.id, competency_id=comp.id, answer_format="MCQ",
                        stem_en="How many sides does a hexagon have?", answer="8", options=["6", "8", "5", "7"],
                        share_scope="private")
    for k, st in enumerate(students[2:14]):
        right_key = k % 5 != 0                               # la plupart choisissent 6, la vraie réponse
        s.add(SchoolItemResponse(item_id=it.id, student_id=st.id, school_id=school.id,
                                 selected="6" if right_key else "8", is_correct=not right_key))
        it.n_responses += 1
    s.commit()
    log("Exercice suspect (démo I5) : « hexagone », réponse attendue fausse")


def add_teacher_sequence(s: Session, ctx, teacher: AppUser, school: School, students: List[Student], items,
                         rng: random.Random, log=print) -> None:
    """Phase I (I4) : une évaluation de l'enseignant de 4B avec ses deux exercices, faite par une
    partie de la classe. Hors mesures Atlas (table de réponses séparée) ; eleve01 ne l'a pas faite
    pour que la démo puisse la passer."""
    from src.api import sequence_service as seqs
    from src.models.sequence import SequenceAnswer
    cls = s.get(Classroom, students[0].classroom_id) if students and students[0].classroom_id else None
    if cls is None:
        return
    seq = seqs.create(s, ctx, cls, title="Quick quiz: least common multiple", item_ids=[i.id for i in items])
    done = 0
    for st in students[1:15]:
        for pos, it in enumerate(items):
            if pos == 1 and rng.random() < 0.2:
                break                                          # quelques élèves en cours
            ok = rng.random() < (0.75 if pos == 0 else 0.55)
            s.add(SequenceAnswer(sequence_id=seq.id, student_id=st.id, item_id=it.id, position=pos + 1,
                                 selected=it.content_en["answer"] if ok else "0", is_correct=ok))
            it.n_responses += 1
        done += 1
    s.commit()
    log(f"Évaluation de l'enseignant : « {seq.title} », {done} élèves ont répondu")


def add_homework(s: Session, teacher: AppUser, cls: Classroom, students: List[Student], latent: "Latent",
                 code_of, log=print) -> None:
    """F3 : un devoir maison en cours pour 4B — 9 élèves l'ont fini, 4 l'ont commencé, les
    autres (dont eleve01, le persona élève) ne l'ont pas encore ouvert."""
    from src.api import homework_service
    by_code = {c: cid for cid, c in code_of.items()}
    wanted = [by_code[c] for c in ("MATH.G4.NS.LCM", "MATH.G4.NF.COMMON_DENOM") if c in by_code]
    if not wanted:
        return
    hw = homework_service.create(s, cls, competency_ids=wanted, n_questions=5,
                                 due_on=(datetime.now(timezone.utc) + timedelta(days=3)).date(),
                                 student_ids=None, note="Draw the multiples before you answer.", actor=teacher.id)
    s.commit()
    for i, st in enumerate(students[3:16]):
        sess = homework_service.start(s, hw, st, "en")
        run_session(s, sess, latent, code_of, max_items=5 if i < 9 else 2)
        if i < 9 and sess.status != "completed":
            sess.status, sess.stop_reason, sess.ended_at = "completed", "max_items", utcnow()
    s.commit()
    log("Devoir maison : 4B, 2 compétences, 9 terminés, 4 en cours")


def add_department_decision(s: Session, school: School, *classes: Classroom, log=print) -> None:
    """D1 : décision du coordinateur le mois précédent, sur la racine la plus fréquente de ce
    mois-là (la revue du mois courant s'ouvre sur son effet). Rien si aucun plan ce mois-là."""
    from src.api import department_service as dept
    from src.models.department import DepartmentDecision
    prev = dept.prev_month(dept.parse_month(None))
    rows = dept.root_cause_rows(s, list(classes), prev, 4)
    if not rows:
        return
    root = rows[0]["root_cause"]
    coord = s.execute(select(AppUser).where(AppUser.email == ACCOUNTS["coord"])).scalar_one()
    s.add(DepartmentDecision(
        school_id=school.id, grade=4, month=prev, created_by=coord.id,
        root_cause_competency_id=uuid.UUID(root["competency_id"]),
        text=f"Reteach “{root['label_en']}” in every Grade 4 class before moving on, from next week.",
        # retours test 4 : la décision de novembre est datée de novembre
        created_at=datetime(prev.year, prev.month, 26, 9, 0, tzinfo=timezone.utc)))
    s.commit()
    log(f"Décision de département ({prev:%Y-%m}) : {root['code']}")


def link_parent_to_student_with_next_step(s: Session, students, *, log=print) -> None:
    """Le compte parent de démo suit un élève de 4B qui a une prochaine étape mesurée (le message
    famille montre alors une vraie étape et une activité à la maison, pas seulement « rien à signaler »)."""
    from src.api.views_service import student_profile
    parent = s.execute(select(AppUser).where(AppUser.email == ACCOUNTS["parent"])).scalar_one()
    link = s.execute(select(ParentStudent).where(ParentStudent.user_id == parent.id)).scalars().first()
    for st in students:
        prof = student_profile(s, st.id)
        if prof["diagnoses"]:
            if link is not None and link.student_id != st.id:
                s.delete(link); s.flush()
                s.add(ParentStudent(user_id=parent.id, student_id=st.id, source="staff"))
                s.commit()
                log(f"Parent de démo : suit {st.first_name} (prochaine étape mesurée).")
            return


def add_science(s: Session, school, teacher, students, *, log=print) -> None:
    """Banque de sciences (décision du 2026-12-13) : chargée, relue en lot par le relecteur de
    démo et mise en mesure avec arabe provisoire — par la machine à états, comme en vrai — puis
    une classe « 4B Science » pour le même enseignant et les mêmes élèves que la 4B de maths."""
    from src.items import review as _review
    from src.items import subject_bank
    from src.items.subject_seed import seed_subject
    rep = seed_subject(s, "SCI", actor="demo")
    # Phase H : maths K-12 (programme des Émirats), chargées après la simulation des six semaines
    # (qui porte sur les fractions) ; mêmes étapes que les sciences, par la machine à états.
    rep_math = seed_subject(s, "MATH", actor="demo")
    # Toutes les autres matières des Émirats (K-12) : mêmes étapes. L'éducation islamique
    # (`expert_review`) reste en attente de relecture qualifiée : jamais de voie rapide.
    others = [c for c in subject_bank.available_banks() if c not in ("SCI", "MATH")]
    for code in others:
        seed_subject(s, code, actor="demo")
    reviewer = s.execute(select(AppUser).where(AppUser.email == ACCOUNTS["reviewer"])).scalar_one()
    pending = s.execute(select(Item).where(Item.status == ItemStatus.AI_GENERATED)).scalars().all()
    n_live = 0
    for it in pending:
        if not _review.is_bank_item(it) or _review.expert_review_required(it):
            continue
        _review.approve(s, it, reviewer=str(reviewer.id))
        _review.activate_with_provisional_arabic(s, it, reviewer=str(reviewer.id))
        n_live += 1
    sci = Classroom(school_id=school.id, name="4B Science", grade=4, subject="SCI")
    s.add(sci); s.flush()
    s.add(TeacherClassroom(user_id=teacher.id, classroom_id=sci.id))
    for st in students:
        s.add(StudentClassroom(student_id=st.id, classroom_id=sci.id))
    s.commit()
    log(f"Banques : sciences {rep.competencies_created} et maths K-12 {rep_math.competencies_created} compétences, "
        f"autres matières : {', '.join(others) or 'aucune'} ; "
        f"{n_live} questions en mesure (arabe provisoire), classe 4B Science.")


# Classe de 10e (phase H, maths K-12) : profils de lacune au niveau lycée, niveaux latents calés
# sur la difficulté a priori des banques (G10 ≈ 2100–2250 Elo).
LYCEE_PROFILES = [("MATH.G9.ALG.FACTOR", 0.30), ("MATH.G8.GEO.PYTHAGORAS", 0.25), ("MATH.G9.ALG.SYSTEMS", 0.20)]


def add_lycee(s: Session, school, rng: random.Random, *, n_students: int = 18, weeks: int = 2, log=print) -> None:
    """Une classe de 10e à Al Noor (prof10@demo.atlas, lycee01…) : deux semaines de boucle sur la
    banque de maths K-12, dans la bande de niveaux G8–G11."""
    t10 = _user(s, "prof10@demo.atlas"); _membership(s, t10, Role.TEACHER, school_id=school.id)
    cls = Classroom(school_id=school.id, name="10A", grade=10)
    s.add(cls); s.flush()
    s.add(TeacherClassroom(user_id=t10.id, classroom_id=cls.id))
    names = ("Abdulla Alia Hessa Humaid Jassim Latifa Maitha Mohammed Moza Rashed Rawdha Sheikha Suhail "
             "Fatma Khalifa Mariam Saeed Shamsa Theyab Ayesha").split()
    students = []
    for i in range(n_students):
        u = _user(s, f"lycee{i + 1:02d}@demo.atlas")
        _membership(s, u, Role.STUDENT, school_id=school.id)
        st = Student(school_id=school.id, classroom_id=cls.id, user_id=u.id, external_ref=f"10A-{i + 1:02d}",
                     first_name=names[i % len(names)])
        s.add(st); s.flush()
        s.add(StudentClassroom(student_id=st.id, classroom_id=cls.id))
        students.append(st)
    s.commit()
    comps, code_of, closure = _graph(s)
    codes = [c for cid, c in code_of.items() if 8 <= comps[cid].grade <= 11]
    latent = Latent(students, codes, closure, rng, profiles=LYCEE_PROFILES, levels=(1850, 2200, 2400))
    for st in students:   # compétences hors bande : jamais servies, niveau neutre pour la simulation
        for c in code_of.values():
            latent.level[st.id].setdefault(c, 2200.0)
    simulate_class(s, school=school, cls=cls, teacher=t10, students=students, weeks=weeks,
                   latent=latent, closure=closure, code_of=code_of, comps=comps, rng=rng, log=log)
    log(f"Classe 10A : {n_students} élèves, {weeks} semaines de boucle (prof10@demo.atlas).")


# Une classe par matière (2026-12-13) : toutes les banques testables en classe, à des niveaux
# répartis de la maternelle à la 12e. Un seul enseignant (matieres@demo.atlas) les a toutes,
# pour passer d'une matière à l'autre par le sélecteur de classe ; élèves `<code>01…`.
SUBJECT_CLASSES = [
    # Éducation islamique : masquée aux écoles au lancement (décision du 2026-12-15), donc pas de classe.
    ("ART", 0, "KG2 Arts"), ("ENG", 2, "2A English"),
    ("PE", 5, "5A Physical Education"), ("ARA", 6, "6A Arabic"), ("SOC", 7, "7A Social Studies"),
    ("ICT", 8, "8A Computing and AI"), ("BIO", 9, "9A Biology"), ("BUS", 9, "9B Business"),
    ("CHE", 10, "10B Chemistry"), ("PHY", 11, "11A Physics"), ("HSC", 12, "12A Health Sciences"),
]
SUBJECT_TEACHER = "matieres@demo.atlas"
# Quatre semaines : assez de réponses par compétence pour que des compétences passent « mesurées »
# (6 réponses directes) — avec deux, toutes les cartes restaient « estimées » (Q32, 2026-12-13).
SUBJECT_WEEKS = 4


def add_subject_classes(s: Session, school, rng: random.Random, *, n_students: int = 12, weeks: int = SUBJECT_WEEKS,
                        log=print) -> None:
    """Une classe de démo par matière (hors maths et 4B Science, déjà là), avec deux semaines de
    boucle simulée sur la banque de la matière. L'éducation islamique n'a aucune question en mesure
    (relecture qualifiée obligatoire) : sa classe existe, sans simulation, pour voir l'écran vide."""
    teacher = _user(s, SUBJECT_TEACHER); _membership(s, teacher, Role.TEACHER, school_id=school.id)
    names = ("Abdulla Alia Hessa Humaid Jassim Latifa Maitha Mohammed Moza Rashed Rawdha Sheikha "
             "Suhail Fatma Khalifa Mariam Saeed Shamsa").split()
    for code, grade, name in SUBJECT_CLASSES:
        cls = Classroom(school_id=school.id, name=name, grade=grade, subject=code)
        s.add(cls); s.flush()
        s.add(TeacherClassroom(user_id=teacher.id, classroom_id=cls.id))
        students = []
        for i in range(n_students):
            u = _user(s, f"{code.lower()}{i + 1:02d}@demo.atlas")
            _membership(s, u, Role.STUDENT, school_id=school.id)
            st = Student(school_id=school.id, classroom_id=cls.id, user_id=u.id,
                         external_ref=f"{code}-{i + 1:02d}", first_name=names[(i + grade) % len(names)])
            s.add(st); s.flush()
            s.add(StudentClassroom(student_id=st.id, classroom_id=cls.id))
            students.append(st)
        s.commit()
        n_live = s.execute(select(func.count(Item.id)).join(Competency, Competency.id == Item.competency_id)
                           .where(Competency.subject == code, Item.status == ItemStatus.ACTIVE)).scalar() or 0
        if not n_live:
            log(f"  {name} : aucune question en mesure, pas de simulation")
            continue
        comps, code_of, closure = _graph(s, code)
        band = [c for cid, c in code_of.items() if max(0, grade - 1) <= comps[cid].grade <= grade]
        # deux profils de lacune : les compétences de la bande qui en bloquent le plus en aval
        roots = sorted(band, key=lambda c: (-len(closure(c)), c))[:2]
        profiles = list(zip(roots, (0.30, 0.25)))
        base = 1100 + 100 * grade
        latent = Latent(students, list(code_of.values()), closure, rng, profiles=profiles,
                        levels=(base - 250, base + 120, base + 320))
        simulate_class(s, school=school, cls=cls, teacher=teacher, students=students, weeks=weeks,
                       latent=latent, closure=closure, code_of=code_of, comps=comps, rng=rng, log=log)
    log(f"Classes par matière : {len(SUBJECT_CLASSES)} classes, {n_students} élèves chacune ({SUBJECT_TEACHER}).")
    # 4B Science (prof@, élèves de 4B) : deux semaines aussi (retours test 2 : la fiche d'un élève
    # ouverte depuis cette classe affichait « 0 measured », faute de tout historique en sciences).
    sci = s.execute(select(Classroom).where(Classroom.school_id == school.id, Classroom.name == "4B Science")).scalar_one_or_none()
    if sci is not None:
        t1 = s.execute(select(AppUser).where(AppUser.email == ACCOUNTS["teacher"])).scalar_one()
        sci_students = [s.get(Student, sid) for sid in s.execute(
            select(StudentClassroom.student_id).where(StudentClassroom.classroom_id == sci.id)).scalars()]
        comps, code_of, closure = _graph(s, "SCI")
        band = [c for cid, c in code_of.items() if 3 <= comps[cid].grade <= 4]
        roots = sorted(band, key=lambda c: (-len(closure(c)), c))[:2]
        latent = Latent(sci_students, list(code_of.values()), closure, rng, profiles=list(zip(roots, (0.30, 0.25))),
                        levels=(1150, 1620, 1820))
        simulate_class(s, school=school, cls=sci, teacher=t1, students=sci_students, weeks=weeks,
                       latent=latent, closure=closure, code_of=code_of, comps=comps, rng=rng, log=log)


def main(argv: Optional[List[str]] = None) -> dict:
    p = argparse.ArgumentParser()
    p.add_argument("--weeks", type=int, default=6)
    p.add_argument("--students", type=int, default=26)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--quiet", action="store_true")
    args = p.parse_args(argv)
    rng = random.Random(args.seed)
    log = (lambda *_: None) if args.quiet else print

    with SessionLocal(bind=make_engine()) as s:
        activated = ensure_bank(s)
        n_lessons = ensure_lessons(s)
        reset_tenant(s)
        (org, alnoor, riverside, cls4b, cls4a, cls4c, t1, t2, t3,
         st4b, st4a, st4c) = build_tenant(s, n_students=args.students, rng=rng)
        comps, code_of, closure = _graph(s)
        codes = list(code_of.values())
        log(f"Banque : {activated} items activés ; leçons créées : {n_lessons}")
        latent4b = Latent(st4b, codes, closure, rng)
        simulate_class(s, school=alnoor, cls=cls4b, teacher=t1, students=st4b, weeks=args.weeks,
                       latent=latent4b, closure=closure, code_of=code_of, comps=comps, rng=rng, log=log)
        simulate_class(s, school=riverside, cls=cls4a, teacher=t2, students=st4a, weeks=min(2, args.weeks),
                       latent=Latent(st4a, codes, closure, rng), closure=closure, code_of=code_of, comps=comps, rng=rng, log=log)
        simulate_class(s, school=alnoor, cls=cls4c, teacher=t3, students=st4c, weeks=min(3, args.weeks),
                       latent=Latent(st4c, codes, closure, rng), closure=closure, code_of=code_of, comps=comps, rng=rng, log=log)
        add_flags(s, t1, alnoor, rng)
        add_department_decision(s, alnoor, cls4b, cls4c, log=log)
        add_school_items(s, t1, alnoor, st4b, rng, log=log)
        add_homework(s, t1, cls4b, st4b, latent4b, code_of, log=log)
        link_parent_to_student_with_next_step(s, st4b, log=log)
        add_science(s, alnoor, t1, st4b, log=log)
        add_suspect_exercise(s, t1, alnoor, st4b, rng, log=log)     # après la banque K-12 (géométrie)
        add_lycee(s, alnoor, rng, log=log)
        add_subject_classes(s, alnoor, rng, log=log)
        # comptes créés avant le début du pilote (retours test 2 : « Created 13 December » pour un
        # enseignant actif depuis le 2 décembre)
        since = utcnow() - timedelta(weeks=args.weeks + 1)
        s.execute(update(AppUser).where(AppUser.email.like("%@demo.atlas")).values(created_at=since))
        s.commit()
        summary = {
            "organization_id": str(org.id), "school_id": str(alnoor.id), "classroom_id": str(cls4b.id),
            "plans": len(s.execute(select(WeeklyPlan)).scalars().all()),
            "active_plans": len(s.execute(select(WeeklyPlan).where(WeeklyPlan.status == PlanStatus.ACTIVE)).scalars().all()),
            "active_plan": s.execute(select(WeeklyPlan).where(WeeklyPlan.classroom_id == cls4b.id,
                                                              WeeklyPlan.status == PlanStatus.ACTIVE)).scalars().first() is not None,
            "proofs": len(s.execute(select(Proof)).scalars().all()),
            "checkins": len(s.execute(select(CheckIn)).scalars().all()),
            "responses": len(s.execute(select(Response)).scalars().all()),
        }
    log("\nDémo prête." + "".join(f"\n  {k}: {v}" for k, v in summary.items()))
    log("\nComptes (SSO simulé : OIDC_DEV_LOGIN=1, POST /dev/login) :")
    for k, v in ACCOUNTS.items():
        log(f"  {k:9s} {v}")
    log(f"  élèves    eleve01@demo.atlas … eleve{args.students:02d}@demo.atlas")
    log("  10e       prof10@demo.atlas · lycee01@demo.atlas … lycee18@demo.atlas")
    log(f"  matières  {SUBJECT_TEACHER} · " + ", ".join(f"{c.lower()}01" for c, _, _ in SUBJECT_CLASSES) + " …")
    return summary


if __name__ == "__main__":
    main()
