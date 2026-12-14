"""Items d'école (refonte phase E) — logique testable sans HTTP.

E1 · Un enseignant (ou le coordinateur) écrit un exercice rattaché à UNE compétence du graphe.
Contrôles automatiques déterministes (`src/items/school_checks.py`) ; un contrôle bloquant
empêche l'enregistrement. L'item naît `class_use` : utilisable en classe, JAMAIS servi en
session de mesure (`active_pool` ne sert que `active`).

Partage (`share_scope`) : `private` = son auteur seul ; `department` = les enseignants et le
coordinateur de l'école propriétaire. Un item ne sort jamais de son école (isolation tenant) ;
l'entrée dans la banque partagée passe par la revue Atlas (E3).

E2 · Question de sortie : à la fin de sa session, l'élève reçoit au plus UN item d'école de son
école, sur une compétence travaillée (réponses de la session, racines des actions du plan dont il
est membre), qu'il n'a pas encore vu. Sa réponse va dans `school_item_response`, HORS MESURE :
jamais dans `response`, aucun effet sur la maîtrise ni sur la difficulté.

E3 · Passage en mesure : à partir de `SCHOOL_ITEM_MIN_RESPONSES` réponses (Q7, tranché le
2026-12-12 : 30), la file de revue propose `class_use → human_reviewed` (machine à états,
`src/items/review.py`), avec une difficulté estimée depuis le taux de réussite observé.
"""
from __future__ import annotations

import math
import os
import uuid
from typing import Dict, List, Optional, Set

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.engine.service import start_ability
from src.engine.service import ELO_START
from src.items import school_checks
from src.models.base import AnswerFormat, ItemOrigin, ItemStatus, PlanActionStatus, Role, utcnow
from src.models.competency import Competency
from src.models.item import Item, SchoolItemResponse
from src.models.measurement import Response, Student, StudentCompetencyAbility
from src.models.org import Classroom, StudentClassroom, TeacherClassroom
from src.models.plan import PlanAction, PlanActionMember, WeeklyPlan
from src.models.session import AssessmentSession
from src.rbac.authz import UserContext, is_super

SHARE_SCOPES = ("private", "department", "organization")   # I3 : « organization » = toutes les écoles du groupe


def min_responses() -> int:
    """Seuil Q7 (tranché le 2026-12-12 : 30), réglable par l'exploitation sans migration."""
    try:
        return max(1, int(os.environ.get("SCHOOL_ITEM_MIN_RESPONSES", "30")))
    except ValueError:
        return 30


class SchoolItemError(ValueError):
    pass


# --- périmètre -------------------------------------------------------------------------

def author_school_ids(s: Session, ctx: UserContext) -> Set[uuid.UUID]:
    """Écoles où l'appelant peut écrire des items : celles de ses classes (enseignant) et de sa
    portée coordinateur."""
    out: Set[uuid.UUID] = {sid for sid, _ in ctx.dept_scopes}
    if ctx.classroom_ids:
        out |= set(s.execute(select(Classroom.school_id).where(Classroom.id.in_(list(ctx.classroom_ids)),
                                                               Classroom.deleted_at.is_(None))).scalars())
    return out


def can_author(s: Session, ctx: UserContext, school_id: uuid.UUID) -> bool:
    if is_super(ctx):
        return True
    return ctx.has(Role.TEACHER, Role.DEPT_LEAD) and school_id in author_school_ids(s, ctx)


def can_see(s: Session, ctx: UserContext, item: Item) -> bool:
    """Lecture d'un item d'école : auteur ; si partagé au département, le personnel enseignant
    de l'école ; le staff Atlas de la banque (relecteur, linguiste, super admin)."""
    if item.origin != ItemOrigin.SCHOOL or item.deleted_at is not None:
        return False
    if ctx.has(Role.SUPER_ADMIN, Role.CONTENT_REVIEWER, Role.LINGUIST):
        return True
    if item.owner_user_id == ctx.user_id:
        return True
    mine = author_school_ids(s, ctx)
    if item.share_scope == "organization":
        return item.owner_school_id in org_school_ids(s, mine)
    return item.share_scope == "department" and item.owner_school_id in mine


def org_school_ids(s: Session, school_ids: Set[uuid.UUID]) -> Set[uuid.UUID]:
    """Écoles des mêmes organisations que `school_ids` (partage « organisation », phase I)."""
    from src.models.measurement import School
    if not school_ids:
        return set()
    orgs = set(s.execute(select(School.organization_id).where(School.id.in_(list(school_ids)))).scalars())
    return set(s.execute(select(School.id).where(School.organization_id.in_(list(orgs)))).scalars())


