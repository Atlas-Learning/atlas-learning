"""Phase J, J3 : distribution demandée par un assistant (décision du 2026-12-15).

Par défaut, la distribution part tout de suite, sans retour dans Atlas. Ce qui doit tenir : seuls les
exercices sans erreur partent ; rejouée, la demande ne crée qu'une assignation ; un reçu dit qui,
quoi, quand, quelle version ; l'enseignant est prévenu et peut annuler ; si lui ou son école le
demande, rien ne part sans son clic dans Atlas ; aucune donnée d'élève ne sort ; aucun appel à l'IA."""
import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from src.api import app as appmod
from src.api.deps import get_email_sender
from src.models.ai_usage import AICall
from src.models.audit import AuditLog
from src.models.connector import ConnectorAssignment
from src.models.doc_import import DocImport
from src.models.item import Item
from src.models.base import ItemStatus
from src.models.measurement import School, Student
from src.models.sequence import TeacherSequence
from src.notify.email import FakeEmailSender
from tests.phase_d_fixtures import auth
from tests.test_connector import (allow, code_for, connect, opt_in, register, token, world)  # noqa: F401
from tests.test_mcp import EXERCISES, call, no_ai, rpc  # noqa: F401

SOON = (date.today() + timedelta(days=3)).isoformat()
GOOD = [EXERCISES[0], {"question": "What is 3 + 4?", "answer": "7", "answer_format": "NUMERIC", "competency_code": "M.G4.ADD"},
        {"question": "Which number is a factor of 12?", "answer": "3", "answer_format": "MCQ", "options": ["3", "7"],
         "competency_code": "M.G4.FAC"}]


@pytest.fixture()
def mail():
    sender = FakeEmailSender()
    appmod.app.dependency_overrides[get_email_sender] = lambda: sender
    yield sender
    appmod.app.dependency_overrides.pop(get_email_sender, None)


def unique(k):
    """Trois exercices jamais vus : un brouillon identique à des exercices déjà publiés serait écarté comme doublon."""
    return [{"question": f"What is {100 * k + i} + {i + 1}?", "answer": str(100 * k + 2 * i + 1), "answer_format": "NUMERIC",
             "competency_code": "M.G4.ADD"} for i in range(1, 4)]


def draft(client, tok, ids, exercises=GOOD, cls="c4a", title="Fractions, week 3"):
    d, err = call(client, tok, "submit_draft", {"class_id": str(ids[cls]), "title": title, "exercises": exercises})
    assert err is None, err
    return d["draft_id"]


RECEIPT = {"assignment_id", "status", "title", "class_id", "class_name", "due_on", "exercises", "assistant", "version",
           "requested_at", "assigned_at", "atlas_url", "next"}


