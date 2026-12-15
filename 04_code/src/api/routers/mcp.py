"""Point d'entrée MCP du connecteur d'assistants (phase J, J2).

Transport « Streamable HTTP » de la spécification MCP (2025-11-25), **sans état** et écrit à la
main (Q34 : le SDK officiel demande Python 3.10, la CI est en 3.9) :

- `POST /mcp` : un message JSON-RPC par requête ; la réponse est un objet JSON (jamais un flux) ;
- une notification ou une réponse du client est acceptée par `202` sans corps ;
- `GET /mcp` et `DELETE /mcp` : `405`, le serveur n'ouvre pas de flux et ne tient pas de session ;
- l'en-tête `Origin`, s'il est présent, doit être celui de l'app (`403` sinon) ;
- l'en-tête `MCP-Protocol-Version`, s'il est présent, doit être une version connue (`400` sinon).

Méthodes : `initialize`, `ping`, `tools/list`, `tools/call` (préparer un brouillon, J2 ; le distribuer, J3). Rien d'autre (ni ressources, ni
prompts, ni échantillonnage : Atlas ne demande jamais à l'assistant de générer pour lui).

Chaque requête porte un jeton du connecteur, revérifié à chaque fois (`deps.get_connector`).
Aucun appel à un modèle : voir `src/api/connector_service.py`.
"""
from __future__ import annotations

import json
import os
from typing import Any, Callable, Dict, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session

from src.api import connector_assign as assign
from src.api import connector_results as results
from src.api import connector_service as svc
from src.api.deps import get_connector, get_db, get_email_sender
from src.rbac import connector as cx
from src.rbac import ratelimit

router = APIRouter()

VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26")
LATEST = VERSIONS[0]
SERVER = {"name": "atlas-learning", "title": "Atlas Learning", "version": "1.0.0"}
INSTRUCTIONS = (
    "Atlas Learning lets a teacher prepare exercises with you and give them to a class, without leaving this conversation. "
    "Flow: 1) list_classes; if the teacher has several classes, ask which one (the subject comes from the class). "
    "2) list_skills for that class, and attach each exercise to one of these skill codes. "
    "3) Write the exercises with the teacher, then submit_draft. Atlas checks them and never corrects them itself: "
    "fix every error it reports with update_draft, with the teacher. "
    "4) Before assigning, show the teacher every exercise WITH its correct answer, ask for the due date if they want one, "
    "and wait for their explicit yes. The teacher is responsible for what is assigned; make it easy for them to check. "
    "5) assign_draft gives the exercises to the class straight away, unless the teacher or their school asked to approve in "
    "Atlas first: then give the teacher the atlas_url. Tell the teacher what was assigned; cancel_assignment undoes it. "
    "Only exercises with no error are assigned. Be accurate: double-check each answer yourself before sending. "
    "6) Later, list_assignments and get_results_summary give class totals for an assignment (never a student, no figure "
    "for fewer than 5 students): use them to suggest what to re-teach, and say plainly when there is not enough data. "
    "No student name, list or answer is available through these tools; do not ask the teacher to paste any."
)

_STR = {"type": "string"}
_EXERCISE = {
    "type": "object",
    "properties": {
        "question": {"type": "string", "description": "The question, in English."},
        "answer": {"type": "string", "description": "The correct answer. For MCQ, exactly one of the options."},
        "answer_format": {"type": "string", "enum": list(svc.FORMATS)},
        "options": {"type": "array", "items": _STR, "description": "MCQ only: 2 to 6 options, exactly one correct."},
        "competency_code": {"type": "string", "description": "A skill code returned by list_skills."},
        "question_ar": {"type": "string", "description": "Optional Arabic wording of the question."},
        "options_ar": {"type": "array", "items": _STR, "description": "Optional Arabic options, same order as options."},
    },
    "required": ["question", "answer", "answer_format"],
    "additionalProperties": False,
}
_READ = {"readOnlyHint": True, "openWorldHint": False}
_WRITE = {"readOnlyHint": False, "destructiveHint": False, "openWorldHint": False}

