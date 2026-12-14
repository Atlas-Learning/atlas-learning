"""Refonte phase E — items d'école (E1), question de sortie (E2), passage en mesure (E3).

« Fait quand » : compétence obligatoire ; MCQ / NUMERIC / SHORT ; réponse vérifiée par calcul
quand c'est possible ; une seule bonne réponse en MCQ ; partage moi seul / département ; hors
mesure jusqu'à la revue (jamais servi en session, réponses de sortie sans effet sur la maîtrise) ;
entrée en revue par la machine à états après le seuil Q7. Isolation tenant (invariant 7).
"""
from sqlalchemy import select

from src.items import review
from src.items.quarantine import active_pool
from src.models.base import ItemOrigin, ItemStatus, Role
from src.models.item import Item, SchoolItemResponse
from src.models.measurement import Response, Student, StudentCompetencyAbility
from src.models.org import AppUser, Membership
from src.models.session import AssessmentSession
from tests.phase_d_fixtures import auth, build, teardown

BUS = ("Two school buses leave at 8:00. One is back every 4 minutes, the other every 6 minutes. "
       "After how many minutes are they back together for the first time?")


def _create(client, ids, who="t4a", **kw):
    body = {"school_id": str(ids["a1"]), "competency_id": str(ids["R4"]), "answer_format": "NUMERIC",
            "stem_en": BUS, "answer": "12", "share_scope": "private"}
    body.update(kw)
    return client.post("/school-items", json=body, headers=auth(ids[who]))


def test_checks_compute_answer_and_mcq_uniqueness():
    client, ids, _ = build()
    try:
        h = auth(ids["t4a"])
        ok = client.post("/school-items/check", json={"answer_format": "NUMERIC", "stem_en": BUS, "answer": "12"},
                         headers=h).json()
        assert not ok["blocking"]
        assert {c["key"]: c["status"] for c in ok["checks"]}["answer_computed"] == "ok"
        wrong = client.post("/school-items/check", json={"answer_format": "NUMERIC", "stem_en": BUS, "answer": "24"},
                            headers=h).json()
        assert wrong["blocking"] and "12" in next(c["detail"] for c in wrong["checks"] if c["key"] == "answer_computed")
        two = client.post("/school-items/check", json={"answer_format": "MCQ", "stem_en": "What is 1/3 + 1/6?",
                                                       "answer": "1/2", "options": ["1/2", "2/4", "2/9"]}, headers=h).json()
        assert two["blocking"] and any(c["key"] == "mcq_single_correct" and c["status"] == "fail" for c in two["checks"])
        free = client.post("/school-items/check", json={"answer_format": "SHORT", "stem_en": "Explain why 1/2 = 2/4.",
                                                        "answer": "same amount"}, headers=h).json()
        assert not free["blocking"]                                     # non calculable : relecteur
        assert client.post("/school-items/check", json={"answer_format": "NUMERIC", "stem_en": BUS, "answer": "12"},
                           headers=auth(ids["parent"])).status_code == 403
    finally:
        teardown()


def test_create_is_class_use_never_served_in_measurement():
    client, ids, s = build()
    try:
        r = _create(client, ids)
        assert r.status_code == 201
        body = r.json()
        assert body["status"] == "class_use" and body["mine"] and body["share_scope"] == "private"
        assert body["stats"]["min_responses"] == 30 and body["in_measurement"] is False
        it = s.get(Item, __import__("uuid").UUID(body["id"]))
        assert it.origin == ItemOrigin.SCHOOL and it.owner_school_id == ids["a1"]
        assert it not in active_pool(s, ids["R4"])                     # jamais servi en session de mesure
        # refus : contrôle bloquant, compétence inconnue, partage inconnu
        assert _create(client, ids, answer="24").status_code == 422
        assert _create(client, ids, competency_id=str(__import__("uuid").uuid4())).status_code == 422
        assert _create(client, ids, share_scope="world").status_code == 422
    finally:
        teardown()


def test_visibility_private_department_and_tenant_isolation():
    client, ids, _ = build()
    try:
        priv = _create(client, ids).json()["id"]
        dept = _create(client, ids, share_scope="department").json()["id"]
        # autre enseignant de la même école : voit le partagé, pas le privé
        assert client.get(f"/school-items/{dept}", headers=auth(ids["t4b"])).status_code == 200
        assert client.get(f"/school-items/{priv}", headers=auth(ids["t4b"])).status_code == 403
        listed = {i["id"] for i in client.get("/school-items", headers=auth(ids["t4b"])).json()["items"]}
        assert listed == {dept}
        # coordinateur de l'école : voit le partagé
        assert client.get(f"/school-items/{dept}", headers=auth(ids["lead"])).status_code == 200
        # autre école (même groupe) et autre organisation : rien
        for who in ("t4x", "lead_b", "ped", "ga", "parent"):
            assert client.get(f"/school-items/{dept}", headers=auth(ids[who])).status_code == 403, who
            assert client.get("/school-items", headers=auth(ids[who])).json()["items"] == [], who
        # écrire dans une école qui n'est pas la sienne : refusé
        assert _create(client, ids, who="t4x").status_code == 403
        assert _create(client, ids, who="ped").status_code == 403
        # relecteur Atlas (staff global) : voit tout
        assert client.get(f"/school-items/{priv}", headers=auth(ids["sup"])).status_code == 200
    finally:
        teardown()


