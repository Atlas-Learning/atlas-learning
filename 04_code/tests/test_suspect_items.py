"""Phase I, I5 : exercices suspects d'après les réponses des élèves (décision 4 du 2026-12-13)."""
import uuid

from sqlalchemy import select

from src.items import suspect
from src.items.suspect import Answer, assess
from src.models.measurement import Student, StudentCompetencyAbility
from src.models.sequence import SequenceAnswer, TeacherSequence
from tests.phase_d_fixtures import auth, build, teardown


def _ans(spec):
    return [Answer(f"s{i}", sel, ok) for i, (sel, ok) in enumerate(spec)]


def test_signals():
    # trop peu de réponses : on ne juge pas
    assert assess(_ans([("x", False)] * (suspect.MIN_ANSWERS - 1)), answer_format="NUMERIC") is None
    # un exercice ordinaire n'est pas signalé
    assert assess(_ans([("12", True)] * 6 + [("11", False)] * 4), answer_format="NUMERIC") is None
    # presque personne ne trouve
    sig = assess(_ans([("12", False)] * 9 + [("13", True)]), answer_format="NUMERIC")
    assert sig["reason"] == "almost_nobody" and sig["n_answers"] == 10
    # QCM : une autre option l'emporte nettement sur la réponse attendue
    sig = assess(_ans([("2/4", False)] * 7 + [("2/3", True)] * 3), answer_format="MCQ", expected="2/3")
    assert sig["reason"] == "one_option_wins" and sig["option"] == "2/4"
    # les plus avancés ratent plus que les moins avancés
    spec = [("a", True)] * 6 + [("b", True), ("b", False)] * 3 + [("c", False)] * 6
    abilities = {f"s{i}": float(1000 + 100 * i) for i in range(len(spec))}
    sig = assess(_ans(spec), abilities=abilities, answer_format="SHORT")
    assert sig["reason"] == "best_miss_more" and sig["rate_high"] < sig["rate_low"]
    # un écart d'un seul élève entre petits groupes ne suffit pas (faux positif vu dans la démo)
    spec = [("a", True)] * 4 + [("a", False)] + [("b", True)] * 4 + [("b", False)] + [("c", True)] * 3 + [("c", False)] * 2
    abilities = {f"s{i}": float(1000 + 100 * i) for i in range(len(spec))}
    assert assess(_ans(spec), abilities=abilities, answer_format="SHORT") is None
    # 5/6 contre 3/6 : écart d'un tiers, mais pas net sur si peu d'élèves (cas vu dans la démo)
    spec = [("a", True)] * 5 + [("a", False)] + [("b", True), ("b", False)] * 3 + [("c", True)] * 3 + [("c", False)] * 3
    abilities = {f"s{i}": float(1000 + 100 * i) for i in range(len(spec))}
    assert assess(_ans(spec), abilities=abilities, answer_format="SHORT") is None


def test_author_sees_the_flag_can_mark_it_checked_and_content_is_locked():
    client, ids, s = build()
    try:
        body = {"school_id": str(ids["a1"]), "competency_id": str(ids["R4"]), "answer_format": "MCQ",
                "stem_en": "Which fraction is the same as one half?", "answer": "2/3", "options": ["2/4", "1/3", "2/3"],
                "share_scope": "department"}
        r = client.post("/school-items", json=body, headers=auth(ids["t4a"]))
        assert r.status_code in (200, 201), r.text
        iid = uuid.UUID(r.json()["id"])
        assert r.json()["suspect"] is None and r.json()["content_editable"] is True
        seq = TeacherSequence(school_id=ids["a1"], classroom_id=ids["c4a"], created_by=ids["t4a"], title="Quiz",
                              item_ids=[str(iid)])
        s.add(seq)
        s.flush()
        students = list(s.execute(select(Student.id).where(Student.school_id == ids["a1"])).scalars())[:10]
        for k, sid in enumerate(students):
            pick, ok = ("2/4", False) if k < 7 else ("2/3", True)
            s.add(SequenceAnswer(sequence_id=seq.id, student_id=sid, item_id=iid, position=1, selected=pick, is_correct=ok))
        s.commit()

        mine = {x["id"]: x for x in client.get("/school-items", headers=auth(ids["t4a"])).json()["items"]}
        flag = mine[str(iid)]["suspect"]
        assert flag and flag["reason"] == "one_option_wins" and flag["option"] == "2/4"
        assert mine[str(iid)]["content_editable"] is False
        assert client.patch(f"/school-items/{iid}", json={"answer": "2/4"}, headers=auth(ids["t4a"])).status_code == 422
        det = client.get(f"/sequences/{seq.id}", headers=auth(ids["t4a"])).json()
        assert det["items"][0]["suspect"]["reason"] == "one_option_wins"

        # un collègue voit l'exercice partagé, mais seul l'auteur peut dire « il est juste »
        assert client.post(f"/school-items/{iid}/suspect-ok", headers=auth(ids["t4b"])).status_code == 403
        assert client.post(f"/school-items/{iid}/suspect-ok", headers=auth(ids["lead_b"])).status_code == 404
        ok = client.post(f"/school-items/{iid}/suspect-ok", headers=auth(ids["t4a"]))
        assert ok.status_code == 200 and ok.json()["suspect"] is None
    finally:
        teardown()


def test_ability_inversion_uses_atlas_mastery_read_only():
    client, ids, s = build()
    try:
        body = {"school_id": str(ids["a1"]), "competency_id": str(ids["R3"]), "answer_format": "SHORT",
                "stem_en": "Name the operation that undoes multiplication", "answer": "addition", "share_scope": "private"}
        iid = uuid.UUID(client.post("/school-items", json=body, headers=auth(ids["t4a"])).json()["id"])
        seq = TeacherSequence(school_id=ids["a1"], classroom_id=ids["c4a"], created_by=ids["t4a"], title="Q", item_ids=[str(iid)])
        s.add(seq)
        s.flush()
        students = list(s.execute(select(Student).where(Student.school_id == ids["a1"])).scalars())[:18]
        before = {}
        for k, st in enumerate(students):
            row = s.execute(select(StudentCompetencyAbility).where(StudentCompetencyAbility.student_id == st.id,
                                                                   StudentCompetencyAbility.competency_id == ids["R3"])).scalar_one_or_none()
            if row is None:
                row = StudentCompetencyAbility(student_id=st.id, competency_id=ids["R3"], school_id=st.school_id,
                                               ability_elo=1200.0 + 50 * k, n_direct=3)
                s.add(row)
            else:
                row.ability_elo = 1200.0 + 50 * k
            before[st.id] = row.ability_elo
            ok = k < 6 or (6 <= k < 12 and k % 2 == 0)       # les moins avancés réussissent, les plus avancés ratent
            s.add(SequenceAnswer(sequence_id=seq.id, student_id=st.id, item_id=iid, position=1,
                                 selected="addition" if ok else "division", is_correct=ok))
        s.commit()
        item = client.get(f"/school-items/{iid}", headers=auth(ids["t4a"])).json()
        assert item["suspect"]["reason"] == "best_miss_more"
        for st in students:   # la maîtrise Atlas a été lue, jamais modifiée
            row = s.execute(select(StudentCompetencyAbility).where(StudentCompetencyAbility.student_id == st.id,
                                                                   StudentCompetencyAbility.competency_id == ids["R3"])).scalar_one()
            assert row.ability_elo == before[st.id]
    finally:
        teardown()