TOOLS = [
    {"name": "list_classes", "title": "List my classes",
     "description": "The teacher's classes in Atlas: name, grade and subject. No student, no class size.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}, "annotations": _READ},
    {"name": "list_skills", "title": "List the skills of a class's subject",
     "description": "Skills (code, label, grade) that exercises for this class can be attached to, and the exercise format "
                    "Atlas accepts. By default, the class's grade and the grades next to it.",
     "inputSchema": {"type": "object", "properties": {
         "class_id": {"type": "string", "description": "A class_id from list_classes."},
         "all_grades": {"type": "boolean", "description": "Return the skills of every grade of the subject."}},
         "required": ["class_id"], "additionalProperties": False}, "annotations": _READ},
    {"name": "submit_draft", "title": "Send a draft of exercises to Atlas",
     "description": "Creates a draft in the teacher's Atlas account and returns, exercise by exercise, what must be fixed "
                    "(missing field, answer not among the options, answer Atlas computes differently, duplicate, unknown skill). "
                    "Nothing is given to students: the teacher reviews and confirms in Atlas.",
     "inputSchema": {"type": "object", "properties": {
         "class_id": {"type": "string", "description": "A class_id from list_classes."},
         "title": {"type": "string", "description": "A short title the teacher will recognise."},
         "exercises": {"type": "array", "items": _EXERCISE, "minItems": 1, "maxItems": 60}},
         "required": ["class_id", "title", "exercises"], "additionalProperties": False},
     "annotations": dict(_WRITE, idempotentHint=False)},
    {"name": "assign_draft", "title": "Assign a draft to a class",
     "description": "Gives the ready exercises of a draft to a class of the teacher. They are assigned straight away, unless "
                    "the teacher or their school asked to approve in Atlas first (status pending, with a link for the teacher). "
                    "Call it only after the teacher has seen the exercises with their answers and said yes. Calling it again "
                    "for the same draft and class returns the same assignment: it never assigns twice.",
     "inputSchema": {"type": "object", "properties": {
         "draft_id": _STR, "class_id": {"type": "string", "description": "A class_id from list_classes, in the draft's subject."},
         "due_on": {"type": "string", "description": "Optional due date, YYYY-MM-DD, today or later."},
         "title": {"type": "string", "description": "Optional title students will see. Defaults to the draft's title."},
         "note": {"type": "string", "description": "Optional short note from the teacher to the students."},
         "request_id": {"type": "string", "description": "Optional: your own id for this request, to make a retry safe."}},
         "required": ["draft_id", "class_id"], "additionalProperties": False},
     "annotations": dict(_WRITE, idempotentHint=True)},
    {"name": "get_assignment", "title": "Read an assignment's receipt",
     "description": "Status of an assignment (assigned, pending, declined, cancelled, closed), its class, due date, number of "
                    "exercises and content version. No student data.",
     "inputSchema": {"type": "object", "properties": {"assignment_id": _STR}, "required": ["assignment_id"],
                     "additionalProperties": False}, "annotations": _READ},
    {"name": "cancel_assignment", "title": "Cancel an assignment",
     "description": "Withdraws an assignment from the class, or drops a pending request. Students no longer see it.",
     "inputSchema": {"type": "object", "properties": {"assignment_id": _STR}, "required": ["assignment_id"],
                     "additionalProperties": False},
     "annotations": {"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False}},
    {"name": "list_assignments", "title": "List what was assigned",
     "description": "The assignments made through an assistant for this teacher, most recent first: title, class, status, "
                    "due date. Use it to find an assignment in a new conversation. No results, no student data.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}, "annotations": _READ},
    {"name": "get_results_summary", "title": "Read a class summary of an assignment",
     "description": "Totals for one assignment: how many students answered, the share of correct answers overall and per "
                    "exercise, the period, and whether an exercise may itself be faulty. Never a student's name, id or answer; "
                    "no figure for a group of fewer than 5. These exercises do not count in mastery.",
     "inputSchema": {"type": "object", "properties": {"assignment_id": _STR}, "required": ["assignment_id"],
                     "additionalProperties": False}, "annotations": _READ},
    {"name": "get_draft", "title": "Read a draft",
     "description": "The current state of a draft sent with submit_draft: each exercise, its errors and warnings.",
     "inputSchema": {"type": "object", "properties": {"draft_id": _STR}, "required": ["draft_id"], "additionalProperties": False},
     "annotations": _READ},
    {"name": "update_draft", "title": "Correct a draft",
     "description": "Changes fields of exercises in a draft (by key) and returns the draft checked again.",
     "inputSchema": {"type": "object", "properties": {
         "draft_id": _STR,
         "changes": {"type": "array", "minItems": 1, "items": {
             "type": "object",
             "properties": dict({k: v for k, v in _EXERCISE["properties"].items()},
                                key={"type": "integer", "description": "The exercise key from get_draft."},
                                included={"type": "boolean", "description": "false leaves the exercise out of the draft."}),
             "required": ["key"], "additionalProperties": False}}},
         "required": ["draft_id", "changes"], "additionalProperties": False},
     "annotations": dict(_WRITE, idempotentHint=True)},
]

_CALLS: Dict[str, Callable[[Session, cx.Connected, dict, Any], dict]] = {
    "list_classes": lambda s, c, a, m: svc.list_classes(s, c),
    "list_skills": lambda s, c, a, m: svc.list_skills(s, c, a.get("class_id"), bool(a.get("all_grades"))),
    "submit_draft": lambda s, c, a, m: svc.submit_draft(s, c, a.get("class_id"), a.get("title"), a.get("exercises")),
    "get_draft": lambda s, c, a, m: svc.get_draft(s, c, a.get("draft_id")),
    "update_draft": lambda s, c, a, m: svc.update_draft(s, c, a.get("draft_id"), a.get("changes")),
    "assign_draft": lambda s, c, a, m: assign.assign_draft(s, c, a.get("draft_id"), a.get("class_id"), a.get("due_on"), a.get("title"),
                                                           a.get("note"), a.get("request_id"), sender=m),
    "get_assignment": lambda s, c, a, m: assign.get_assignment(s, c, a.get("assignment_id")),
    "cancel_assignment": lambda s, c, a, m: assign.cancel_assignment(s, c, a.get("assignment_id")),
    "list_assignments": lambda s, c, a, m: results.list_assignments(s, c),
    "get_results_summary": lambda s, c, a, m: results.results_summary(s, c, a.get("assignment_id")),
}
# Droit demandé par outil : le bilan est un accord à part (`results`), tout le reste relève de `exercises`.
_TOOL_SCOPE = {"get_results_summary": results.SCOPE}


def _rpc_error(rid: Any, code: int, message: str, status: int = 200) -> JSONResponse:
    return JSONResponse({"jsonrpc": "2.0", "id": rid, "error": {"code": code, "message": message}}, status_code=status)


def _result(rid: Any, result: dict) -> JSONResponse:
    return JSONResponse({"jsonrpc": "2.0", "id": rid, "result": result})


def _origin_ok(request: Request) -> bool:
    """Un assistant appelle depuis ses serveurs, sans `Origin`. Une page web d'un autre site, non."""
    origin = request.headers.get("origin")
    if not origin:
        return True
    allowed = {o.strip().rstrip("/") for o in os.environ.get("CONNECTOR_ALLOWED_ORIGINS", "").split(",") if o.strip()}
    p = urlsplit(cx.public_base())
    allowed.add(f"{p.scheme}://{p.netloc}")
    return origin.rstrip("/") in allowed


def _guard(request: Request) -> Optional[Response]:
    if not _origin_ok(request):
        return _rpc_error(None, -32600, "Origin not allowed", 403)
    version = request.headers.get("mcp-protocol-version")
    if version and version not in VERSIONS:
        return _rpc_error(None, -32600, "Unsupported MCP-Protocol-Version. Supported: " + ", ".join(VERSIONS), 400)
    return None


@router.post("/mcp")
async def mcp_post(request: Request, c: cx.Connected = Depends(get_connector), s: Session = Depends(get_db),
                   sender=Depends(get_email_sender)):
    refused = _guard(request)
    if refused is not None:
        return refused
    ratelimit.enforce(s, [ratelimit.Rule("mcp", str(c.grant.id), 600, 3600)])
    try:
        msg = json.loads((await request.body())[: 2 * 1024 * 1024])
    except (ValueError, UnicodeDecodeError):
        return _rpc_error(None, -32700, "Parse error", 400)
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
        return _rpc_error(None, -32600, "Invalid Request: one JSON-RPC 2.0 message per POST", 400)
    method, rid = msg.get("method"), msg.get("id")
    if method is None or "id" not in msg:           # réponse du client, ou notification : rien à répondre
        return Response(status_code=202)
    params = msg.get("params") if isinstance(msg.get("params"), dict) else {}

    if method == "initialize":
        asked = params.get("protocolVersion")
        return _result(rid, {"protocolVersion": asked if asked in VERSIONS else LATEST,
                             "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER,
                             "instructions": INSTRUCTIONS})
    if method == "ping":
        return _result(rid, {})
    if method == "tools/list":
        return _result(rid, {"tools": TOOLS})
    if method == "tools/call":
        name, args = params.get("name"), params.get("arguments")
        call = _CALLS.get(name) if isinstance(name, str) else None
        if call is None:
            return _rpc_error(rid, -32602, f"Unknown tool: {name}")
        if args is not None and not isinstance(args, dict):
            return _rpc_error(rid, -32602, "arguments must be an object")
        need = _TOOL_SCOPE.get(name, svc.SCOPE)
        if not c.has(need):
            base = cx.public_base()
            return JSONResponse({"error": "insufficient_scope"}, status_code=403, headers={
                "WWW-Authenticate": f'Bearer error="insufficient_scope", scope="{need}", '
                                    f'resource_metadata="{base}/.well-known/oauth-protected-resource"'})
        try:
            data = call(s, c, args or {}, sender)
        except svc.ToolError as e:
            s.rollback()
            return _result(rid, {"content": [{"type": "text", "text": str(e)}], "isError": True})
        return _result(rid, {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False)}],
                             "structuredContent": data, "isError": False})
    return _rpc_error(rid, -32601, f"Method not found: {method}")


@router.get("/mcp")
@router.delete("/mcp")
def mcp_no_stream(c: cx.Connected = Depends(get_connector)):
    """Pas de flux ouvert par le serveur, pas de session à fermer."""
    return Response(status_code=405, headers={"Allow": "POST"})