def test_edit_share_and_freeze_after_responses():
    client, ids, s = build()
    try:
        iid = _create(client, ids).json()["id"]
        h = auth(ids["t4a"])
        assert client.patch(f"/school-items/{iid}", json={"share_scope": "department"}, headers=h).json()["share_scope"] == "department"
        assert client.patch(f"/school-items/{iid}", json={"answer": "13"}, headers=h).status_code == 422   # contrôle bloquant
        assert client.patch(f"/school-items/{iid}", json={"share_scope": "private"}, headers=auth(ids["t4b"])).status_code == 403
        it = s.get(Item, __import__("uuid").UUID(iid)); it.n_responses = 1; s.commit()
        assert client.patch(f"/school-items/{iid}", json={"stem_en": "What is the LCM of 4 and 6?"}, headers=h).status_code == 422
        assert client.delete(f"/school-items/{iid}", headers=h).status_code == 200
        assert client.get(f"/school-items/{iid}", headers=h).status_code == 404
    finally:
        teardown()


def _student_session(s, ids, *, completed=True):
    """Compte élève pour l'enfant de 4A et une session close avec une réponse sur R4."""
    st = s.get(Student, ids["child"])
    u = AppUser(email="child@a1.io"); s.add(u); s.flush()
    s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=ids["a1"])); st.user_id = u.id
    sess = AssessmentSession(school_id=ids["a1"], student_id=st.id, status="completed" if completed else "active")
    s.add(sess); s.flush()
    any_item = s.execute(select(Item).where(Item.competency_id == ids["R4"], Item.origin != ItemOrigin.SCHOOL)).scalars().first()
    s.add(Response(school_id=ids["a1"], student_id=st.id, item_id=any_item.id, competency_id=ids["R4"],
                   is_correct=True, session_id=sess.id))
    s.commit()
    return u, sess


def test_exit_question_is_off_measurement():
    client, ids, s = build()
    try:
        iid = _create(client, ids).json()["id"]                          # privé, auteur = enseignant de 4A
        u, sess = _student_session(s, ids)
        h = auth(u.id)
        before = {(a.competency_id, a.ability_elo) for a in s.execute(select(StudentCompetencyAbility)).scalars()}
        n_resp = s.execute(select(Response)).scalars().all().__len__()
        # session en arabe et question sans arabe validé : on la saute (décision 2026-12-12)
        assert client.get(f"/sessions/{sess.id}/exit-question?lang=ar", headers=h).json()["question"] is None
        q = client.get(f"/sessions/{sess.id}/exit-question", headers=h).json()["question"]
        assert q["item_id"] == iid and "answer" not in q["content"] and q["counts_in_mastery"] is False
        r = client.post(f"/sessions/{sess.id}/exit-answer", json={"item_id": iid, "answer": "12"}, headers=h)
        assert r.status_code == 200 and r.json() == {"is_correct": True, "counts_in_mastery": False}
        # hors mesure : aucune réponse de mesure ajoutée, aucune maîtrise modifiée
        assert len(s.execute(select(Response)).scalars().all()) == n_resp
        after = {(a.competency_id, a.ability_elo) for a in s.execute(select(StudentCompetencyAbility)).scalars()}
        assert after == before
        assert s.execute(select(SchoolItemResponse)).scalars().one().is_correct is True
        assert s.get(Item, __import__("uuid").UUID(iid)).n_responses == 1
        # une seule fois ; plus de question ensuite
        assert client.post(f"/sessions/{sess.id}/exit-answer", json={"item_id": iid, "answer": "12"}, headers=h).status_code == 409
        assert client.get(f"/sessions/{sess.id}/exit-question", headers=h).json()["question"] is None
        # la session d'un autre : refusé ; une session en cours : pas encore
        assert client.get(f"/sessions/{sess.id}/exit-question", headers=auth(ids["t4a"])).status_code == 403
        sess.status = "active"; s.commit()
        assert client.get(f"/sessions/{sess.id}/exit-question", headers=h).status_code == 409
    finally:
        teardown()


def test_private_item_of_another_teacher_is_not_served_to_student():
    client, ids, s = build()
    try:
        _create(client, ids, who="t4b")                                   # privé, auteur = enseignant de 4B
        u, sess = _student_session(s, ids)                                # élève de 4A
        assert client.get(f"/sessions/{sess.id}/exit-question", headers=auth(u.id)).json()["question"] is None
        _create(client, ids, who="t4b", share_scope="department")
        assert client.get(f"/sessions/{sess.id}/exit-question", headers=auth(u.id)).json()["question"] is not None
    finally:
        teardown()


