"""Service de la chaîne de dépôt (phase I, I3). Logique pure : `src/imports/teacher_docs.py`."""
from __future__ import annotations

import hashlib
import uuid
from typing import Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api import school_items_service as items_svc
from src.audit import log_action
from src.imports import teacher_docs as td
from src.models.asset import Asset
from src.models.base import CompetencyStatus, ItemOrigin, utcnow
from src.models.competency import Competency
from src.models.doc_import import DocImport
from src.models.item import Item
from src.models.measurement import School
from src.rbac.authz import UserContext, is_super

PUBLISH_SCOPES = ("private", "department", "organization")


class DocImportServiceError(ValueError):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# --- capacités ---------------------------------------------------------------------------

def capabilities(s: Session, school: School) -> dict:
    from src.imports import ai
    reason = None
    if not school.ai_import_enabled:
        reason = "disabled_by_it"
    elif not ai.available(s):
        reason = "no_key"
    return {
        "structured": True, "ai": reason is None, "ai_reason": reason, "max_mb": td.MAX_BYTES // (1024 * 1024),
        "formats": {"structured": list(td.STRUCTURED_EXT), "ai": list(td.AI_EXT)},
    }


def skills(s: Session, subject: str) -> List[Tuple[str, str, int]]:
    rows = s.execute(select(Competency).where(Competency.subject == subject,
                                              Competency.status == CompetencyStatus.ACTIVE)
                     .order_by(Competency.grade, Competency.code)).scalars()
    return [(c.code, c.label_en, c.grade) for c in rows]


def _org_school_ids(s: Session, org_id: uuid.UUID) -> List[uuid.UUID]:
    return list(s.execute(select(School.id).where(School.organization_id == org_id)).scalars())


def _existing(s: Session, org_id: uuid.UUID) -> List[Tuple[str, str, str]]:
    schools = _org_school_ids(s, org_id)
    if not schools:
        return []
    rows = s.execute(select(Item).where(Item.origin == ItemOrigin.SCHOOL, Item.owner_school_id.in_(schools),
                                        Item.deleted_at.is_(None))).scalars()
    return [(str(it.id), (it.content_en or {}).get("stem", ""), (it.content_en or {}).get("answer", "")) for it in rows]


# --- accès -------------------------------------------------------------------------------

def can_use(ctx: UserContext, imp: DocImport) -> bool:
    return is_super(ctx) or imp.uploaded_by == ctx.user_id


# --- figures -----------------------------------------------------------------------------

def _store_png(s: Session, imp: DocImport, ctx: UserContext, data: bytes) -> str:
    digest = hashlib.sha256(data).hexdigest()
    same = s.execute(select(Asset).where(Asset.sha256 == digest, Asset.organization_id == imp.organization_id)
                     ).scalars().first()
    if same is None:
        same = Asset(organization_id=imp.organization_id, school_id=imp.school_id, uploaded_by=ctx.user_id,
                     mime="image/png", sha256=digest, size=len(data), filename=f"figure-{imp.filename}"[:200], data=data)
        s.add(same)
        s.flush()
    return str(same.id)


def _source_name(imp: DocImport) -> str:
    """Nom servant à reconnaître le type du document source (le nom d'un brouillon d'assistant
    ne porte pas d'extension : on se fie au type MIME gardé avec la source)."""
    if imp.mime == "application/pdf":
        return "source.pdf"
    for ext, mime in td.IMAGE_MIMES.items():
        if imp.mime == mime:
            return f"source.{ext}"
    return imp.filename


def _crop_figures(s: Session, imp: DocImport, ctx: UserContext, drafts: List[dict], only: Optional[set] = None) -> None:
    if imp.source is None or not td.keeps_source(_source_name(imp)):
        return
    for d in drafts:
        if only is not None and d["key"] not in only:
            continue
        if d.get("generated_figure") and not d.get("figure_box"):
            continue          # I6 : figure dessinée par le code, rien à découper
        if not d.get("figure_box"):
            d["figure"] = None
            continue
        try:
            png = td.crop_figure(_source_name(imp), imp.source, d["figure_box"], d.get("page"))
        except td.DocImportError:
            d["figure"] = None
            continue
        d["figure"] = {"asset_id": _store_png(s, imp, ctx, png),
                       "alt": d.get("figure_alt_en") or "Figure from the uploaded page"}


# --- création ----------------------------------------------------------------------------