def can_edit(ctx: UserContext, item: Item) -> bool:
    return is_super(ctx) or item.owner_user_id == ctx.user_id


# --- E1 · création ---------------------------------------------------------------------

def _content(stem: str, answer: str, options: Optional[List[str]], figure: Optional[dict] = None,
             option_figures: Optional[list] = None) -> dict:
    c = {"stem": stem.strip(), "answer": answer.strip()}
    if options:
        c["options"] = [str(o).strip() for o in options if str(o).strip()]
    if figure:
        c["figure"] = figure
    if option_figures and any(option_figures):
        c["option_figures"] = option_figures
    return c


def _check_figures(s: Session, school_id: uuid.UUID, figure: Optional[dict], option_figures: Optional[list],
                   n_options: int) -> tuple:
    """Phase I : figures de l'énoncé et des options — image de la même organisation (ou globale)."""
    from src.items.figures import FigureError, validate_figure
    from src.models.asset import Asset
    from src.models.measurement import School
    org = s.get(School, school_id).organization_id if s.get(School, school_id) else None
    try:
        fig = validate_figure(figure)
        opts = [validate_figure(f, f"option_figures[{i}]") if f else None for i, f in enumerate(option_figures or [])]
    except FigureError as e:
        raise SchoolItemError(str(e))
    if opts and len(opts) != n_options:
        raise SchoolItemError("option_figures : une entrée par option (null si pas de figure)")
    for f in [fig] + opts:
        if f and f.get("asset_id"):
            a = s.get(Asset, uuid.UUID(f["asset_id"]))
            if a is None or (a.organization_id is not None and a.organization_id != org):
                raise SchoolItemError("figure : image introuvable ou d'une autre organisation")
    return fig, (opts or None)


def check_draft(*, stem_en: str, answer: str, answer_format: str, options: Optional[List[str]] = None,
                stem_ar: Optional[str] = None, subject: str = "MATH") -> dict:
    checks = school_checks.run_checks(stem_en=stem_en, answer=answer, answer_format=answer_format,
                                      options=options, stem_ar=stem_ar, subject=subject)
    return {"checks": checks, "blocking": bool(school_checks.blocking(checks))}


def create_item(s: Session, ctx: UserContext, *, school_id: uuid.UUID, competency_id: uuid.UUID,
                answer_format: str, stem_en: str, answer: str, options: Optional[List[str]] = None,
                stem_ar: Optional[str] = None, options_ar: Optional[List[str]] = None,
                share_scope: str = "private", figure: Optional[dict] = None, option_figures: Optional[list] = None,
                figure_alt_ar: Optional[str] = None) -> Item:
    if share_scope not in SHARE_SCOPES:
        raise SchoolItemError(f"share_scope : {' | '.join(SHARE_SCOPES)}")
    try:
        fmt = AnswerFormat(answer_format.upper())
    except ValueError:
        raise SchoolItemError("answer_format : MCQ | NUMERIC | SHORT")
    comp = s.get(Competency, competency_id)
    if comp is None:
        raise SchoolItemError("compétence inconnue : un exercice est toujours rattaché à une compétence")
    res = check_draft(stem_en=stem_en, answer=answer, answer_format=fmt.value, options=options, stem_ar=stem_ar,
                      subject=comp.subject or "MATH")
    if res["blocking"]:
        raise SchoolItemError("contrôles bloquants : " + ", ".join(c["key"] for c in school_checks.blocking(res["checks"])))
    fig, opt_figs = _check_figures(s, school_id, figure, option_figures,
                                   len(options or []) if fmt == AnswerFormat.MCQ else 0)
    content_ar = None
    if (stem_ar or "").strip():
        fig_ar = dict(fig, alt=figure_alt_ar.strip()) if fig and (figure_alt_ar or "").strip() else fig
        content_ar = _content(stem_ar, answer, options_ar if options_ar else options, fig_ar, opt_figs)
    it = Item(
        competency_id=comp.id, content_en=_content(stem_en, answer, options if fmt == AnswerFormat.MCQ else None,
                                                   fig, opt_figs),
        content_ar=content_ar, answer_format=fmt, difficulty_prior=float(ELO_START), status=ItemStatus.CLASS_USE,
        origin=ItemOrigin.SCHOOL, owner_school_id=school_id, owner_user_id=ctx.user_id, share_scope=share_scope,
        ar_validated=False, n_responses=0,
        provenance={"author": str(ctx.user_id), "created_via": "builder", "checks": res["checks"]},
    )
    s.add(it)
    s.flush()
    return it


