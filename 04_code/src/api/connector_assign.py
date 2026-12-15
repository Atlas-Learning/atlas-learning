"""Distribution demandée par un assistant (phase J, J3, décision du 2026-12-15).

L'enseignant reste dans la conversation avec son assistant : « distribue-le à ma 4B pour jeudi ».
**Par défaut, la distribution part tout de suite**, sans retour dans Atlas. L'enseignant est
responsable de ce qu'il distribue ; Atlas, lui :

- ne laisse partir que les exercices sans erreur (contrôles du brouillon, `connector_service`) ;
- écrit à l'enseignant ce qui vient d'être distribué, avec le lien pour l'annuler ;
- ne crée qu'une assignation pour une même demande rejouée (clé d'idempotence) ;
- garde le reçu : auteur, assistant, version du contenu, date ;
- laisse ces exercices hors mesure (séquences de l'enseignant, `sequence_answer`).

Deux réglages ramènent une approbation dans Atlas : celui de l'enseignant
(`app_user.connector_approval`) et celui de l'admin IT (`school.connector_requires_approval`).
La demande attend alors (`pending`) jusqu'au clic de l'enseignant.

Aucun appel à un modèle.
"""
from __future__ import annotations

import hashlib
import json
import os
import uuid
from datetime import date
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.api import connector_service as svc
from src.api import doc_import_service as dis
from src.api import sequence_service
from src.audit import log_action
from src.imports import teacher_docs as td
from src.models.base import ensure_utc as as_utc, utcnow
from src.models.connector import ConnectorAssignment
from src.models.doc_import import DocImport
from src.models.measurement import School
from src.models.org import AppUser, Classroom
from src.models.sequence import TeacherSequence
from src.rbac.authz import UserContext, build_user_context
from src.rbac.connector import Connected

ToolError = svc.ToolError


def _web_base() -> str:
    return os.environ.get("WEB_BASE_URL", "http://localhost:3000").rstrip("/")


def needs_approval(s: Session, user: AppUser, school_id: uuid.UUID) -> bool:
    school = s.get(School, school_id)
    return bool(user.connector_approval) or bool(school is not None and school.connector_requires_approval)


def _ready(imp: DocImport) -> List[dict]:
    return [d for d in (imp.draft or []) if d.get("include") and td.publishable(d) is None]


