"""Phase J, J4 : bilan agrégé pour l'assistant de l'enseignant.

Ce qui doit tenir : aucun chiffre pour un groupe de moins de 5 ; aucune clé de nom, d'identifiant
ou de réponse d'élève ; hors mesure ; l'école peut couper le bilan ; le droit `results` est requis ;
une distribution d'un autre enseignant n'existe pas ; aucun appel à l'IA."""
import json
import uuid

import pytest
from sqlalchemy import select

from src.models.connector import ConnectorAssignment
from src.models.measurement import School, Student
from src.models.sequence import SequenceAnswer, TeacherSequence
from tests.phase_d_fixtures import auth
from tests.test_connector import (allow, code_for, connect, opt_in, register, token, world)  # noqa: F401
from tests.test_connector_assign import GOOD, draft, mail  # noqa: F401
from tests.test_mcp import call, no_ai, rpc  # noqa: F401

SUMMARY = {"assignment_id", "title", "class_name", "status", "counts_in_mastery", "minimum_group", "available", "period",
           "students_who_answered", "percent_correct", "exercises", "message"}
HIDDEN = {"assignment_id", "title", "class_name", "status", "counts_in_mastery", "minimum_group", "available", "reason",
          "period", "message"}


def assigned(client, tok, ids):
    r, err = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids), "class_id": str(ids["c4a"])})
    assert err is None, err
    return r["assignment_id"]


def answer(s, ids, aid, n_students, pattern):
    """`n_students` élèves de 4A répondent ; `pattern[i]` : combien répondent juste à l'exercice i
    (None : personne n'y a répondu ; un couple (répondants, justes) : une partie seulement)."""
    a = s.get(ConnectorAssignment, uuid.UUID(aid))
    seq = s.get(TeacherSequence, a.sequence_id)
    students = s.execute(select(Student).where(Student.classroom_id == ids["c4a"]).order_by(Student.external_ref)).scalars().all()[:n_students]
    for pos, item_id in enumerate(seq.item_ids):
        spec = pattern[pos]
        if spec is None:
            continue
        who, right = spec if isinstance(spec, tuple) else (n_students, spec)
        for k, st in enumerate(students[:who]):
            s.add(SequenceAnswer(sequence_id=seq.id, student_id=st.id, item_id=uuid.UUID(item_id), position=pos,
                                 selected=f"secret-{st.external_ref}", is_correct=k < right))
    s.commit()
    return seq


