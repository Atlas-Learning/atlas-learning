"""Phase I, I4 : séquences de l'enseignant. Ses exercices, dans son ordre ; résultats dans le
dossier de l'élève ; AUCUN effet sur les mesures Atlas ; isolation entre classes et écoles."""
import uuid

from sqlalchemy import func, select

from src.models.base import Role
from src.models.measurement import Response, Student, StudentCompetencyAbility
from src.models.org import AppUser, Membership
from src.models.sequence import SequenceAnswer
from tests.phase_d_fixtures import auth, build, teardown


def _student_user(s, student_id, email):
    st = s.get(Student, student_id)
    u = AppUser(email=email)
    s.add(u)
    s.flush()
    s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id))
    st.user_id = u.id
    s.commit()
    return u


def _items(client, ids, who="t4a", school="a1"):
    out = []
    for stem, ans, fmt, opts in (("What is 3 x 4?", "12", "NUMERIC", None),
                                 ("Which is equal to 1/2?", "2/4", "MCQ", ["2/4", "1/3", "2/3"]),
                                 ("What is 5 x 5?", "25", "NUMERIC", None)):
        body = {"school_id": str(ids[school]), "competency_id": str(ids["R3"]), "answer_format": fmt,
                "stem_en": stem, "answer": ans, "options": opts, "share_scope": "private"}
        r = client.post("/school-items", json=body, headers=auth(ids[who]))
        assert r.status_code in (200, 201), r.text
        out.append(r.json()["id"])
    return out


def test_compose_take_and_see_results_without_touching_mastery():
    client, ids, s = build()
    try:
        items = _items(client, ids)
        kid = _student_user(s, ids["child"], "kid@a1.io")
        body = {"title": "Quiz tables", "item_ids": [items[2], items[0], items[1]]}
        r = client.post(f"/classrooms/{ids['c4a']}/sequences", json=body, headers=auth(ids["t4a"]))
        assert r.status_code == 200, r.text
        seq = r.json()
        assert seq["n_items"] == 3 and seq["counts_in_mastery"] is False
        mine = client.get("/me/sequences", headers=auth(kid.id)).json()["sequences"]
        assert [x["id"] for x in mine] == [seq["id"]]

        before = (s.execute(select(func.count()).select_from(Response)).scalar(),
                  s.execute(select(func.count()).select_from(StudentCompetencyAbility)).scalar())
        q = client.get(f"/sequences/{seq['id']}/next", headers=auth(kid.id)).json()
        assert q["item_id"] == items[2] and q["position"] == 1 and "answer" not in q["content"]   # ordre de l'enseignant
        q = client.post(f"/sequences/{seq['id']}/answers", json={"item_id": items[2], "answer": "25"},
                        headers=auth(kid.id)).json()
        assert q["item_id"] == items[0] and "is_correct" not in q                              # pas de correction
        assert client.post(f"/sequences/{seq['id']}/answers", json={"item_id": items[2], "answer": "25"},
                           headers=auth(kid.id)).status_code == 409
        client.post(f"/sequences/{seq['id']}/answers", json={"item_id": items[0], "answer": "11"}, headers=auth(kid.id))
        done = client.post(f"/sequences/{seq['id']}/answers", json={"item_id": items[1], "answer": "2/4"},
                           headers=auth(kid.id)).json()
        assert done["done"] is True
        after = (s.execute(select(func.count()).select_from(Response)).scalar(),
                 s.execute(select(func.count()).select_from(StudentCompetencyAbility)).scalar())
        assert before == after, "une évaluation de l'enseignant ne touche jamais la mesure Atlas"

        det = client.get(f"/sequences/{seq['id']}", headers=auth(ids["t4a"])).json()
        row = next(x for x in det["students"] if x["student_id"] == str(ids["child"]))
        assert row["status"] == "done" and row["n_correct"] == 2 and row["answers"] == [True, False, True]
        assert [i["position"] for i in det["items"]] == [1, 2, 3] and det["items"][1]["pct_correct"] == 0
        rec = client.get(f"/students/{ids['child']}/sequences", headers=auth(ids["t4a"])).json()
        assert rec["counts_in_mastery"] is False and rec["sequences"][0]["n_correct"] == 2
        exp = client.get(f"/admin/students/{ids['child']}/export", headers=auth(ids["it"]))
        assert exp.status_code == 200 and len(exp.json()["sequence_answers"]) == 3
        # clore : plus de réponse possible
        assert client.post(f"/sequences/{seq['id']}/close", headers=auth(ids["t4a"])).status_code == 200
    finally:
        teardown()


