"""File de revue de la banque (refonte A4, écran O2) — logique pure, testable.

Une file UNIQUE, quatre sources :
- `flag`       : items portant au moins un signalement ouvert (enseignants, coordinateurs, staff) ;
- `validation` : items qui échouent aux contrôles automatiques — structure (ItemContent, MCQ)
                 ou fidélité EN↔AR (`ar_fidelity_errors`, drapeau `ar_math_broken`) ;
- `school`     : items d'école (origin = school, phase E) ;
- `import`     : questions d'un programme importé (origin = import, F5) en attente de revue ;
- `new`        : questions hors maths écrites par le staff ou proposées par l'IA (F6) ;
- `arabic`     : arabe à valider (revus en EN, `ar_validated` faux — la file du linguiste).

Regroupement par gabarit (le générateur, `code` de `template_key`) : une faute se corrige au
gabarit, pas item par item. Les actions renvoyées dépendent du rôle : le relecteur de contenu
approuve, rejette, met en quarantaine, tranche les signalements ; le super admin peut aussi
activer, réhabiliter et régénérer. Toute transition passe par `review.promote` (invariant 6).
"""
from __future__ import annotations

import uuid
from typing import Dict, List, Optional

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.items.arabic import ar_fidelity_errors
from src.items.review import item_subject
from src.models.base import AnswerFormat, ItemFlagStatus, ItemOrigin, ItemStatus
from src.models.competency import Competency
from src.models.item import Item, ItemContent, ItemFlag
from src.rbac.authz import UserContext, is_super

SOURCES = ("flag", "validation", "school", "import", "new", "arabic")

# Transition demandée → action nommée (contrôle par rôle dans `allowed_actions`).
TRANSITION_ACTION = {
    ItemStatus.HUMAN_REVIEWED: "approve",
    ItemStatus.QUARANTINED: "quarantine",
}
SUPER_ONLY_ACTIONS = frozenset({"activate", "rehabilitate", "regenerate"})


def structural_issue(item: Item) -> Optional[str]:
    """Contrôle automatique de structure (même règle que scripts/validate_bank.py)."""
    try:
        c = ItemContent.model_validate(item.content_en or {})
    except ValidationError as e:
        return f"contenu EN invalide : {str(e)[:80]}"
    if item.answer_format == AnswerFormat.MCQ:
        opts = c.options or []
        if len(opts) < 2:
            return "MCQ avec moins de 2 options"
        if c.answer not in opts:
            return "réponse absente des options"
        if len(set(opts)) != len(opts):
            return "options en doublon"
    return None


def validation_errors(item: Item) -> List[str]:
    errs: List[str] = []
    issue = structural_issue(item)
    if issue:
        errs.append(issue)
    if item.content_ar:
        errs.extend(ar_fidelity_errors(item.content_en or {}, item.content_ar, item_subject(item)))
    if (item.provenance or {}).get("ar_math_broken"):
        errs.append("arabe signalé (ar_math_broken)")
    return errs


def needs_arabic(item: Item) -> bool:
    """H23 (retours test 2026-12) : UNE définition pour la file de la linguiste et le compteur
    « Arabic to validate » — arabe non validé d'une question déjà relue (ou en service), pas
    d'un brouillon IA pas encore relu ni d'un exercice d'école resté en classe."""
    return (not item.ar_validated and item.deleted_at is None
            and item.status in (ItemStatus.HUMAN_REVIEWED, ItemStatus.LINGUIST_VALIDATED, ItemStatus.ACTIVE))


def school_item_ready(item: Item) -> bool:
    """H22 : un exercice d'école n'entre dans la file Atlas que PARTAGÉ au département et après le
    seuil de réponses (Q7). « Only me » reste chez son auteur, jamais relu par Atlas."""
    from src.api.school_items_service import min_responses
    return (item.origin == ItemOrigin.SCHOOL and item.status == ItemStatus.CLASS_USE
            and (item.share_scope or "private") in ("department", "organization")
            and (item.n_responses or 0) >= min_responses())


def item_sources(item: Item, open_flags: List[ItemFlag]) -> List[str]:
    out: List[str] = []
    if open_flags:
        out.append("flag")
    if validation_errors(item):
        out.append("validation")
    if item.origin == ItemOrigin.SCHOOL and (item.status != ItemStatus.CLASS_USE or school_item_ready(item)):
        out.append("school")     # en revue, ou prêt à y entrer (partagé + seuil) ; « Only me » jamais
    if item.origin == ItemOrigin.IMPORT and item.status == ItemStatus.AI_GENERATED:
        out.append("import")
    if item.origin in (ItemOrigin.AUTHORED, ItemOrigin.AI_PROPOSED) and item.status == ItemStatus.AI_GENERATED:
        out.append("new")
    if needs_arabic(item):
        out.append("arabic")
    return out


