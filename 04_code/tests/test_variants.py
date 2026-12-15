"""Phase I, I7 : variantes d'un exercice de maths de l'enseignant (nombres changés, réponse
recalculée par Atlas, même forme de problème), relues et publiées comme un dépôt."""
import math
import uuid

from src.items import school_checks
from src.items import variants as v
from src.models.item import Item
from tests.phase_d_fixtures import auth, build, teardown

LCM = "What is the least common multiple of 6 and 8?"
BUS = ("Two school buses leave at 8:00. One is back every 4 minutes, the other every 6 minutes. "
       "After how many minutes are they back together for the first time?")


def test_variants_are_correct_by_construction_and_keep_the_shape():
    out = v.make(stem_en=LCM, answer="24", answer_format="MCQ", options=["12", "24", "48", "14"], n=5, seed="s")
    assert len(out) == 5 and len({o["stem_en"] for o in out}) == 5
    for o in out:
        comp = school_checks.compute_answer(o["stem_en"])
        assert school_checks.format_fraction(comp["value"]) == o["answer"]        # juste par construction
        a, b = [int(x) for x in o["stem_en"].rstrip("?").split("of ")[1].split(" and ")]
        assert a != b and a < b and math.gcd(a, b) > 1               # même forme que 6 et 8
        assert o["answer"] in o["options"] and len(o["options"]) == 4
        assert not school_checks.blocking(school_checks.run_checks(stem_en=o["stem_en"], answer=o["answer"],
                                                                   answer_format="MCQ", options=o["options"]))
    # fractions : 1/3 + 1/6 garde un dénominateur multiple de l'autre
    for o in v.make(stem_en="What is 1/3 + 1/6?", answer="1/2", answer_format="NUMERIC", n=3, seed="s"):
        d1, d2 = [int(x.split("/")[1]) for x in o["stem_en"].rstrip("?").split("is ")[1].split(" + ")]
        assert d2 % d1 == 0
    # l'heure ne bouge pas, l'arabe suit la même substitution
    ar = "تغادر حافلتان الساعة 8:00. تعود إحداهما كل 4 دقائق والأخرى كل 6 دقائق."
    for o in v.make(stem_en=BUS, answer="12", answer_format="NUMERIC", stem_ar=ar, n=2, seed="s"):
        assert "8:00" in o["stem_en"] and "8:00" in o["stem_ar"]
        nums_en = [w for w in o["stem_en"].split() if w.isdigit()]
        assert all(n in o["stem_ar"] for n in nums_en)
    # déterministe ; pas de variante si Atlas ne calcule pas la réponse
    assert v.make(stem_en=LCM, answer="24", answer_format="NUMERIC", n=3, seed="s") == \
        v.make(stem_en=LCM, answer="24", answer_format="NUMERIC", n=3, seed="s")
    assert v.make(stem_en="Name the capital", answer="Abu Dhabi", answer_format="SHORT", seed="s") == []


def test_variants_endpoint_builds_a_draft_and_respects_access():
    client, ids, s = build()
    try:
        body = {"school_id": str(ids["a1"]), "competency_id": str(ids["F4"]), "answer_format": "NUMERIC",
                "stem_en": LCM, "answer": "24", "share_scope": "department"}
        iid = client.post("/school-items", json=body, headers=auth(ids["t4a"])).json()["id"]
        r = client.post(f"/school-items/{iid}/variants", json={"n": 4}, headers=auth(ids["t4a"]))
        assert r.status_code == 200, r.text
        imp = r.json()
        # Atlas peut en faire moins que demandé (des nombres qui changeraient le type de problème) ;
        # la graine dépend de l'exercice, donc le nombre varie d'une base à l'autre : jamais plus que demandé
        n = imp["summary"]["total"]
        assert imp["method"] == "variants" and 2 <= n <= 4 and imp["summary"]["ready"] == n
        assert all(e["competency_code"] == "M.G4.FAC" and e["mapping"] == "variants" for e in imp["exercises"])
        pub = client.post(f"/doc-imports/{imp['id']}/publish", json={"share_scope": "private"}, headers=auth(ids["t4a"]))
        assert pub.status_code == 200 and len(pub.json()["created"]) == n
        assert all(s.get(Item, uuid.UUID(x)).competency_id == ids["F4"] for x in pub.json()["created"])
        # collègue de l'école (exercice partagé au département) : peut en faire ; autres : non
        assert client.post(f"/school-items/{iid}/variants", json={}, headers=auth(ids["t4b"])).status_code == 200
        assert client.post(f"/school-items/{iid}/variants", json={}, headers=auth(ids["lead_b"])).status_code == 404
        assert client.post(f"/school-items/{iid}/variants", json={}, headers=auth(ids["t4x"])).status_code == 404
        word = {**body, "stem_en": "Name a shape with three sides", "answer": "triangle", "answer_format": "SHORT"}
        wid = client.post("/school-items", json=word, headers=auth(ids["t4a"])).json()["id"]
        assert client.post(f"/school-items/{wid}/variants", json={}, headers=auth(ids["t4a"])).status_code == 422
    finally:
        teardown()