def update_item(s: Session, item: Item, *, share_scope: Optional[str] = None, stem_en: Optional[str] = None,
                answer: Optional[str] = None, options: Optional[List[str]] = None,
                stem_ar: Optional[str] = None, figure: Optional[dict] = None,
                option_figures: Optional[list] = None, clear_figure: bool = False) -> Item:
    """Partage modifiable à tout moment ; contenu modifiable tant qu'aucun élève n'a répondu (les
    réponses resteraient attachées à un autre énoncé). Hors `class_use` : passer par la revue."""
    if share_scope is not None:
        if share_scope not in SHARE_SCOPES:
            raise SchoolItemError(f"share_scope : {' | '.join(SHARE_SCOPES)}")
        item.share_scope = share_scope
    if any(v is not None for v in (stem_en, answer, options, stem_ar, figure, option_figures)) or clear_figure:
        if item.status != ItemStatus.CLASS_USE:
            raise SchoolItemError("item en revue ou en mesure : contenu figé")
        if _answered(s, item):
            raise SchoolItemError("des élèves ont déjà répondu : créer un nouvel exercice")
        en = dict(item.content_en)
        new_stem, new_answer = stem_en if stem_en is not None else en["stem"], answer if answer is not None else en["answer"]
        new_opts = options if options is not None else en.get("options")
        res = check_draft(stem_en=new_stem, answer=new_answer, answer_format=item.answer_format.value,
                          options=new_opts, stem_ar=stem_ar)
        if res["blocking"]:
            raise SchoolItemError("contrôles bloquants : " + ", ".join(c["key"] for c in school_checks.blocking(res["checks"])))
        old_fig = None if clear_figure else en.get("figure")
        old_opt_figs = None if clear_figure else en.get("option_figures")
        fig, opt_figs = _check_figures(s, item.owner_school_id, figure if figure is not None else old_fig,
                                       option_figures if option_figures is not None else old_opt_figs,
                                       len(new_opts or []) if item.answer_format == AnswerFormat.MCQ else 0) \
            if item.owner_school_id else (None, None)
        item.content_en = _content(new_stem, new_answer, new_opts if item.answer_format == AnswerFormat.MCQ else None,
                                   fig, opt_figs)
        if stem_ar is not None:
            item.content_ar = _content(stem_ar, new_answer, new_opts, fig, opt_figs) if stem_ar.strip() else None
            item.ar_validated = False
        elif item.content_ar:
            ar = dict(item.content_ar)
            ar.pop("figure", None); ar.pop("option_figures", None)
            if fig:
                ar["figure"] = dict(fig, alt=(item.content_ar.get("figure") or {}).get("alt") or fig.get("alt"))
            if opt_figs:
                ar["option_figures"] = opt_figs
            item.content_ar = ar
        prov = dict(item.provenance or {}); prov["checks"] = res["checks"]; item.provenance = prov
    s.flush()
    return item


def _class_answers(s: Session, item: Item) -> list:
    """(élève, juste) de toutes les réponses en usage de classe : questions de sortie et séquences
    de l'enseignant (phase I) — mêmes chiffres partout (compteur, réussite, signalement)."""
    from src.models.sequence import SequenceAnswer
    rows = list(s.execute(select(SchoolItemResponse.student_id, SchoolItemResponse.is_correct)
                          .where(SchoolItemResponse.item_id == item.id)).all())
    rows += list(s.execute(select(SequenceAnswer.student_id, SequenceAnswer.is_correct)
                           .where(SequenceAnswer.item_id == item.id)).all())
    return rows


def stats(s: Session, item: Item) -> dict:
    rows = [ok for _, ok in _class_answers(s, item)]
    n = len(rows)
    return {"n_responses": n, "success_rate": round(sum(rows) / n, 2) if n else None,
            "min_responses": min_responses(), "eligible_for_review": n >= min_responses()}


def _author_email(s: Session, item: Item) -> Optional[str]:
    """H39 : auteur visible des collègues de l'école (exercices partagés au département)."""
    if item.owner_user_id is None:
        return None
    from src.models.org import AppUser
    u = s.get(AppUser, item.owner_user_id)
    return u.email if u is not None else None