def is_own_question(item: Item, ctx: Optional[UserContext]) -> bool:
    """F6 · quatre yeux : la personne qui a écrit une question ne l'approuve pas elle-même."""
    author = (item.provenance or {}).get("author_id")
    return bool(author) and ctx is not None and author == str(ctx.user_id)


def reviewer_may_activate(item: Item) -> bool:
    """Retours test 4 : un exercice d'école (écrit par un enseignant, mis en revue par le relecteur,
    arabe validé par le linguiste) peut être activé par le relecteur : les quatre yeux sont déjà là.
    Les autres activations restent au super admin."""
    return (item.origin == ItemOrigin.SCHOOL and item.status == ItemStatus.LINGUIST_VALIDATED
            and bool(item.ar_validated))


def allowed_actions(ctx: UserContext, item: Item, open_flags: int) -> List[str]:
    """Actions possibles pour CE rôle sur CET item. Le relecteur ne voit pas celles du super admin."""
    acts: List[str] = []
    if item.deleted_at is not None:
        return acts
    if item.status == ItemStatus.AI_GENERATED and not is_own_question(item, ctx):
        acts.append("approve")
    if school_item_ready(item):
        acts.append("promote_school")                 # E3 : entrée en revue après le seuil Q7 (partagé)
    if item.status == ItemStatus.ACTIVE:
        acts.append("quarantine")
    acts.append("reject")
    if open_flags:
        acts.append("resolve_flag")
    if item.template_key:
        acts.append("quarantine_template")
    if not is_super(ctx) and reviewer_may_activate(item):
        acts.append("activate")
    if is_super(ctx):
        if item.status == ItemStatus.LINGUIST_VALIDATED and item.ar_validated:
            acts.append("activate")
        if item.status == ItemStatus.QUARANTINED:
            acts.append("rehabilitate")
        if item.template_key:
            acts.append("regenerate")
    return acts


def action_for_transition(item: Item, target: ItemStatus) -> Optional[str]:
    if target == ItemStatus.HUMAN_REVIEWED and item.status == ItemStatus.CLASS_USE:
        return "promote_school"
    if target == ItemStatus.ACTIVE:
        if item.status == ItemStatus.QUARANTINED:
            return "rehabilitate"
        if item.status == ItemStatus.LINGUIST_VALIDATED:
            return "activate"
        return None
    return TRANSITION_ACTION.get(target)


def _template_of(key: Optional[str]) -> Optional[str]:
    return key.split("#", 1)[0] if key else None


def _entry(item: Item, code_of: Dict[uuid.UUID, str], flags: List[ItemFlag],
           ctx: Optional[UserContext] = None) -> dict:
    return {
        "item_id": str(item.id),
        "competency_id": str(item.competency_id),
        "competency_code": code_of.get(item.competency_id),
        "status": item.status.value,
        "origin": item.origin.value,
        "version": item.version,
        "template_key": item.template_key,
        "template": _template_of(item.template_key),
        "owner_school_id": str(item.owner_school_id) if item.owner_school_id else None,
        "stem_en": (item.content_en or {}).get("stem"),
        # retours test 4 : distinguer deux questions au même énoncé (leurs choix)
        "options_en": list((item.content_en or {}).get("options") or [])[:4],
        "stem_ar": (item.content_ar or {}).get("stem") if item.content_ar else None,
        "ar_validated": item.ar_validated,
        "n_responses": item.n_responses,
        "sources": item_sources(item, flags),
        "open_flags": len(flags),
        "flag_reasons": sorted({f.reason.value for f in flags}),
        "flag_schools": len({f.school_id for f in flags if f.school_id}),
        "validation_errors": validation_errors(item),
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "actions": allowed_actions(ctx, item, len(flags)) if ctx is not None else [],
    }


def _open_flags_by_item(s: Session) -> Dict[uuid.UUID, List[ItemFlag]]:
    by: Dict[uuid.UUID, List[ItemFlag]] = {}
    for fl in s.execute(select(ItemFlag).where(ItemFlag.status == ItemFlagStatus.OPEN)
                        .order_by(ItemFlag.created_at)).scalars():
        by.setdefault(fl.item_id, []).append(fl)
    return by