def test_moins_de_cinq_aucun_chiffre(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    aid = assigned(client, tok, ids)
    for n in (0, 4):
        if n:
            answer(s, ids, aid, n, [4, 2, 0])
        r, err = call(client, tok, "get_results_summary", {"assignment_id": aid})
        assert err is None and set(r) == HIDDEN
        assert r["available"] is False and r["reason"] == "fewer_than_5" and r["minimum_group"] == 5
        assert set(r["period"]) == {"assigned_on", "due_on"}
        # rien de chiffré : ni une part, ni le nombre exact de répondants
        flat = json.dumps({k: v for k, v in r.items() if k not in ("assignment_id", "minimum_group", "period", "message", "title", "reason")})
        assert not any(ch.isdigit() for ch in flat.replace("4A", "")), flat
        assert "4 " not in r["message"]
    assert no_ai == []


def test_bilan_a_partir_de_cinq(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    aid = assigned(client, tok, ids)
    answer(s, ids, aid, 6, [6, 3, (4, 1)])            # ex. 1 : 6/6 ; ex. 2 : 3/6 ; ex. 3 : 4 réponses seulement
    r, err = call(client, tok, "get_results_summary", {"assignment_id": aid})
    assert err is None and set(r) == SUMMARY and r["available"] is True
    assert (r["students_who_answered"], r["percent_correct"], r["counts_in_mastery"], r["class_name"]) == (6, 62, False, "4A")
    assert set(r["period"]) == {"assigned_on", "due_on", "last_answer_on"}
    ex = r["exercises"]
    assert all(set(e) == {"position", "question", "answers", "percent_correct", "may_be_faulty"} for e in ex)
    assert [(e["position"], e["answers"], e["percent_correct"]) for e in ex] == [(1, 6, 100), (2, 6, 50), (3, None, None)]
    assert ex[0]["question"] == GOOD[0]["question"]
    # aucune donnée d'élève : ni identifiant, ni référence, ni réponse donnée, ni effectif de la classe
    blob = rpc(client, tok, "tools/call", {"name": "get_results_summary", "arguments": {"assignment_id": aid}}).text
    for st in s.execute(select(Student)).scalars():
        assert str(st.id) not in blob and st.external_ref not in blob
    for word in ("secret-", "student_id", "display_name", "selected", "n_assigned", "n_done", "n_started", "students\\\""):
        assert word not in blob, word
    assert no_ai == []


def test_exercice_peut_etre_fautif(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    aid = assigned(client, tok, ids)
    seq = answer(s, ids, aid, 6, [6, 6, 0])            # personne ne réussit le 3e
    # le signal demande au moins 8 réponses sur l'exercice : une seconde séquence avec les mêmes exercices
    a2, _ = call(client, tok, "assign_draft", {"draft_id": str(s.get(ConnectorAssignment, uuid.UUID(aid)).import_id),
                                               "class_id": str(ids["c4a"]), "request_id": "again"})
    answer(s, ids, a2["assignment_id"], 6, [6, 6, 0])
    r, _ = call(client, tok, "get_results_summary", {"assignment_id": aid})
    assert [e["may_be_faulty"] for e in r["exercises"]] == [None, None, "almost_nobody"]
    assert "option" not in json.dumps(r["exercises"]) and len(seq.item_ids) == 3


def test_liste_des_distributions(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    aid = assigned(client, tok, ids)
    r, err = call(client, tok, "list_assignments")
    assert err is None and list(r) == ["assignments"] and len(r["assignments"]) == 1
    row = r["assignments"][0]
    assert set(row) == {"assignment_id", "title", "class_id", "class_name", "status", "due_on", "exercises", "requested_on"}
    assert (row["assignment_id"], row["status"], row["class_name"], row["exercises"]) == (aid, "assigned", "4A", 3)


def test_droit_results_ecole_et_acces_croise(world, no_ai, mail):
    client, ids, s = world
    cid, t = connect(client, ids)
    tok = t["access_token"]
    aid = assigned(client, tok, ids)
    answer(s, ids, aid, 6, [6, 3, 2])
    # sans le droit `results` : refusé, avec l'indication du droit à demander
    only = token(client, cid, code_for(client, cid, ids["t4a"], scope="exercises")).json()
    assert only["scope"] == "exercises"
    r = rpc(client, only["access_token"], "tools/call", {"name": "get_results_summary", "arguments": {"assignment_id": aid}})
    assert r.status_code == 403 and 'scope="results"' in r.headers["www-authenticate"]
    assert call(client, only["access_token"], "list_assignments")[1] is None
    tok = token(client, cid, code_for(client, cid, ids["t4a"])).json()["access_token"]     # connexion complète
    assert call(client, tok, "get_results_summary", {"assignment_id": aid})[0]["available"]
    # un autre enseignant, de la même école ou d'une autre : la distribution n'existe pas
    s.get(School, ids["b1"]).assistant_connector_enabled = True; s.commit()
    for who in ("tb", "t4b"):
        opt_in(client, ids[who])
        other = token(client, cid, code_for(client, cid, ids[who])).json()["access_token"]
        data, err = call(client, other, "get_results_summary", {"assignment_id": aid})
        assert data is None and "Unknown assignment_id" in err
        assert call(client, other, "list_assignments")[0] == {"assignments": []}
    for bad in (str(uuid.uuid4()), "nope", None):
        assert call(client, tok, "get_results_summary", {"assignment_id": bad})[0] is None
    # l'école coupe le bilan : seuls l'admin IT et la direction le peuvent ; plus aucun chiffre ne sort
    for who in ("t4a", "lead", "ga", "parent"):
        assert client.put(f"/schools/{ids['a1']}/connector", json={"results": False}, headers=auth(ids[who])).status_code == 403
    assert client.put(f"/schools/{ids['b1']}/connector", json={"results": False}, headers=auth(ids["it"])).status_code == 403
    st = client.put(f"/schools/{ids['a1']}/connector", json={"results": False}, headers=auth(ids["it"])).json()
    assert st["results"] is False and st["enabled"] is True
    data, err = call(client, tok, "get_results_summary", {"assignment_id": aid})
    assert data is None and "turned class summaries off" in err and "%" not in err
    assert call(client, tok, "list_assignments")[1] is None          # le reste continue de marcher
    assert no_ai == []


def test_distribution_annulee_ou_en_attente(world, no_ai, mail):
    client, ids, s = world
    _, t = connect(client, ids)
    tok = t["access_token"]
    client.put("/me/connector/approval", json={"enabled": True}, headers=auth(ids["t4a"]))
    r, _ = call(client, tok, "assign_draft", {"draft_id": draft(client, tok, ids), "class_id": str(ids["c4a"])})
    out, err = call(client, tok, "get_results_summary", {"assignment_id": r["assignment_id"]})
    assert err is None and out["available"] is False and out["reason"] == "not_assigned" and out["status"] == "pending"