def duplicate_item(s: Session, ctx: UserContext, item: Item) -> Item:
    """H39 : copie privée, modifiable, à l'auteur appelant (même école, même compétence).
    Sert aussi à « modifier » un exercice déjà répondu, dont le contenu est figé."""
    en, ar = dict(item.content_en or {}), dict(item.content_ar or {}) if item.content_ar else None
    copy = Item(
        competency_id=item.competency_id, content_en=en, content_ar=ar, answer_format=item.answer_format,
        difficulty_prior=float(ELO_START), status=ItemStatus.CLASS_USE, origin=ItemOrigin.SCHOOL,
        owner_school_id=item.owner_school_id, owner_user_id=ctx.user_id, share_scope="private",
        ar_validated=False, n_responses=0,
        provenance={"author": str(ctx.user_id), "created_via": "duplicate", "duplicated_from": str(item.id),
                    "checks": (item.provenance or {}).get("checks", [])},
    )
    s.add(copy)
    s.flush()
    return copy


def payload(s: Session, item: Item, *, comps: Optional[Dict[uuid.UUID, Competency]] = None) -> dict:
    comp = (comps or {}).get(item.competency_id) or s.get(Competency, item.competency_id)
    return {
        "id": str(item.id), "status": item.status.value, "answer_format": item.answer_format.value,
        "competency": None if comp is None else {"competency_id": str(comp.id), "code": comp.code,
                                                 "label_en": comp.label_en, "label_ar": comp.label_ar,
                                                 "grade": comp.grade, "subject": comp.subject or "MATH"},
        "content_en": item.content_en, "content_ar": item.content_ar, "ar_validated": item.ar_validated,
        "share_scope": item.share_scope, "owner_school_id": str(item.owner_school_id) if item.owner_school_id else None,
        "mine": None, "in_measurement": item.status in (ItemStatus.ACTIVE,),
        "checks": (item.provenance or {}).get("checks", []),
        "stats": stats(s, item),
        "author_email": _author_email(s, item),
        "content_editable": item.status == ItemStatus.CLASS_USE and not _answered(s, item),
        # Phase I (I5) : signal « exercice suspect » d'après les réponses des élèves (ou None)
        "suspect": _suspect(s, item),
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }


def _answered(s: Session, item: Item) -> bool:
    from src.api.suspect_service import has_answers
    return has_answers(s, item)


def _suspect(s: Session, item: Item) -> Optional[dict]:
    from src.api.suspect_service import suspicion
    return suspicion(s, item) if item.origin == ItemOrigin.SCHOOL else None


def visible_items(s: Session, ctx: UserContext, *, competency_id: Optional[uuid.UUID] = None) -> List[Item]:
    q = select(Item).where(Item.origin == ItemOrigin.SCHOOL, Item.deleted_at.is_(None))
    if competency_id is not None:
        q = q.where(Item.competency_id == competency_id)
    if not ctx.has(Role.SUPER_ADMIN, Role.CONTENT_REVIEWER, Role.LINGUIST):
        schools = org_school_ids(s, author_school_ids(s, ctx))
        q = q.where(Item.owner_school_id.in_(list(schools)) if schools else Item.owner_user_id == ctx.user_id)
    items = [it for it in s.execute(q.order_by(Item.created_at.desc())).scalars() if can_see(s, ctx, it)]
    return items


# --- E2 · question de sortie (élève, hors mesure) ----------------------------------------

def _student_classes(s: Session, st: Student) -> Set[uuid.UUID]:
    ids = set(s.execute(select(StudentClassroom.classroom_id).where(StudentClassroom.student_id == st.id)).scalars())
    if st.classroom_id:
        ids.add(st.classroom_id)
    return ids


def _eligible_for_student(s: Session, st: Student) -> List[Item]:
    """Items d'école utilisables avec cet élève : son école ; privés seulement si l'auteur est
    l'un de ses enseignants ; partagés au département sinon."""
    classes = _student_classes(s, st)
    teachers = set(s.execute(select(TeacherClassroom.user_id).where(
        TeacherClassroom.classroom_id.in_(list(classes)))).scalars()) if classes else set()
    schools = org_school_ids(s, {st.school_id}) if st.school_id else set()
    items = s.execute(select(Item).where(Item.origin == ItemOrigin.SCHOOL, Item.owner_school_id.in_(list(schools)),
                                         Item.status == ItemStatus.CLASS_USE, Item.deleted_at.is_(None))).scalars()
    return [it for it in items
            if it.share_scope == "organization"
            or (it.owner_school_id == st.school_id and (it.share_scope == "department" or it.owner_user_id in teachers))]