def test_promotion_to_review_after_threshold_via_state_machine(monkeypatch):
    client, ids, s = build()
    try:
        monkeypatch.setenv("SCHOOL_ITEM_MIN_RESPONSES", "2")
        iid = __import__("uuid").UUID(_create(client, ids, share_scope="department").json()["id"])
        it = s.get(Item, iid)
        url, h = f"/items/{iid}/transition", auth(ids["sup"])
        # sous le seuil : la machine à états refuse
        assert client.post(url, json={"target": "human_reviewed"}, headers=h).status_code == 400
        # deux réponses de sortie (une juste, une fausse)
        for sid, ok in ((ids["child"], True), (s.execute(select(Student.id).where(Student.external_ref == "4A-01")).scalar_one(), False)):
            s.add(SchoolItemResponse(item_id=it.id, student_id=sid, school_id=ids["a1"], is_correct=ok))
            it.n_responses += 1
        s.commit()
        queue = client.get("/ops/review?source=school", headers=h).json()
        entries = [e for g in queue["groups"] for e in g["items"]]
        entry = next(e for e in entries if e["item_id"] == str(iid))
        assert "promote_school" in entry["actions"]
        # sauts interdits : class_use → active / linguist_validated
        for bad in ("active", "linguist_validated"):
            assert client.post(url, json={"target": bad}, headers=h).status_code == 400
        r = client.post(url, json={"target": "human_reviewed"}, headers=h)
        assert r.status_code == 200
        s.refresh(it)
        assert it.status == ItemStatus.HUMAN_REVIEWED and it.n_responses == 0 and it.calibration_reset_at is not None
        cal = it.provenance["school_calibration"]
        assert cal["n"] == 2 and cal["success_rate"] == 0.5
        assert it.difficulty_elo == cal["difficulty"]                  # p = 0,5 → d = moyenne des répondants
        assert it not in active_pool(s, ids["R4"])                     # pas encore en mesure : cycle normal ensuite
        # un enseignant ne fait pas entrer un item en mesure
        it2 = __import__("uuid").UUID(_create(client, ids).json()["id"])
        assert client.post(f"/items/{it2}/transition", json={"target": "human_reviewed"},
                           headers=auth(ids["t4a"])).status_code == 403
    finally:
        teardown()


def test_erasing_student_removes_exit_answers_and_export_includes_them():
    client, ids, s = build()
    try:
        iid = _create(client, ids).json()["id"]
        u, sess = _student_session(s, ids)
        client.post(f"/sessions/{sess.id}/exit-answer", json={"item_id": iid, "answer": "12"}, headers=auth(u.id))
        exp = client.get(f"/admin/students/{ids['child']}/export", headers=auth(ids["it"])).json()
        assert exp["exit_answers"][0]["item_id"] == iid
        assert client.post(f"/admin/students/{ids['child']}/erase", headers=auth(ids["it"])).status_code == 200
        assert s.execute(select(SchoolItemResponse)).scalars().all() == []
    finally:
        teardown()


def test_builder_checks_follow_the_subject_of_the_skill():
    """F6 : hors maths, Atlas ne recalcule pas la réponse ; un relecteur la vérifiera."""
    from src.items.school_checks import run_checks
    sci = run_checks(stem_en="How many legs does a spider have?", answer="8", answer_format="NUMERIC", subject="SCIENCE")
    keys = {c["key"]: c["status"] for c in sci}
    assert keys.get("answer_reviewer") == "info" and "answer_computed" not in keys
    maths = run_checks(stem_en="What is 1/2 + 1/4?", answer="3/4", answer_format="NUMERIC", subject="MATH")
    assert {c["key"]: c["status"] for c in maths}["answer_computed"] == "ok"
    # une question de sciences qui ressemble à un calcul n'est pas « corrigée » par Atlas
    tricky = run_checks(stem_en="A plant grows 2 cm then 3 cm. Name the process.", answer="growth",
                        answer_format="SHORT", subject="SCIENCE")
    assert not [c for c in tricky if c["status"] == "fail"]


def test_reviewer_activates_school_item_after_arabic():
    """Retours test 4 : le relecteur active un exercice d'école une fois l'arabe validé."""
    from src.items import review_queue
    from src.models.base import ItemOrigin, ItemStatus
    from src.models.item import Item
    it = Item(origin=ItemOrigin.SCHOOL, status=ItemStatus.LINGUIST_VALIDATED, ar_validated=True)
    assert review_queue.reviewer_may_activate(it)
    it.status = ItemStatus.HUMAN_REVIEWED
    assert not review_queue.reviewer_may_activate(it)
    tpl = Item(origin=ItemOrigin.TEMPLATE if hasattr(ItemOrigin, "TEMPLATE") else ItemOrigin.SCHOOL,
               status=ItemStatus.LINGUIST_VALIDATED, ar_validated=False)
    assert not review_queue.reviewer_may_activate(tpl)
