"""Retours du test des 11 rôles (2026-12) — lot B : annuler « taught », files de revue cohérentes."""
import uuid

from sqlalchemy import select

from src.items import review_queue
from src.models.base import AnswerFormat, CheckInStatus, ItemOrigin, ItemStatus, PlanActionStatus
from src.models.checkin import CheckIn
from src.models.item import Item
from src.models.plan import PlanAction
from tests.phase_d_fixtures import auth, build, teardown


def test_undo_taught_until_the_recheck_starts():
    client, ids, s = build()
    try:
        from src.models.plan import WeeklyPlan
        a = s.execute(select(PlanAction).join(WeeklyPlan, WeeklyPlan.id == PlanAction.plan_id)
                      .where(WeeklyPlan.classroom_id == ids["c4b"], PlanAction.status == PlanActionStatus.PROPOSED)
                      ).scalars().first()
        h = auth(ids["t4b"])
        r = client.post(f"/plan-actions/{a.id}/done", headers=h)
        assert r.status_code == 200
        recheck = r.json()["recheck"]["id"]
        assert client.post(f"/plan-actions/{a.id}/undo-done", headers=auth(ids["t4a"])).status_code == 403
        u = client.post(f"/plan-actions/{a.id}/undo-done", headers=h)
        assert u.status_code == 200 and u.json()["status"] == "proposed"
        assert s.get(CheckIn, uuid.UUID(recheck)) is None
        # refaire puis démarrer le re-check : l'annulation n'est plus possible
        r = client.post(f"/plan-actions/{a.id}/done", headers=h)
        ci = s.get(CheckIn, uuid.UUID(r.json()["recheck"]["id"]))
        ci.status = CheckInStatus.OPEN; s.commit()
        assert client.post(f"/plan-actions/{a.id}/undo-done", headers=h).status_code == 409
    finally:
        teardown()


def test_only_me_items_never_reach_atlas_queues():
    client, ids, s = build()
    try:
        base = dict(competency_id=ids["R4"], content_en={"stem": "q?", "options": ["1", "2"], "answer": "1"},
                    answer_format=AnswerFormat.MCQ, difficulty_prior=1500.0, origin=ItemOrigin.SCHOOL,
                    owner_school_id=ids["a1"], ar_validated=False, n_responses=100)
        private = Item(status=ItemStatus.CLASS_USE, share_scope="private", **base)
        shared = Item(status=ItemStatus.CLASS_USE, share_scope="department", **base)
        draft_ai = Item(status=ItemStatus.AI_GENERATED, **{**base, "origin": ItemOrigin.IMPORT})
        reviewed = Item(status=ItemStatus.HUMAN_REVIEWED, **{**base, "origin": ItemOrigin.IMPORT})
        s.add_all([private, shared, draft_ai, reviewed]); s.commit()
        assert review_queue.item_sources(private, []) == []
        assert "school" in review_queue.item_sources(shared, [])
        # une seule définition de « arabe à valider » : relu, pas brouillon ni exercice en classe
        assert not review_queue.needs_arabic(private) and not review_queue.needs_arabic(draft_ai)
        assert review_queue.needs_arabic(reviewed)
        q = client.get("/linguist/queue", headers=auth(ids["sup"])).json()
        ids_q = {x["item_id"] for x in q["items"]}
        assert str(reviewed.id) in ids_q and str(private.id) not in ids_q and str(draft_ai.id) not in ids_q
        rq = client.get("/ops/review?source=arabic", headers=auth(ids["sup"])).json()
        assert rq["counts"]["arabic"] == len([i for i in q["items"]])
    finally:
        teardown()