def test_distribution_directe_sans_retour_dans_atlas(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    did = draft(client, tok, ids)
    r, err = call(client, tok, "assign_draft", {"draft_id": did, "class_id": str(ids["c4a"]), "due_on": SOON, "note": "For Thursday"})
    assert err is None and set(r) == RECEIPT
    assert (r["status"], r["exercises"], r["class_name"], r["due_on"], r["assistant"], r["title"]) == ("assigned", 3, "4A", SOON, "Test Assistant", "Fractions, week 3")
    assert r["assigned_at"] and len(r["version"]) == 12
    a = s.execute(select(ConnectorAssignment)).scalar_one()
    seq = s.get(TeacherSequence, a.sequence_id)
    assert r["atlas_url"] == f"https://app.atlas.test/teacher/{ids['c4a']}/assessments/{seq.id}"
    assert (seq.classroom_id, seq.created_by, seq.title, len(seq.item_ids), seq.note, seq.student_ids) == (ids["c4a"], ids["t4a"], "Fractions, week 3", 3, "For Thursday", None)
    assert a.mode == "direct" and s.get(DocImport, uuid.UUID(did)).status == "published"
    # exercices d'école, à l'enseignant seul, hors mesure
    items = [s.get(Item, uuid.UUID(i)) for i in seq.item_ids]
    assert all(it.status == ItemStatus.CLASS_USE and it.share_scope == "private" for it in items)
    # l'enseignant le voit dans Atlas, les élèves de la classe aussi
    assert client.get(f"/sequences/{seq.id}", headers=auth(ids["t4a"])).status_code == 200
    # il est prévenu, avec le lien pour annuler
    assert len(mail.sent) == 1 and mail.sent[0]["to"] == "t4a@a1.io" and r["atlas_url"] in mail.sent[0]["html"]
    assert "Test Assistant" in mail.sent[0]["text"] and "4A" in mail.sent[0]["subject"]
    log = [x for x in s.execute(select(AuditLog)).scalars() if x.action == "connector.assign"]
    assert len(log) == 1 and log[0].details["client"] == "Test Assistant" and log[0].details["version"] == r["version"] and log[0].user_id == ids["t4a"]
    assert client.get("/me/connector", headers=auth(ids["t4a"])).json()["assignments"][0]["status"] == "assigned"
    assert no_ai == [] and s.execute(select(AICall)).first() is None


def test_rejouee_une_seule_assignation(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    did = draft(client, tok, ids)
    args = {"draft_id": did, "class_id": str(ids["c4a"]), "due_on": SOON}
    first, _ = call(client, tok, "assign_draft", args)
    again, _ = call(client, tok, "assign_draft", args)
    other_date, _ = call(client, tok, "assign_draft", dict(args, due_on=None, title="Changed"))
    assert again == first and other_date == first
    assert len(s.execute(select(TeacherSequence)).scalars().all()) == 1 and len(mail.sent) == 1
    got, _ = call(client, tok, "get_assignment", {"assignment_id": first["assignment_id"]})
    assert got == first
    # avec une clé donnée par l'assistant : même clé, même assignation ; autre clé, une seconde
    d2 = draft(client, tok, ids, unique(1), title="Second")
    a1, _ = call(client, tok, "assign_draft", {"draft_id": d2, "class_id": str(ids["c4a"]), "request_id": "req-1"})
    a2, _ = call(client, tok, "assign_draft", {"draft_id": d2, "class_id": str(ids["c4a"]), "request_id": "req-1"})
    a3, _ = call(client, tok, "assign_draft", {"draft_id": d2, "class_id": str(ids["c4a"]), "request_id": "req-2"})
    assert a1 == a2 and a3["assignment_id"] != a1["assignment_id"] and a3["status"] == "assigned"
    assert len(s.execute(select(TeacherSequence)).scalars().all()) == 3
    # le même brouillon ne crée pas deux fois ses exercices
    assert len(s.execute(select(Item).where(Item.status == ItemStatus.CLASS_USE)).scalars().all()) == 6


def test_seuls_les_exercices_sans_erreur_partent(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    did = draft(client, tok, ids, EXERCISES)                 # 1 prêt, 4 en erreur, 1 doublon
    r, err = call(client, tok, "assign_draft", {"draft_id": did, "class_id": str(ids["c4a"])})
    assert err is None and r["status"] == "assigned" and r["exercises"] == 1
    assert len(s.get(TeacherSequence, s.execute(select(ConnectorAssignment)).scalar_one().sequence_id).item_ids) == 1
    # aucun exercice prêt : rien ne part, et l'assistant sait quoi faire
    bad = draft(client, tok, ids, EXERCISES[1:5], title="Bad")
    r, err = call(client, tok, "assign_draft", {"draft_id": bad, "class_id": str(ids["c4a"])})
    assert r is None and "update_draft" in err
    assert len(s.execute(select(TeacherSequence)).scalars().all()) == 1 and s.get(DocImport, uuid.UUID(bad)).status == "ready"
    assert len(s.execute(select(ConnectorAssignment)).scalars().all()) == 1


def test_refus_d_entree(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    did = draft(client, tok, ids)
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    for args, word in (({"draft_id": did, "class_id": str(ids["c4a"]), "due_on": yesterday}, "past"),
                       ({"draft_id": did, "class_id": str(ids["c4a"]), "due_on": "next Thursday"}, "YYYY-MM-DD"),
                       ({"draft_id": did, "class_id": str(ids["c4b"])}, "Unknown class_id"),
                       ({"draft_id": did, "class_id": str(ids["c4z"])}, "Unknown class_id"),
                       ({"draft_id": str(uuid.uuid4()), "class_id": str(ids["c4a"])}, "Unknown draft_id"),
                       ({"draft_id": did}, "class_id")):
        r, err = call(client, tok, "assign_draft", args)
        assert r is None and word in err, (args, err)
    for name in ("get_assignment", "cancel_assignment"):
        for bad in (str(uuid.uuid4()), "nope", None):
            r, err = call(client, tok, name, {"assignment_id": bad})
            assert r is None and "Unknown assignment_id" in err
    assert s.execute(select(ConnectorAssignment)).first() is None and mail.sent == []


def test_annuler_depuis_l_assistant_ou_depuis_atlas(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    r, _ = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids), "class_id": str(ids["c4a"])})
    c, err = call(client, tok, "cancel_assignment", {"assignment_id": r["assignment_id"]})
    assert err is None and c["status"] == "cancelled"
    seq = s.execute(select(TeacherSequence)).scalar_one()
    assert seq.cancelled_at is not None
    assert call(client, tok, "cancel_assignment", {"assignment_id": r["assignment_id"]})[0]["status"] == "cancelled"
    # annulée dans Atlas par l'enseignant : le reçu le dit
    r2, _ = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids, unique(2), title="Two"), "class_id": str(ids["c4a"])})
    assert client.delete(f"/me/connector/assignments/{r2['assignment_id']}", headers=auth(ids["t4a"])).json()["status"] == "cancelled"
    assert call(client, tok, "get_assignment", {"assignment_id": r2["assignment_id"]})[0]["status"] == "cancelled"
    assert {x.details["via"] for x in s.execute(select(AuditLog)).scalars() if x.action == "connector.assign_cancel"} >= {"Test Assistant", "atlas"}