def create(s: Session, ctx: UserContext, school: School, *, subject: str, filename: str, data: bytes) -> DocImport:
    if not data:
        raise DocImportServiceError("document vide")
    if len(data) > td.MAX_BYTES:
        raise DocImportServiceError("document trop lourd (20 Mo au plus)", 413)
    try:
        method = td.method_for(filename)
    except td.DocImportError as e:
        raise DocImportServiceError(str(e))
    sk = skills(s, subject)
    if not sk:
        raise DocImportServiceError("matière sans compétences : rien à quoi rattacher les exercices")
    if method == "ai":
        caps = capabilities(s, school)
        if not caps["ai"]:
            raise DocImportServiceError(
                "lecture par l'IA désactivée par l'admin IT de l'école" if caps["ai_reason"] == "disabled_by_it"
                else "IA non configurée sur ce serveur", 409)
    imp = DocImport(organization_id=school.organization_id, school_id=school.id, uploaded_by=ctx.user_id,
                    subject=subject, filename=filename[:200], mime=td.mime_for(filename),
                    sha256=hashlib.sha256(data).hexdigest(), size=len(data), method=method, status="ready",
                    source=data if td.keeps_source(filename) else None)
    try:
        if method == "structured":
            drafts = td.read_structured(filename, data)
        else:
            from src.imports import ai
            from src.imports.usage import Usage
            from src.models.subject import SubjectArea as SubjectRow
            row = s.get(SubjectRow, subject)
            name = row.name_en if row else subject
            from src.api import credits_service
            hold = credits_service.charge(s, ctx.user_id, "doc_read", label=filename)     # K6 : 3 crédits, pris avant l'appel
            try:
                usage = Usage(action="doc_read", user_id=ctx.user_id, school_id=school.id,
                              organization_id=school.organization_id)
                text = ai.get_client(s, usage).structured(system=td.AI_SYSTEM, content=td.ai_content(filename, data, name, sk),
                                                   schema=td.ai_schema())
                drafts = td.parse_ai(text)
            except ai.ImportAIError as e:
                credits_service.release(s, hold)             # rien d'exploitable : rien n'est débité
                raise td.DocImportError(str(e))
            except BaseException:
                credits_service.release(s, hold)
                raise
    except td.DocImportError as e:
        raise DocImportServiceError(str(e), 422)
    td.map_competencies(drafts, sk)
    td.mark_duplicates(drafts, _existing(s, school.organization_id))
    td.run_checks(drafts, subject)
    s.add(imp)
    s.flush()
    _crop_figures(s, imp, ctx, drafts)
    imp.draft = drafts
    summ = td.summary(drafts)
    log_action(s, action="doc_import.create", school_id=school.id, user_id=ctx.user_id, resource_type="doc_import",
               resource_id=imp.id, details={"method": method, "subject": subject, "format": td.extension(filename),
                                            **summ})
    return imp


def create_from_rows(s: Session, ctx: UserContext, school: School, *, subject: str, filename: str, method: str,
                     rows: List[dict], competency_code: str, details: Optional[dict] = None) -> DocImport:
    """Brouillon produit par Atlas lui-même (I7 : variantes) : même relecture et publication qu'un
    dépôt, rattachement imposé à la compétence de l'exercice d'origine."""
    drafts = []
    for i, r in enumerate(rows):
        d = td.normalize(dict(r, competency_code=competency_code), i)
        d["origin_variant"] = True
        for k in ("share_hint", "variants_requested"):
            if r.get(k):
                d[k] = r[k]
        drafts.append(d)
    td.map_competencies(drafts, skills(s, subject))
    for d in drafts:
        if d["competency_code"]:
            d["mapping"] = method            # « variants » : même compétence que l'exercice d'origine
    td.mark_duplicates(drafts, _existing(s, school.organization_id))
    td.run_checks(drafts, subject)
    imp = DocImport(organization_id=school.organization_id, school_id=school.id, uploaded_by=ctx.user_id,
                    subject=subject, filename=filename[:200], mime="text/plain",
                    sha256=hashlib.sha256(filename.encode("utf-8")).hexdigest(), size=0, method=method,
                    status="ready", draft=drafts)
    s.add(imp)
    s.flush()
    log_action(s, action=f"doc_import.{method}", school_id=school.id, user_id=ctx.user_id, resource_type="doc_import",
               resource_id=imp.id, details=dict(details or {}, **td.summary(drafts)))
    return imp


# --- corrections du brouillon ------------------------------------------------------------

EDITABLE = ("include", "stem_en", "stem_ar", "options", "options_ar", "answer", "answer_format", "competency_code",
            "figure_box", "figure_alt_en", "figure_alt_ar", "page")