def _content_hash(rows: List[dict]) -> str:
    """Version du contenu : ce que l'élève verra et la réponse attendue, dans l'ordre."""
    body = [[d.get("stem_en"), d.get("stem_ar"), d.get("options"), d.get("options_ar"), d.get("answer"),
             d.get("answer_format"), d.get("competency_code")] for d in rows]
    return hashlib.sha256(json.dumps(body, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def _status(s: Session, a: ConnectorAssignment) -> str:
    """Une distribution annulée ou close dans Atlas se lit sur la séquence elle-même."""
    if a.status == "assigned" and a.sequence_id:
        seq = s.get(TeacherSequence, a.sequence_id)
        if seq is None or seq.cancelled_at is not None:
            return "cancelled"
        if seq.closed_at is not None:
            return "closed"
    return a.status


def receipt(s: Session, a: ConnectorAssignment) -> dict:
    """Le reçu rendu à l'assistant. Rien sur les élèves : ni effectif, ni réponses."""
    cls = s.get(Classroom, a.classroom_id)
    status = _status(s, a)
    out = {
        "assignment_id": str(a.id), "status": status, "title": a.title, "class_id": str(a.classroom_id),
        "class_name": cls.name if cls else None, "due_on": a.due_on.isoformat() if a.due_on else None,
        "exercises": a.n_items, "assistant": a.client_name, "version": a.content_hash[:12],
        "requested_at": as_utc(a.created_at).isoformat(),
        "assigned_at": as_utc(a.decided_at).isoformat() if a.decided_at and a.sequence_id else None,
        "atlas_url": (f"{_web_base()}/teacher/{a.classroom_id}/assessments/{a.sequence_id}" if a.sequence_id
                      else f"{_web_base()}/connect/assignments/{a.id}"),
    }
    out["next"] = {
        "assigned": "Assigned. The students of the class can start now. Tell the teacher; cancel_assignment undoes it.",
        "pending": "Waiting for the teacher's approval in Atlas: give them atlas_url. Nothing is assigned until they confirm there.",
        "declined": "The teacher declined this in Atlas. Nothing was assigned.",
        "cancelled": "Cancelled. Students no longer see it.",
        "closed": "Closed by the teacher in Atlas.",
    }[status]
    return out


def _due(value) -> Optional[date]:
    if value in (None, ""):
        return None
    try:
        d = date.fromisoformat(str(value))
    except ValueError:
        raise ToolError("due_on must be a date written YYYY-MM-DD.")
    if d < date.today():
        raise ToolError(f"due_on is in the past. Today is {date.today().isoformat()}.")
    return d


def _assign(s: Session, ctx: UserContext, a: ConnectorAssignment, imp: DocImport, cls: Classroom) -> None:
    """Publie les exercices prêts (une seule fois par brouillon) et les donne à la classe."""
    if a.item_ids is None:
        if imp.status == "ready":
            try:
                res = dis.publish(s, ctx, imp, share_scope="private")
            except dis.DocImportServiceError:
                raise ToolError("No exercise of this draft can be assigned: each one needs a question, an answer and a skill, "
                                "with no error. Read it with get_draft and fix it with update_draft.")
            a.item_ids = list(res["created"])
        else:
            # Brouillon déjà publié : on reprend ses exercices (même brouillon donné à une autre classe).
            prev = s.execute(select(ConnectorAssignment).where(ConnectorAssignment.import_id == imp.id,
                                                               ConnectorAssignment.item_ids.is_not(None))).scalars().first()
            if prev is None or imp.status != "published":
                raise ToolError("This draft was published or discarded in Atlas and cannot be assigned from here. Submit a new draft.")
            a.item_ids = list(prev.item_ids)
    try:
        seq = sequence_service.create(s, ctx, cls, title=a.title, item_ids=[uuid.UUID(x) for x in a.item_ids],
                                      due_on=a.due_on, note=a.note)
    except sequence_service.SequenceError:
        raise ToolError(f"These exercises cannot be assigned to this class (at most {sequence_service.MAX_ITEMS} per assignment).")
    a.sequence_id, a.status, a.decided_at, a.n_items = seq.id, "assigned", utcnow(), len(a.item_ids)
    log_action(s, action="connector.assign", school_id=a.school_id, user_id=a.user_id, resource_type="teacher_sequence",
               resource_id=seq.id, details={"client": a.client_name, "mode": a.mode, "n_items": a.n_items,
                                            "version": a.content_hash[:12], "classroom_id": str(a.classroom_id)})


def _notify(sender, user: AppUser, a: ConnectorAssignment, cls: Classroom, link: str) -> None:
    """Dit à l'enseignant ce que son assistant vient de distribuer. Un e-mail perdu n'annule rien."""
    if sender is None or not user.email:
        return
    try:
        from src.notify.templates import assistant_assigned_email
        subject, html, text = assistant_assigned_email(a.title, cls.name, a.n_items, a.due_on.isoformat() if a.due_on else None,
                                                       a.client_name, link)
        sender.send(to=user.email, subject=subject, html=html, text=text)
    except Exception:                                    # noqa: BLE001
        import logging
        logging.getLogger(__name__).exception("e-mail de distribution non envoyé")


def assign_draft(s: Session, c: Connected, draft_id, class_id, due_on=None, title=None, note=None, request_id=None,
                 sender=None) -> dict:
    imp = svc._draft(s, c, draft_id)
    cls = svc._class(s, c, class_id)
    if cls.school_id != imp.school_id or (cls.subject or "MATH") != imp.subject:
        raise ToolError("This draft was written for another subject or school than this class. Submit a draft for this class.")
    key = (str(request_id).strip()[:80] if request_id else "") or f"{imp.id}:{cls.id}"
    existing = s.execute(select(ConnectorAssignment).where(ConnectorAssignment.user_id == c.user.id,
                                                           ConnectorAssignment.key == key)).scalar_one_or_none()
    if existing is not None:                             # même demande rejouée : même assignation
        return receipt(s, existing)
    due = _due(due_on)
    ready = _ready(imp) if imp.status == "ready" else []
    if imp.status == "ready" and not ready:
        raise ToolError("No exercise of this draft is ready: each one needs a question, an answer and a skill, with no error. "
                        "Read it with get_draft and fix it with update_draft.")
    if len(ready) > sequence_service.MAX_ITEMS:
        raise ToolError(f"At most {sequence_service.MAX_ITEMS} exercises per assignment. Leave some out with update_draft, or split the draft.")
    name = " ".join(str(title or imp.filename or "").split())[:120] or "Exercises"
    mode = "approval" if needs_approval(s, c.user, cls.school_id) else "direct"
    a = ConnectorAssignment(user_id=c.user.id, grant_id=c.grant.id, client_name=c.client.name, school_id=cls.school_id,
                            classroom_id=cls.id, import_id=imp.id, key=key, title=name, due_on=due,
                            note=(" ".join(str(note or "").split())[:280] or None), status="pending", mode=mode,
                            content_hash=_content_hash(ready), n_items=len(ready))
    s.add(a)
    try:
        s.flush()
    except IntegrityError:                               # deux fois la même demande en même temps
        s.rollback()
        again = s.execute(select(ConnectorAssignment).where(ConnectorAssignment.user_id == c.user.id,
                                                            ConnectorAssignment.key == key)).scalar_one()
        return receipt(s, again)
    if mode == "direct":
        try:
            _assign(s, c.ctx, a, imp, cls)
        except ToolError:
            s.rollback()
            raise
        s.commit()
        _notify(sender, c.user, a, cls, f"{_web_base()}/teacher/{cls.id}/assessments/{a.sequence_id}")
    else:
        log_action(s, action="connector.assign_request", school_id=a.school_id, user_id=a.user_id,
                   resource_type="connector_assignment", resource_id=a.id, details={"client": a.client_name, "n_items": a.n_items})
        s.commit()
    return receipt(s, a)


def _mine(s: Session, user_id: uuid.UUID, assignment_id, school_ids=None) -> Optional[ConnectorAssignment]:
    try:
        a = s.get(ConnectorAssignment, uuid.UUID(str(assignment_id)))
    except (ValueError, TypeError):
        return None
    if a is None or a.user_id != user_id or (school_ids is not None and a.school_id not in school_ids):
        return None
    return a


def get_assignment(s: Session, c: Connected, assignment_id) -> dict:
    a = _mine(s, c.user.id, assignment_id, c.school_ids)
    if a is None:
        raise ToolError("Unknown assignment_id. Use the assignment_id returned by assign_draft.")
    return receipt(s, a)


def cancel_assignment(s: Session, c: Connected, assignment_id) -> dict:
    a = _mine(s, c.user.id, assignment_id, c.school_ids)
    if a is None:
        raise ToolError("Unknown assignment_id. Use the assignment_id returned by assign_draft.")
    cancel(s, a, c.user.id, via=c.client.name)
    return receipt(s, a)


def cancel(s: Session, a: ConnectorAssignment, actor: uuid.UUID, via: Optional[str] = None) -> None:
    status = _status(s, a)
    if status == "pending":
        a.status, a.decided_at = "cancelled", utcnow()
    elif status == "assigned":
        seq = s.get(TeacherSequence, a.sequence_id)
        sequence_service.cancel(s, seq, actor)
        a.status = "cancelled"
    log_action(s, action="connector.assign_cancel", school_id=a.school_id, user_id=actor, resource_type="connector_assignment",
               resource_id=a.id, details={"via": via or "atlas", "was": status})
    s.commit()


# ---------- côté enseignant, dans Atlas ----------

def mine(s: Session, user_id: uuid.UUID, limit: int = 20) -> List[dict]:
    rows = s.execute(select(ConnectorAssignment).where(ConnectorAssignment.user_id == user_id)
                     .order_by(ConnectorAssignment.created_at.desc()).limit(limit)).scalars()
    return [_row(s, a) for a in rows]


def _row(s: Session, a: ConnectorAssignment) -> dict:
    cls = s.get(Classroom, a.classroom_id)
    return {"id": str(a.id), "status": _status(s, a), "title": a.title, "classroom_id": str(a.classroom_id),
            "class_name": cls.name if cls else "", "due_on": a.due_on.isoformat() if a.due_on else None, "exercises": a.n_items,
            "assistant": a.client_name, "created_at": as_utc(a.created_at).isoformat(),
            "sequence_id": str(a.sequence_id) if a.sequence_id else None}


def detail(s: Session, user_id: uuid.UUID, assignment_id) -> Optional[dict]:
    """Ce que l'enseignant approuve : les exercices tels qu'ils partiront, réponses comprises."""
    a = _mine(s, user_id, assignment_id)
    if a is None:
        return None
    imp = s.get(DocImport, a.import_id)
    rows = _ready(imp) if imp is not None and imp.status == "ready" else []
    return dict(_row(s, a), note=a.note, changed=bool(rows) and _content_hash(rows) != a.content_hash,
                exercises_detail=[{"question": d.get("stem_en"), "question_ar": d.get("stem_ar") or "", "answer": d.get("answer"),
                                   "answer_format": d.get("answer_format"), "options": d.get("options") or [],
                                   "competency_code": d.get("competency_code")} for d in rows])


def decide(s: Session, user: AppUser, assignment_id, approve: bool, sender=None) -> Optional[dict]:
    """L'enseignant approuve ou refuse, dans Atlas, une distribution en attente."""
    a = _mine(s, user.id, assignment_id)
    if a is None:
        return None
    if a.status != "pending":
        return _row(s, a)
    if not approve:
        a.status, a.decided_at = "declined", utcnow()
        log_action(s, action="connector.assign_decline", school_id=a.school_id, user_id=user.id,
                   resource_type="connector_assignment", resource_id=a.id, details={"client": a.client_name})
        s.commit()
        return _row(s, a)
    imp, cls = s.get(DocImport, a.import_id), s.get(Classroom, a.classroom_id)
    if imp is None or cls is None:
        return None
    if imp.status == "ready":
        a.content_hash = _content_hash(_ready(imp))      # l'enseignant approuve ce qu'il voit maintenant
    _assign(s, build_user_context(s, user.id), a, imp, cls)
    s.commit()
    return _row(s, a)