def test_approbation_demandee_par_l_enseignant(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    st = client.put("/me/connector/approval", json={"enabled": True}, headers=auth(ids["t4a"])).json()
    assert st["approval"] and not st["approval_forced"]
    did = draft(client, tok, ids)
    r, err = call(client, tok, "assign_draft", {"draft_id": did, "class_id": str(ids["c4a"]), "due_on": SOON})
    assert err is None and r["status"] == "pending" and r["assigned_at"] is None
    assert r["atlas_url"] == f"https://app.atlas.test/connect/assignments/{r['assignment_id']}" and "approval" in r["next"]
    assert s.execute(select(TeacherSequence)).first() is None and s.get(DocImport, uuid.UUID(did)).status == "ready" and mail.sent == []
    # l'écran d'approbation montre les exercices avec leurs réponses
    view = client.get(f"/me/connector/assignments/{r['assignment_id']}", headers=auth(ids["t4a"])).json()
    assert view["status"] == "pending" and [e["answer"] for e in view["exercises_detail"]] == ["2/4", "7", "3"] and not view["changed"]
    # un collègue ne la voit pas et ne l'approuve pas
    assert client.get(f"/me/connector/assignments/{r['assignment_id']}", headers=auth(ids["t4b"])).status_code == 404
    assert client.post(f"/me/connector/assignments/{r['assignment_id']}", json={"approve": True}, headers=auth(ids["t4b"])).status_code == 404
    # l'assistant ne peut pas approuver à la place de l'enseignant
    assert client.post(f"/me/connector/assignments/{r['assignment_id']}", json={"approve": True}, headers={"Authorization": f"Bearer {tok}"}).status_code == 403
    assert s.execute(select(TeacherSequence)).first() is None
    ok = client.post(f"/me/connector/assignments/{r['assignment_id']}", json={"approve": True}, headers=auth(ids["t4a"]))
    assert ok.status_code == 200 and ok.json()["status"] == "assigned"
    assert len(s.execute(select(TeacherSequence)).scalars().all()) == 1
    assert call(client, tok, "get_assignment", {"assignment_id": r["assignment_id"]})[0]["status"] == "assigned"
    # approuver deux fois ne distribue pas deux fois
    client.post(f"/me/connector/assignments/{r['assignment_id']}", json={"approve": True}, headers=auth(ids["t4a"]))
    assert len(s.execute(select(TeacherSequence)).scalars().all()) == 1
    # refus
    r2, _ = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids, unique(3), title="No"), "class_id": str(ids["c4a"])})
    assert client.post(f"/me/connector/assignments/{r2['assignment_id']}", json={"approve": False}, headers=auth(ids["t4a"])).json()["status"] == "declined"
    assert call(client, tok, "get_assignment", {"assignment_id": r2["assignment_id"]})[0]["status"] == "declined"
    assert len(s.execute(select(TeacherSequence)).scalars().all()) == 1


