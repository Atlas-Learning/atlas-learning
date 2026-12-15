"""Phase J, J5 : mode sans connecteur. Une consigne à copier dans n'importe quel assistant, sa
réponse à coller dans Atlas, et le bilan à copier. Mêmes contrôles que le connecteur, rien à
installer, aucun appel à l'IA, aucune donnée d'élève."""
import json
import uuid

from sqlalchemy import select

from src.models.ai_usage import AICall
from src.models.doc_import import DocImport
from src.models.measurement import School, Student
from src.models.sequence import SequenceAnswer, TeacherSequence
from tests.phase_d_fixtures import auth
from tests.test_connector import world  # noqa: F401
from tests.test_mcp import EXERCISES, no_ai  # noqa: F401


def paste(client, ids, text, who="t4a", school="a1", **over):
    return client.post("/doc-imports/paste", headers=auth(ids[who]),
                       json={"school_id": str(ids[school]), "subject": "MATH", "title": "Pasted", "text": text, **over})


def test_consigne_a_copier(world, no_ai):
    client, ids, s = world
    r = client.get(f"/doc-imports/assistant-brief?school_id={ids['a1']}&subject=MATH", headers=auth(ids["t4a"]))
    assert r.status_code == 200
    brief = r.json()["brief"]
    for code in ("M.G3.R", "M.G4.EQ", "M.G4.ADD", "M.G4.FAC"):
        assert f"- {code} — " in brief
    assert "Grade: 4." in brief and "ONLY a JSON array" in brief and '"answer_format": "MCQ" | "NUMERIC" | "SHORT"' in brief
    # rien sur l'école ni sur les élèves
    for st in s.execute(select(Student)).scalars():
        assert st.external_ref not in brief
    assert "A1" not in brief and "4A" not in brief
    # réservé à qui peut déposer dans cette école
    assert client.get(f"/doc-imports/assistant-brief?school_id={ids['b1']}", headers=auth(ids["t4a"])).status_code in (403, 404)
    assert client.get(f"/doc-imports/assistant-brief?school_id={ids['a1']}", headers=auth(ids["parent"])).status_code in (403, 404)
    assert no_ai == []


def test_reponse_collee_meme_brouillon_memes_controles(world, no_ai):
    client, ids, s = world
    answer = "Here are your exercises:\n```json\n" + json.dumps(EXERCISES) + "\n```\nLet me know if you want more."
    r = paste(client, ids, answer)
    assert r.status_code == 201, r.text
    imp = r.json()
    assert imp["method"] == "pasted" and imp["filename"] == "Pasted" and imp["status"] == "ready"
    assert imp["summary"]["total"] == 6 and imp["summary"]["ready"] == 1 and imp["summary"]["duplicates"] == 1
    by = {e["key"]: e for e in imp["exercises"]}
    assert by[0]["publishable_reason"] is None and by[1]["blocking"] and by[4]["publishable_reason"] == "unmapped"
    row = s.get(DocImport, uuid.UUID(imp["id"]))
    assert row.uploaded_by == ids["t4a"] and row.school_id == ids["a1"] and row.source is None
    assert [i["id"] for i in client.get("/doc-imports", headers=auth(ids["t4a"])).json()["imports"]] == [imp["id"]]
    # même suite que pour un fichier : l'enseignant publie dans Atlas
    assert client.post(f"/doc-imports/{imp['id']}/publish", json={"share_scope": "private"}, headers=auth(ids["t4a"])).status_code == 200
    # autres formes acceptées : tableau nu, objet {"exercises": […]}, clés `stem`
    assert paste(client, ids, json.dumps([{"stem": "What is 40 + 2?", "answer": "42", "answer_format": "NUMERIC", "competency_code": "M.G4.ADD"}])).status_code == 201
    assert paste(client, ids, 'Sure! {"exercises": [{"question": "What is 50 + 5?", "answer": "55", "answer_format": "NUMERIC"}]}').status_code == 201
    assert no_ai == [] and s.execute(select(AICall)).first() is None


def test_refus(world, no_ai):
    client, ids, s = world
    for text, reason in (("", "empty"), ("I could not write exercises, sorry.", "not_json"), ("[1, 2, 3]", "not_json"),
                         ("```json\n[{\"question\": \"q\"\n```", "not_json"), (json.dumps([{"question": "q", "answer": "a"}] * 61), "too_many")):
        r = paste(client, ids, text)
        assert r.status_code == 422 and r.json()["detail"]["reason"] == reason, text[:30]
    # école d'un autre, ou rôle sans dépôt
    assert paste(client, ids, json.dumps(EXERCISES[:1]), school="b1").status_code in (403, 404)
    assert paste(client, ids, json.dumps(EXERCISES[:1]), who="parent").status_code in (403, 404)
    assert s.execute(select(DocImport)).first() is None


def test_bilan_a_copier(world, no_ai):
    client, ids, s = world
    r = paste(client, ids, json.dumps([EXERCISES[0], {"question": "What is 3 + 4?", "answer": "7", "answer_format": "NUMERIC", "competency_code": "M.G4.ADD"}]))
    items = client.post(f"/doc-imports/{r.json()['id']}/publish", json={"share_scope": "private"}, headers=auth(ids["t4a"])).json()["created"]
    seq_id = client.post(f"/classrooms/{ids['c4a']}/sequences", json={"title": "Week 3", "item_ids": items}, headers=auth(ids["t4a"])).json()["id"]
    url = f"/sequences/{seq_id}/assistant-summary"
    students = s.execute(select(Student).where(Student.classroom_id == ids["c4a"]).order_by(Student.external_ref)).scalars().all()

    def answer(group, right_second):
        for k, st in enumerate(group):
            for pos, item in enumerate(items):
                s.add(SequenceAnswer(sequence_id=uuid.UUID(seq_id), student_id=st.id, item_id=uuid.UUID(item), position=pos,
                                     selected=f"secret-{st.external_ref}", is_correct=pos == 0 or k < right_second))
        s.commit()
    answer(students[:4], 2)
    text = client.get(url, headers=auth(ids["t4a"])).json()["text"]
    assert "Fewer than 5 students" in text and "%" not in text and "Week 3" in text and "class 4A" in text
    answer(students[4:6], 1)
    text = client.get(url, headers=auth(ids["t4a"])).json()["text"]
    assert "6 students answered. 75% of all answers are correct." in text
    assert "1. Which fraction is equivalent to 1/2? — 100% correct (6 answers)" in text and "2. What is 3 + 4? — 50% correct (6 answers)" in text
    for st in students:
        assert st.external_ref not in text and str(st.id) not in text
    assert "secret-" not in text
    # réservé à l'enseignant de la classe
    for who in ("t4b", "tb", "ped", "it", "lead", "parent"):
        assert client.get(url, headers=auth(ids[who])).status_code == 403, who
    # l'école a coupé le bilan pour les assistants : le bouton ne donne plus rien
    s.get(School, ids["a1"]).connector_results = False; s.commit()
    r = client.get(url, headers=auth(ids["t4a"]))
    assert r.status_code == 403 and r.json()["detail"]["reason"] == "school_off"
    assert s.get(TeacherSequence, uuid.UUID(seq_id)) is not None and no_ai == []
