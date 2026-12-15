"""Charge une banque de matière en base (décision du 2026-12-13).

Idempotent, comme `regenerate_template` pour les maths :
- la matière est créée si elle n'existe pas ;
- les compétences sont créées ou mises à jour (libellés, niveau, difficulté a priori) ;
- les prérequis manquants sont ajoutés, leur type est mis à jour ;
- chaque question est une lignée `CODE#NN` : absente → créée (`ai_generated`) ; identique → rien ;
  différente → nouvelle version (`review.supersede`), l'ancienne sort du pool.

Les questions entrent TOUJOURS en `ai_generated` : elles passent ensuite par la file de revue
(relecture en lot, puis mise en mesure avec arabe provisoire). Aucune écriture directe du statut.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.items import subject_bank as sb
from src.items.review import insert_generated_items, supersede
from src.items.generation import GeneratedItem
from src.models.base import CompetencyStatus, EdgeType, ItemOrigin, ItemStatus, WeightSource
from src.models.competency import Competency, CompetencyPrerequisite
from src.models.item import Item
from src.models.subject import SubjectArea as Subject


@dataclass
class SeedReport:
    subject: str
    competencies_created: int = 0
    competencies_updated: int = 0
    edges_created: int = 0
    items_created: int = 0
    items_new_version: int = 0
    items_unchanged: int = 0
    keys: List[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {k: v for k, v in self.__dict__.items() if k != "keys"}


def _current_versions(s: Session, codes: List[str]) -> Dict[str, Item]:
    items = s.execute(select(Item).join(Competency, Competency.id == Item.competency_id)
                      .where(Competency.code.in_(codes), Item.template_key.is_not(None))).scalars().all()
    superseded = {it.supersedes_id for it in items if it.supersedes_id is not None}
    out: Dict[str, Item] = {}
    for it in items:
        # Une version rejetée (soft delete) reste la version courante : rejouer la banque inchangée
        # ne la ressuscite pas ; seule une correction de la banque crée une nouvelle version.
        if it.id in superseded:
            continue
        cur = out.get(it.template_key)
        if cur is None or (it.version or 1) > (cur.version or 1):
            out[it.template_key] = it
    return out


def seed_subject(s: Session, code: str, *, actor: str = "subject_bank", dry_run: bool = False) -> SeedReport:
    bank = sb.load_bank(code)
    sub = bank["subject"]
    rep = SeedReport(subject=sub["code"])
    if s.get(Subject, sub["code"]) is None:
        # une banque qui attend une relecture experte arrive masquée aux écoles (décision du 2026-12-15)
        s.add(Subject(code=sub["code"], name_en=sub["name_en"], name_ar=sub["name_ar"],
                      hidden=bool(sub.get("expert_review"))))
        s.flush()

    by_code: Dict[str, Competency] = {c.code: c for c in s.execute(select(Competency).where(
        Competency.code.in_([c["code"] for c in bank["competencies"]]))).scalars()}
    for c in bank["competencies"]:
        fields = dict(label_en=c["label_en"], label_ar=c["label_ar"], grade=int(c["grade"]), subject=sub["code"],
                      description=c.get("description"), difficulty_prior=sb.prior(c))
        comp = by_code.get(c["code"])
        if comp is None:
            comp = Competency(id=sb.stable_competency_id(c["code"]), code=c["code"],
                              status=CompetencyStatus.ACTIVE, **fields)
            s.add(comp)
            by_code[c["code"]] = comp
            rep.competencies_created += 1
        elif any(getattr(comp, k) != v for k, v in fields.items()):
            for k, v in fields.items():
                setattr(comp, k, v)
            rep.competencies_updated += 1
    s.flush()

    ids = {code_: comp.id for code_, comp in by_code.items()}
    # Compétences existantes hors banque (référentiel) : les prérequis qui les touchent ne sont
    # posés que si elles existent en base.
    ext = bank.get("external_competencies") or []
    if ext:
        for c in s.execute(select(Competency).where(Competency.code.in_(ext))).scalars():
            ids.setdefault(c.code, c.id)
    bank_codes = {c["code"] for c in bank["competencies"]}
    existing = {(e.source_id, e.target_id): e for e in s.execute(select(CompetencyPrerequisite).where(
        CompetencyPrerequisite.target_id.in_(list(ids.values())) | CompetencyPrerequisite.source_id.in_(list(ids.values())))).scalars()}
    for e in bank.get("prerequisites") or []:
        if e["source"] not in ids or e["target"] not in ids:
            continue                      # compétence externe absente de cette base
        key = (ids[e["source"]], ids[e["target"]])
        et = EdgeType(e.get("type", "HARD"))
        if key in existing:
            existing[key].edge_type = et
            continue
        s.add(CompetencyPrerequisite(source_id=key[0], target_id=key[1], edge_type=et,
                                     correlation_strength=float(e.get("strength", 0.8 if et == EdgeType.HARD else 0.5)),
                                     weight_source=WeightSource.EXPERT))
        rep.edges_created += 1
    s.flush()

    current = _current_versions(s, [c for c in ids if c in bank_codes])
    new: List[GeneratedItem] = []
    for it in sb.generate(bank):
        rep.keys.append(it.template_key)
        cur = current.get(it.template_key)
        if cur is None:
            new.append(GeneratedItem(competency_id=ids[it.competency_code], content_en=it.content_en,
                                     content_ar=it.content_ar, answer_format=it.answer_format,
                                     difficulty_prior=it.difficulty_prior, context_tags={"subject": sub["code"]},
                                     provenance=it.provenance, template_key=it.template_key))
            rep.items_created += 1
        elif cur.content_en == it.content_en and cur.content_ar == it.content_ar:
            rep.items_unchanged += 1
        else:
            rep.items_new_version += 1
            if not dry_run:
                nv = supersede(s, cur, content_en=it.content_en, content_ar=it.content_ar, by=actor,
                               difficulty_prior=it.difficulty_prior)
                nv.provenance = dict(it.provenance, superseded_from=str(cur.id), regenerated_by=actor)
    if dry_run:
        s.rollback()
        return rep
    created = insert_generated_items(s, new)
    for item in created:
        item.origin = ItemOrigin.ATLAS_TEMPLATE
    s.commit()
    return rep