def test_targeting_access_and_isolation():
    client, ids, s = build()
    try:
        items = _items(client, ids)
        kid = _student_user(s, ids["child"], "kid@a1.io")
        other_kid_id = s.execute(select(Student.id).where(Student.classroom_id == ids["c4a"],
                                                          Student.id != ids["child"])).scalars().first()
        other = _student_user(s, other_kid_id, "other@a1.io")
        body = {"title": "Ciblée", "item_ids": items[:2], "student_ids": [str(other_kid_id)]}
        seq = client.post(f"/classrooms/{ids['c4a']}/sequences", json=body, headers=auth(ids["t4a"])).json()
        assert client.get("/me/sequences", headers=auth(kid.id)).json()["sequences"] == []
        assert client.get(f"/sequences/{seq['id']}/next", headers=auth(kid.id)).status_code == 403
        assert client.get(f"/sequences/{seq['id']}/next", headers=auth(other.id)).status_code == 200
        # un autre enseignant ne peut ni assigner dans cette classe, ni utiliser des exercices privés
        assert client.post(f"/classrooms/{ids['c4a']}/sequences", json=body, headers=auth(ids["t4b"])).status_code == 403
        assert client.post(f"/classrooms/{ids['c4b']}/sequences", json={"title": "x", "item_ids": items[:1]},
                           headers=auth(ids["t4b"])).status_code == 400
        for who in ("t4x", "lead_b"):
            assert client.get(f"/sequences/{seq['id']}", headers=auth(ids[who])).status_code == 403
            assert client.get(f"/classrooms/{ids['c4a']}/sequences", headers=auth(ids[who])).status_code == 403
            assert client.post(f"/sequences/{seq['id']}/close", headers=auth(ids[who])).status_code == 403
        assert client.get(f"/students/{ids['child']}/sequences", headers=auth(ids["lead_b"])).status_code in (403, 404)
        # élève hors de la classe refusé ; titre et exercices obligatoires
        bad = {"title": "x", "item_ids": items[:1], "student_ids": [str(ids["st4z"])]}
        assert client.post(f"/classrooms/{ids['c4a']}/sequences", json=bad, headers=auth(ids["t4a"])).status_code == 400
        assert client.post(f"/classrooms/{ids['c4a']}/sequences", json={"title": "", "item_ids": items},
                           headers=auth(ids["t4a"])).status_code == 400
        assert client.delete(f"/sequences/{seq['id']}", headers=auth(ids["t4a"])).status_code == 200
        assert client.get(f"/sequences/{seq['id']}/next", headers=auth(other.id)).status_code == 403
        assert s.execute(select(func.count()).select_from(SequenceAnswer)).scalar() == 0
    finally:
        teardown()


def test_atlas_bank_questions_can_be_used_without_entering_the_measure():
    """Décision du 2026-12-13 : la banque Atlas est proposée dans les séquences ; ses questions y
    restent hors mesure comme les autres."""
    from src.models.base import AnswerFormat, ItemOrigin, ItemStatus
    from src.models.item import Item
    client, ids, s = build()
    try:
        bank = s.execute(select(Item).where(Item.status == ItemStatus.ACTIVE, Item.origin != ItemOrigin.SCHOOL)).scalars().first()
        if bank is None:   # fixtures sans banque : on en crée une question active
            bank = Item(competency_id=ids["R3"], content_en={"stem": "What is 2 x 3?", "answer": "6"},
                        answer_format=AnswerFormat.NUMERIC,
                        difficulty_prior=1500.0, status=ItemStatus.ACTIVE, origin=ItemOrigin.ATLAS_TEMPLATE)
            s.add(bank)
            s.commit()
        listed = client.get(f"/classrooms/{ids['c4a']}/sequence-bank?competency_id={bank.competency_id}",
                            headers=auth(ids["t4a"]))
        assert listed.status_code == 200 and str(bank.id) in {x["id"] for x in listed.json()["items"]}
        assert client.get(f"/classrooms/{ids['c4a']}/sequence-bank?competency_id={bank.competency_id}",
                          headers=auth(ids["t4b"])).status_code == 403
        kid = _student_user(s, ids["child"], "kid@a1.io")
        seq = client.post(f"/classrooms/{ids['c4a']}/sequences", json={"title": "Bank", "item_ids": [str(bank.id)]},
                          headers=auth(ids["t4a"]))
        assert seq.status_code == 200, seq.text
        n_before = s.execute(select(func.count()).select_from(Response)).scalar()
        q = client.get(f"/sequences/{seq.json()['id']}/next", headers=auth(kid.id)).json()
        client.post(f"/sequences/{seq.json()['id']}/answers", json={"item_id": q["item_id"], "answer": bank.content_en["answer"]},
                    headers=auth(kid.id))
        assert s.execute(select(func.count()).select_from(Response)).scalar() == n_before
        det = client.get(f"/sequences/{seq.json()['id']}", headers=auth(ids["t4a"])).json()
        assert det["students"][0]["answers"] == [True] or any(x["answers"] == [True] for x in det["students"])
        # une question retirée de la mesure n'est plus proposée
        bank.status = ItemStatus.QUARANTINED
        s.commit()
        assert client.post(f"/classrooms/{ids['c4a']}/sequences", json={"title": "x", "item_ids": [str(bank.id)]},
                           headers=auth(ids["t4a"])).status_code == 400
    finally:
        teardown()