def build_queue(s: Session, *, source: Optional[str] = None, ctx: Optional[UserContext] = None,
                limit: int = 500) -> dict:
    if source is not None and source not in SOURCES:
        raise ValueError(f"source inconnue (attendu : {list(SOURCES)})")
    flags_by = _open_flags_by_item(s)
    code_of = dict(s.execute(select(Competency.id, Competency.code)).all())
    items = s.execute(select(Item).where(Item.deleted_at.is_(None)).order_by(Item.created_at)).scalars().all()

    entries: List[dict] = []
    counts = {k: 0 for k in SOURCES}
    n_all = 0
    for it in items:
        e = _entry(it, code_of, flags_by.get(it.id, []), ctx)
        if not e["sources"]:
            continue
        n_all += 1
        for src in e["sources"]:
            counts[src] += 1
        if source is None or source in e["sources"]:
            entries.append(e)
    counts["all"] = n_all
    # retours test 3 : la liste est coupée à `limit` ; on garde d'abord le plus urgent
    # (signalements, puis erreurs, exercices d'école…, l'arabe en dernier) pour que la coupe
    # ne fasse pas disparaître des éléments prioritaires après une action.
    # retours test 3 : libellé de la compétence à côté du code (les codes bruts ne parlent pas)
    labels = {c: (en, ar) for c, en, ar in s.execute(select(Competency.code, Competency.label_en, Competency.label_ar)).all()}
    for e in entries:
        en, ar = labels.get(e["competency_code"], (None, None))
        e["competency_label_en"], e["competency_label_ar"] = en, ar
    prio = {k: i for i, k in enumerate(SOURCES)}
    entries.sort(key=lambda e: min(prio[x] for x in e["sources"]))
    entries = entries[:limit]

    groups: Dict[str, dict] = {}
    for e in entries:
        key = e["template"] or "—"
        g = groups.setdefault(key, {"template": e["template"], "competency_code": e["competency_code"],
                                    "items": [], "n_active": 0, "open_flags": 0, "sources": set()})
        g["items"].append(e)
        g["n_active"] += e["status"] == "active"
        g["open_flags"] += e["open_flags"]
        g["sources"].update(e["sources"])
    out_groups = []
    for g in groups.values():
        g["sources"] = sorted(g["sources"])
        g["n_items"] = len(g["items"])
        out_groups.append(g)
    # les gabarits les plus signalés d'abord, puis les plus gros
    out_groups.sort(key=lambda g: (-g["open_flags"], -g["n_items"], g["template"] or "~"))
    return {"source": source or "all", "counts": counts, "groups": out_groups, "n_items": len(entries)}


def item_detail(s: Session, item: Item, ctx: UserContext) -> dict:
    code_of = dict(s.execute(select(Competency.id, Competency.code)
                             .where(Competency.id == item.competency_id)).all())
    flags = list(s.execute(select(ItemFlag).where(ItemFlag.item_id == item.id)
                           .order_by(ItemFlag.created_at)).scalars())
    open_flags = [f for f in flags if f.status == ItemFlagStatus.OPEN]
    e = _entry(item, code_of, open_flags, ctx)
    e["content_en"] = item.content_en
    e["content_ar"] = item.content_ar
    e["difficulty_prior"] = item.difficulty_prior
    e["difficulty_elo"] = item.difficulty_elo
    e["calibration_reset_at"] = item.calibration_reset_at.isoformat() if item.calibration_reset_at else None
    e["provenance"] = {k: v for k, v in (item.provenance or {}).items()
                       if k in ("generator", "reviewer", "reviewed_at", "quarantine_reason", "reject_reason",
                                "ar_proposed_by", "ar_validated_by", "ar_math_broken", "flag_reason",
                                "superseded_from", "regenerated_by", "school_calibration")}
    e["flags"] = [{
        "id": str(f.id), "reason": f.reason.value, "comment": f.comment, "status": f.status.value,
        "school_id": str(f.school_id) if f.school_id else None,
        "created_at": f.created_at.isoformat() if f.created_at else None,
    } for f in flags]
    versions = []
    if item.template_key:
        versions = [{"item_id": str(v.id), "version": v.version, "status": v.status.value,
                     "deleted": v.deleted_at is not None, "n_responses": v.n_responses}
                    for v in s.execute(select(Item).where(Item.template_key == item.template_key)
                                       .order_by(Item.version)).scalars()]
    e["versions"] = versions
    e["lifecycle"] = [st.value for st in (ItemStatus.AI_GENERATED, ItemStatus.HUMAN_REVIEWED,
                                           ItemStatus.LINGUIST_VALIDATED, ItemStatus.ACTIVE)]
    return e