def test_approbation_imposee_par_l_ecole(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    # seuls l'admin IT et la direction de l'école règlent cela
    for who in ("t4a", "lead", "ga", "parent"):
        assert client.put(f"/schools/{ids['a1']}/connector", json={"requires_approval": True}, headers=auth(ids[who])).status_code == 403
    assert client.put(f"/schools/{ids['b1']}/connector", json={"requires_approval": True}, headers=auth(ids["it"])).status_code == 403
    st = client.put(f"/schools/{ids['a1']}/connector", json={"requires_approval": True}, headers=auth(ids["it"])).json()
    assert st["requires_approval"] and st["enabled"]
    me = client.get("/me/connector", headers=auth(ids["t4a"])).json()
    assert me["approval_forced"] and not me["approval"]
    r, _ = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids), "class_id": str(ids["c4a"])})
    assert r["status"] == "pending" and s.execute(select(TeacherSequence)).first() is None
    # l'école revient à la distribution directe : les nouvelles demandes partent, l'ancienne attend toujours
    client.put(f"/schools/{ids['a1']}/connector", json={"requires_approval": False}, headers=auth(ids["it"]))
    r2, _ = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids, unique(4), title="Direct"), "class_id": str(ids["c4a"])})
    assert r2["status"] == "assigned" and call(client, tok, "get_assignment", {"assignment_id": r["assignment_id"]})[0]["status"] == "pending"


def test_acces_croise_et_aucune_donnee_d_eleve(world, no_ai, mail):
    client, ids, s = world
    cid, t = connect(client, ids)
    tok = t["access_token"]
    s.get(School, ids["b1"]).assistant_connector_enabled = True; s.commit()
    opt_in(client, ids["tb"])
    tb = token(client, cid, code_for(client, cid, ids["tb"])).json()["access_token"]
    opt_in(client, ids["t4b"])
    t4b = token(client, cid, code_for(client, cid, ids["t4b"])).json()["access_token"]
    did = draft(client, tok, ids)
    r, _ = call(client, tok, "assign_draft", {"draft_id": did, "class_id": str(ids["c4a"])})
    blob = rpc(client, tok, "tools/call", {"name": "get_assignment", "arguments": {"assignment_id": r["assignment_id"]}}).text
    for st in s.execute(select(Student)).scalars():
        assert str(st.id) not in blob and (st.external_ref or "§") not in blob
    # un autre enseignant ne lit, n'annule ni ne réutilise rien
    for other in (tb, t4b):
        for name in ("get_assignment", "cancel_assignment"):
            assert call(client, other, name, {"assignment_id": r["assignment_id"]})[0] is None
        assert call(client, other, "assign_draft", {"draft_id": did, "class_id": str(ids["c4z"])})[0] is None
    for who in ("t4b", "tb", "it", "ped"):
        assert client.get(f"/me/connector/assignments/{r['assignment_id']}", headers=auth(ids[who])).status_code == 404
        assert client.delete(f"/me/connector/assignments/{r['assignment_id']}", headers=auth(ids[who])).status_code == 404
    assert call(client, tok, "get_assignment", {"assignment_id": r["assignment_id"]})[0]["status"] == "assigned"
    assert client.get("/me/connector", headers=auth(ids["t4b"])).json()["assignments"] == []
    # connecteur coupé par l'école : plus rien ne part
    client.put(f"/schools/{ids['a1']}/connector", json={"enabled": False}, headers=auth(ids["it"]))
    assert rpc(client, tok, "tools/call", {"name": "assign_draft", "arguments": {"draft_id": did, "class_id": str(ids["c4a"])}}).status_code == 401
    assert no_ai == []