def update(s: Session, ctx: UserContext, imp: DocImport, changes: List[dict]) -> DocImport:
    if imp.status != "ready":
        raise DocImportServiceError("brouillon déjà publié ou abandonné", 409)
    drafts = [dict(d) for d in (imp.draft or [])]
    by_key = {d["key"]: d for d in drafts}
    codes = {c for c, _l, _g in skills(s, imp.subject)}
    recrop = set()
    for ch in changes:
        d = by_key.get(ch.get("key"))
        if d is None:
            raise DocImportServiceError(f"exercice inconnu : {ch.get('key')!r}")
        for k in EDITABLE:
            if k not in ch:
                continue
            v = ch[k]
            if k == "competency_code":
                v = (v or "").strip()
                if v and v not in codes:
                    raise DocImportServiceError(f"compétence inconnue : {v} (aucune compétence n'est créée par l'école)")
                d["mapping"] = "teacher" if v else "unmapped"
            elif k == "answer_format":
                v = (v or "").upper()
                if v not in ("MCQ", "NUMERIC", "SHORT"):
                    raise DocImportServiceError("answer_format : MCQ | NUMERIC | SHORT")
            elif k in ("options", "options_ar"):
                v = [str(x).strip() for x in (v or []) if str(x).strip()]
            elif k == "figure_box":
                if v is not None:
                    if not (isinstance(v, list) and len(v) == 4):
                        raise DocImportServiceError("figure_box : [gauche, haut, largeur, hauteur]")
                    v = [max(0.0, min(1.0, float(x))) for x in v]
                recrop.add(d["key"])
            elif k == "include":
                v = bool(v)
            elif k == "page":
                v = max(1, int(v)) if v is not None else None
                recrop.add(d["key"])
            else:
                v = (v or "").strip()
            d[k] = v
        if d["answer_format"] != "MCQ":
            d["options"], d["options_ar"] = [], []
    td.run_checks(drafts, imp.subject)
    if recrop:
        _crop_figures(s, imp, ctx, drafts, only=recrop)
    imp.draft = drafts
    return imp


# --- publication -------------------------------------------------------------------------

def publish(s: Session, ctx: UserContext, imp: DocImport, *, share_scope: str = "organization") -> Dict[str, object]:
    if imp.status != "ready":
        raise DocImportServiceError("brouillon déjà publié ou abandonné", 409)
    if share_scope not in PUBLISH_SCOPES:
        raise DocImportServiceError(f"share_scope : {' | '.join(PUBLISH_SCOPES)}")
    comp_by_code = {c.code: c for c in s.execute(select(Competency).where(Competency.subject == imp.subject)).scalars()}
    created, skipped = [], []
    for d in imp.draft or []:
        if not d.get("include"):
            continue
        why = td.publishable(d)
        if why:
            skipped.append({"key": d["key"], "reason": why})
            continue
        fig = d.get("figure")
        try:
            it = items_svc.create_item(
                s, ctx, school_id=imp.school_id, competency_id=comp_by_code[d["competency_code"]].id,
                answer_format=d["answer_format"], stem_en=d["stem_en"], answer=d["answer"],
                options=d["options"] or None, stem_ar=d.get("stem_ar") or None, options_ar=d.get("options_ar") or None,
                share_scope=share_scope, figure=fig, figure_alt_ar=d.get("figure_alt_ar") or None)
        except items_svc.SchoolItemError as e:
            skipped.append({"key": d["key"], "reason": "checks", "detail": str(e)})
            continue
        it.provenance = dict(it.provenance or {}, created_via="import", import_id=str(imp.id),
                             page=d.get("page"), source_language=d.get("source_language"))
        created.append(str(it.id))
    if not created:
        raise DocImportServiceError("aucun exercice publiable : cochez au moins un exercice rattaché, sans erreur", 422)
    imp.status, imp.n_published, imp.published_at, imp.source = "published", len(created), utcnow(), None
    unmapped = sum(1 for d in imp.draft or [] if not d.get("competency_code"))
    log_action(s, action="doc_import.publish", school_id=imp.school_id, user_id=ctx.user_id, resource_type="doc_import",
               resource_id=imp.id, details={"published": len(created), "skipped": len(skipped), "unmapped": unmapped,
                                            "share_scope": share_scope, "subject": imp.subject})
    return {"created": created, "skipped": skipped}


def discard(s: Session, ctx: UserContext, imp: DocImport) -> None:
    if imp.status == "published":
        raise DocImportServiceError("déjà publié : supprimez les exercices un par un", 409)
    imp.status, imp.source = "discarded", None
    log_action(s, action="doc_import.discard", school_id=imp.school_id, user_id=ctx.user_id,
               resource_type="doc_import", resource_id=imp.id, details={})


# --- sortie ------------------------------------------------------------------------------

def _pages(imp: DocImport) -> Optional[int]:
    if imp.source is None or imp.mime != "application/pdf":
        return None
    try:
        return td.pdf_page_count(imp.source)
    except td.DocImportError:
        return None


def payload(imp: DocImport, *, full: bool = True) -> dict:
    drafts = imp.draft or []
    out = {
        "id": str(imp.id), "school_id": str(imp.school_id), "subject": imp.subject, "filename": imp.filename,
        "method": imp.method, "status": imp.status, "error": imp.error, "n_published": imp.n_published,
        "created_at": imp.created_at.isoformat() if imp.created_at else None,
        "published_at": imp.published_at.isoformat() if imp.published_at else None,
        "summary": td.summary(drafts), "can_recrop": imp.source is not None,
        "source_pages": _pages(imp),
        "default_share": next((d.get("share_hint") for d in drafts if d.get("share_hint")), None),
        "requested": next((d.get("variants_requested") for d in drafts if d.get("variants_requested")), None),
    }
    if full:
        out["exercises"] = [dict(d, publishable_reason=td.publishable(d)) for d in drafts]
    return out