def _focus_competencies(s: Session, sess: AssessmentSession, st: Student) -> Set[uuid.UUID]:
    """Compétences travaillées : réponses de la session + racines des actions du plan (non
    abandonnées) dont l'élève est membre actif."""
    comps = set(s.execute(select(Response.competency_id).where(Response.session_id == sess.id)).scalars())
    for a in s.execute(select(PlanAction).join(PlanActionMember, PlanActionMember.action_id == PlanAction.id)
                       .where(PlanActionMember.student_id == st.id, PlanActionMember.removed_by_teacher.is_(False),
                              PlanAction.status != PlanActionStatus.DISMISSED)).scalars():
        comps.add(a.root_cause_competency_id)
    return comps


def exit_question(s: Session, sess: AssessmentSession, *, lang: str = "en") -> Optional[dict]:
    # H10 (retours test 2026-12) : un devoir maison s'arrête au nombre de questions annoncé —
    # pas de question de sortie ajoutée ensuite.
    if sess.homework_id is not None:
        return None
    st = s.get(Student, sess.student_id)
    if st is None:
        return None
    focus = _focus_competencies(s, sess, st)
    seen = set(s.execute(select(SchoolItemResponse.item_id).where(SchoolItemResponse.student_id == st.id)).scalars())
    pool = [it for it in _eligible_for_student(s, st) if it.competency_id in focus and it.id not in seen]
    # Session en arabe : on saute la question tant qu'elle n'a pas d'arabe validé par le linguiste
    # (décision produit du 2026-12-12) ; jamais d'anglais imposé à un élève qui travaille en arabe.
    if lang == "ar":
        pool = [it for it in pool if it.ar_validated and it.content_ar]
    if not pool:
        return None
    # déterministe : l'item le moins répondu d'abord (il approche moins vite du seuil), puis l'id
    it = sorted(pool, key=lambda x: (x.n_responses, str(x.id)))[0]
    content = it.content_ar if lang == "ar" else it.content_en
    return {"item_id": str(it.id), "answer_format": it.answer_format.value,
            "content": {k: v for k, v in content.items() if k != "answer"},       # jamais la réponse
            "language": "ar" if content is it.content_ar else "en", "counts_in_mastery": False}


def record_exit_answer(s: Session, sess: AssessmentSession, *, item_id: uuid.UUID, answer: str) -> dict:
    st = s.get(Student, sess.student_id)
    it = s.get(Item, item_id)
    if st is None or it is None or it not in _eligible_for_student(s, st):
        raise SchoolItemError("question de sortie non disponible pour cet élève")
    if s.execute(select(SchoolItemResponse.id).where(SchoolItemResponse.item_id == it.id,
                                                     SchoolItemResponse.student_id == st.id)).first():
        raise SchoolItemError("déjà répondu")
    ok = school_checks.is_correct(it.answer_format.value, it.content_en.get("answer", ""), answer)
    s.add(SchoolItemResponse(item_id=it.id, student_id=st.id, school_id=st.school_id, session_id=sess.id,
                             is_correct=ok, selected=(answer or "")[:200]))
    it.n_responses = (it.n_responses or 0) + 1        # compteur du seuil Q7 (class_use uniquement)
    s.flush()
    return {"is_correct": ok, "counts_in_mastery": False}


# --- E3 · difficulté estimée au passage en mesure -----------------------------------------

def estimated_difficulty(s: Session, item: Item) -> Optional[dict]:
    """Difficulté Elo estimée depuis les réponses en classe (sortie et séquences) : d = ā + 400·log10((1−p)/p), avec ā
    l'estimation moyenne des répondants sur la compétence (1500 si inconnue) et p le taux de
    réussite borné à [0,05 ; 0,95]. Déterministe ; consigné dans la provenance."""
    rows = _class_answers(s, item)
    if not rows:
        return None
    p = sum(1 for _, ok in rows if ok) / len(rows)
    pc = min(0.95, max(0.05, p))
    abil = []
    for sid, _ in rows:
        ab = s.get(StudentCompetencyAbility, (sid, item.competency_id))
        abil.append(ab.ability_elo if ab else float(start_ability(s, item.competency_id)))
    mean_a = sum(abil) / len(abil)
    d = mean_a + 400.0 * math.log10((1 - pc) / pc)
    return {"difficulty": round(d, 1), "success_rate": round(p, 3), "n": len(rows), "mean_ability": round(mean_a, 1)}
