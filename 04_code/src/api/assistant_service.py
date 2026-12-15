"""Service de l'assistant d'exercices (phase I, I6). Logique de dialogue : `src/imports/assistant.py` ;
brouillon, rattachement, doublons et publication : chaîne de dépôt (I3, `doc_import_service`)."""
from __future__ import annotations

import hashlib
import uuid
from typing import Optional, Tuple

from sqlalchemy.orm import Session

from src.api import doc_import_service as dis
from src.audit import log_action
from src.imports import assistant as asst
from src.imports import teacher_docs as td
from src.models.assistant import AssistantThread
from src.models.base import utcnow
from src.models.doc_import import DocImport
from src.models.measurement import School
from src.models.org import Classroom
from src.rbac.authz import UserContext, is_super

VIAS = ("typed", "dictated", "handwritten")


class AssistantError(ValueError):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def can_use(ctx: UserContext, th: AssistantThread) -> bool:
    return is_super(ctx) or th.user_id == ctx.user_id


def start(s: Session, ctx: UserContext, school: School, *, subject: str,
          classroom_id: Optional[uuid.UUID] = None) -> AssistantThread:
    if classroom_id is not None:
        cls = s.get(Classroom, classroom_id)
        if cls is None or cls.school_id != school.id:
            raise AssistantError("classe d'une autre école")
    th = AssistantThread(organization_id=school.organization_id, school_id=school.id, user_id=ctx.user_id,
                         classroom_id=classroom_id, subject=subject, messages=[])
    s.add(th)
    s.flush()
    return th


def _current_import(s: Session, th: AssistantThread) -> Optional[DocImport]:
    imp = s.get(DocImport, th.doc_import_id) if th.doc_import_id else None
    return imp if imp is not None and imp.status == "ready" else None


def post(s: Session, ctx: UserContext, th: AssistantThread, *, text: str, via: str = "typed",
         attachment: Optional[Tuple[str, bytes]] = None, handwriting_png: Optional[bytes] = None) -> dict:
    school = s.get(School, th.school_id)
    caps = dis.capabilities(s, school)
    if not caps["ai"]:
        raise AssistantError("assistant désactivé par l'admin IT de l'école" if caps["ai_reason"] == "disabled_by_it"
                             else "IA non configurée sur ce serveur", 409)
    text = (text or "").strip()[:asst.MAX_TEXT]
    if not text and not handwriting_png and attachment is None:
        raise AssistantError("écrivez, dictez ou joignez quelque chose")
    if th.n_turns >= asst.MAX_TURNS:
        raise AssistantError("conversation trop longue : commencez-en une nouvelle", 409)
    if attachment is not None:
        try:
            if td.method_for(attachment[0]) != "ai":
                raise AssistantError("joignez une photo, un PDF, un Word ou un texte (CSV et JSON : passez par l'import)")
        except td.DocImportError as e:
            raise AssistantError(str(e))
        if len(attachment[1]) > td.MAX_BYTES:
            raise AssistantError("document trop lourd (20 Mo au plus)", 413)
    skills = dis.skills(s, th.subject)
    if not skills:
        raise AssistantError("matière sans compétences")
    imp = _current_import(s, th)
    drafts = list(imp.draft or []) if imp else []
    from src.imports import ai
    from src.imports.usage import Usage
    from src.models.subject import SubjectArea
    row = s.get(SubjectArea, th.subject)
    cls = s.get(Classroom, th.classroom_id) if th.classroom_id else None
    from src.api import credits_service
    hold = credits_service.charge(s, ctx.user_id, "assistant_request", attachment=attachment is not None,
                                  label=text[:120] or (attachment[0] if attachment else None))
    try:
        blocks = asst.content(request=text, history=th.messages or [], drafts=drafts,
                              subject_name=row.name_en if row else th.subject, skills=skills, attachment=attachment,
                              handwriting_png=handwriting_png,
                              class_label=f"{cls.name}, grade {cls.grade}" if cls and cls.grade is not None else "")
        usage = Usage(action="assistant_request", user_id=ctx.user_id, school_id=th.school_id,
                      organization_id=th.organization_id)
        raw = ai.get_client(s, usage).structured(system=asst.system_prompt(), content=blocks, schema=asst.schema())
        reply, new = asst.parse(raw)
    except (td.DocImportError, ai.ImportAIError) as e:
        credits_service.release(s, hold)                    # rien d'exploitable : rien n'est débité
        raise AssistantError(str(e), 422)
    except BaseException:
        credits_service.release(s, hold)
        raise
    td.map_competencies(new, skills)
    td.mark_duplicates(new, dis._existing(s, th.organization_id))
    td.run_checks(new, th.subject)
    if imp is None:
        imp = DocImport(organization_id=th.organization_id, school_id=th.school_id, uploaded_by=th.user_id,
                        subject=th.subject, filename=f"Assistant · {utcnow():%Y-%m-%d %H:%M}", mime="text/plain",
                        sha256=hashlib.sha256(str(th.id).encode()).hexdigest(), size=0, method="assistant",
                        status="ready")
        s.add(imp)
        s.flush()
        th.doc_import_id = imp.id
    if attachment is not None and td.keeps_source(attachment[0]):
        imp.source, imp.mime = attachment[1], td.mime_for(attachment[0])
    dis._crop_figures(s, imp, ctx, new)
    imp.draft = new
    now = utcnow().isoformat()
    msgs = list(th.messages or [])
    msgs.append({"role": "teacher", "text": text, "via": via if via in VIAS else "typed", "at": now,
                 "attachment": attachment[0] if attachment else None, "handwriting": bool(handwriting_png)})
    msgs.append({"role": "assistant", "text": reply, "at": now, "n_exercises": len(new)})
    th.messages, th.n_turns, th.updated_at = msgs, th.n_turns + 1, utcnow()
    log_action(s, action="assistant.turn", school_id=th.school_id, user_id=ctx.user_id, resource_type="assistant_thread",
               resource_id=th.id, details={"via": via, "attachment": bool(attachment), "handwriting": bool(handwriting_png),
                                           "n_exercises": len(new), "subject": th.subject})
    return payload(s, th)


def payload(s: Session, th: AssistantThread) -> dict:
    imp = s.get(DocImport, th.doc_import_id) if th.doc_import_id else None
    return {"id": str(th.id), "school_id": str(th.school_id), "subject": th.subject,
            "classroom_id": str(th.classroom_id) if th.classroom_id else None, "messages": th.messages or [],
            "n_turns": th.n_turns, "max_turns": asst.MAX_TURNS,
            "updated_at": th.updated_at.isoformat() if th.updated_at else None,
            "draft": dis.payload(imp, full=False) if imp else None}
