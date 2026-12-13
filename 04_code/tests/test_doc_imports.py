"""Phase I, I3 : chaîne de dépôt des enseignants (document → brouillon → exercices de
l'organisation). Rattachement à la carte existante, doublons, contrôles, figures découpées,
réglage IA de l'admin IT, isolation entre écoles et organisations."""
import base64
import io
import json
import uuid

from src.imports import ai
from src.models.asset import Asset
from src.models.base import ItemOrigin, ItemStatus
from src.models.doc_import import DocImport
from src.models.item import Item
from src.models.measurement import School
from tests.phase_d_fixtures import auth, build, teardown

CSV = """stem,options,answer,format,skill
What is 1/2 + 1/4?,3/4|2/6|1/6,3/4,MCQ,M.G4.ADD
Which fraction is equivalent to 1/2?,2/4|1/3|2/3,2/4,MCQ,Equivalent fractions
List the factors of 12 — how many are there?,,6,NUMERIC,
Name the capital city of the country,,Abu Dhabi,SHORT,
What is 1/2 + 1/4?,3/4|2/6|1/6,3/4,MCQ,M.G4.ADD
What is 2/5 + 1/5?,3/5|3/10|1/5,3/10 wrong,MCQ,M.G4.ADD
"""


def _b64(text: str) -> str:
    return base64.b64encode(text.encode("utf-8")).decode()


def _png() -> bytes:
    from PIL import Image
    img = Image.new("RGB", (400, 300), "white")
    for x in range(100, 300):
        for y in range(100, 160):
            img.putpixel((x, y), (30, 58, 138))
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def _create(client, ids, who="t4a", school="a1", filename="sheet.csv", data=None):
    return client.post("/doc-imports", json={"school_id": str(ids[school]), "subject": "MATH", "filename": filename,
                                             "data_base64": data if data is not None else _b64(CSV)},
                       headers=auth(ids[who]))


def test_csv_import_maps_dedups_checks_and_publishes_in_the_organization():
    client, ids, s = build()
    try:
        r = _create(client, ids)
        assert r.status_code == 201, r.text
        imp = r.json()
        ex = imp["exercises"]
        assert imp["method"] == "structured" and len(ex) == 6
        assert ex[0]["competency_code"] == "M.G4.ADD" and ex[0]["mapping"] == "given"
        assert ex[1]["competency_code"] == "M.G4.EQ" and ex[1]["mapping"] == "given"      # libellé
        assert ex[2]["competency_code"] == "M.G4.FAC" and ex[2]["mapping"] == "matched"    # mots de l'énoncé
        assert ex[3]["competency_code"] == "" and ex[3]["publishable_reason"] == "unmapped"  # jamais créée
        assert ex[4]["duplicate_of"] == {"kind": "draft", "key": 0} and not ex[4]["include"]
        assert ex[5]["blocking"] and ex[5]["publishable_reason"] == "checks"
        assert imp["summary"]["ready"] == 3

        # l'enseignant rattache l'exercice non rattaché (à une compétence existante seulement)
        bad = client.patch(f"/doc-imports/{imp['id']}", json={"exercises": [{"key": 3, "competency_code": "NEW.SKILL"}]},
                           headers=auth(ids["t4a"]))
        assert bad.status_code == 400
        ok = client.patch(f"/doc-imports/{imp['id']}", json={"exercises": [
            {"key": 3, "include": False}, {"key": 5, "answer": "3/5"}]}, headers=auth(ids["t4a"]))
        assert ok.status_code == 200 and ok.json()["summary"]["ready"] == 4

        pub = client.post(f"/doc-imports/{imp['id']}/publish", json={"share_scope": "organization"},
                          headers=auth(ids["t4a"]))
        assert pub.status_code == 200, pub.text
        assert len(pub.json()["created"]) == 4
        row = s.get(DocImport, uuid.UUID(imp["id"]))
        s.refresh(row)
        assert row.status == "published" and row.source is None
        it = s.get(Item, uuid.UUID(pub.json()["created"][0]))
        assert it.origin == ItemOrigin.SCHOOL and it.status == ItemStatus.CLASS_USE and it.share_scope == "organization"
        assert it.provenance["created_via"] == "import"
        # partage « organisation » : visible dans l'autre école du groupe, pas dans un autre groupe
        listed = {x["id"] for x in client.get("/school-items", headers=auth(ids["t4x"])).json()["items"]}
        assert str(it.id) in listed
        other = client.get("/school-items", headers=auth(ids["lead_b"])).json()["items"]
        assert str(it.id) not in {x["id"] for x in other}
        # second dépôt du même fichier : tout est signalé en doublon des exercices publiés
        again = _create(client, ids).json()
        assert again["exercises"][0]["duplicate_of"]["kind"] == "item"
        assert client.post(f"/doc-imports/{imp['id']}/publish", json={}, headers=auth(ids["t4a"])).status_code == 409
    finally:
        teardown()


def test_access_is_limited_to_the_uploader_and_the_school():
    client, ids, s = build()
    try:
        imp = _create(client, ids).json()
        assert _create(client, ids, who="t4x").status_code == 403          # autre école, même groupe
        assert _create(client, ids, who="lead_b").status_code == 403       # autre organisation
        assert _create(client, ids, who="parent").status_code == 403
        for who in ("t4x", "t4b", "lead_b"):
            assert client.get(f"/doc-imports/{imp['id']}", headers=auth(ids[who])).status_code == 404
            assert client.patch(f"/doc-imports/{imp['id']}", json={"exercises": []},
                                headers=auth(ids[who])).status_code == 404
            assert client.post(f"/doc-imports/{imp['id']}/publish", json={},
                               headers=auth(ids[who])).status_code == 404
        assert imp["id"] not in {x["id"] for x in client.get("/doc-imports", headers=auth(ids["t4b"])).json()["imports"]}
        assert client.get(f"/doc-imports/capabilities?school_id={ids['a1']}", headers=auth(ids["t4x"])).status_code == 403
        assert client.get(f"/doc-imports/{imp['id']}", headers=auth(ids["sup"])).status_code == 200
        assert _create(client, ids, filename="virus.exe").status_code == 400
        assert client.delete(f"/doc-imports/{imp['id']}", headers=auth(ids["t4a"])).status_code == 204
        assert client.post(f"/doc-imports/{imp['id']}/publish", json={}, headers=auth(ids["t4a"])).status_code == 409
    finally:
        teardown()


def test_photo_goes_through_ai_only_when_it_admin_allows_and_figures_are_cropped():
    client, ids, s = build()
    png = base64.b64encode(_png()).decode()
    fake = ai.FakeImportClient(json.dumps({"exercises": [
        {"stem_en": "What fraction of the bar is shaded?", "stem_ar": "ما الكسر المظلل من الشريط؟",
         "options": ["1/2", "1/4", "3/4"], "options_ar": ["1/2", "1/4", "3/4"], "answer": "1/2",
         "answer_format": "MCQ", "competency_code": "M.G4.EQ", "source_language": "ar", "page": 0,
         "figure_box": [0.2, 0.3, 0.6, 0.25], "figure_alt_en": "A bar, half shaded", "figure_alt_ar": "شريط نصفه مظلل"},
        {"stem_en": "What is 3 x 4?", "stem_ar": "ما ناتج 3 × 4؟", "options": [], "options_ar": [], "answer": "12",
         "answer_format": "NUMERIC", "competency_code": "INVENTED.CODE", "source_language": "en", "page": 2,
         "figure_box": [], "figure_alt_en": "", "figure_alt_ar": ""},
    ]}))
    ai.set_client(fake)
    try:
        caps = client.get(f"/doc-imports/capabilities?school_id={ids['a1']}", headers=auth(ids["t4a"])).json()
        assert caps["ai"] is False and caps["ai_reason"] == "disabled_by_it"
        r = _create(client, ids, filename="page.png", data=png)
        assert r.status_code == 409 and not fake.calls
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        r = _create(client, ids, filename="page.png", data=png)
        assert r.status_code == 201, r.text
        sent = fake.calls[0]["content"]
        assert sent[0]["type"] == "image" and "M.G4.EQ" in sent[1]["text"]
        assert "4A-" not in json.dumps(sent)                         # aucune donnée d'élève n'est envoyée
        ex = r.json()["exercises"]
        assert ex[0]["figure"]["asset_id"] and ex[0]["mapping"] == "proposed"
        a = s.get(Asset, uuid.UUID(ex[0]["figure"]["asset_id"]))
        assert a.organization_id == ids["org_a"] and a.mime == "image/png"
        assert ex[1]["competency_code"] in ("", "M.G3.R")             # code inventé refusé
        src_ok = client.get(f"/doc-imports/{r.json()['id']}/source", headers=auth(ids["t4a"]))
        assert src_ok.status_code == 200 and src_ok.headers["content-type"] == "image/png"
        assert client.get(f"/doc-imports/{r.json()['id']}/source", headers=auth(ids["t4x"])).status_code == 404
        first = ex[0]["figure"]["asset_id"]
        moved = client.patch(f"/doc-imports/{r.json()['id']}", json={"exercises": [
            {"key": 0, "figure_box": [0.1, 0.1, 0.8, 0.8]}, {"key": 1, "competency_code": "M.G3.R"}]},
            headers=auth(ids["t4a"])).json()
        assert moved["exercises"][0]["figure"]["asset_id"] != first   # recadré dans l'original
        pub = client.post(f"/doc-imports/{r.json()['id']}/publish", json={"share_scope": "private"},
                          headers=auth(ids["t4a"])).json()
        it = s.get(Item, uuid.UUID(pub["created"][0]))
        assert it.content_en["figure"]["asset_id"] and it.content_ar["figure"]["alt"] == "شريط نصفه مظلل"
        assert it.share_scope == "private"
        assert client.get(f"/doc-imports/{r.json()['id']}/source", headers=auth(ids["t4a"])).status_code == 404
    finally:
        ai.set_client(None)
        teardown()


def _two_page_pdf() -> bytes:
    """PDF de deux pages ; un rectangle bleu au milieu de la page 2 (la figure)."""
    from PIL import Image, ImageDraw
    p1 = Image.new("RGB", (600, 800), "white")
    p2 = Image.new("RGB", (600, 800), "white")
    ImageDraw.Draw(p2).rectangle([150, 300, 450, 500], fill=(30, 58, 138))
    out = io.BytesIO()
    p1.save(out, format="PDF", save_all=True, append_images=[p2])
    return out.getvalue()


def test_pdf_figures_are_cropped_from_the_right_page():
    from PIL import Image
    client, ids, s = build()
    pdf = base64.b64encode(_two_page_pdf()).decode()
    fake = ai.FakeImportClient(json.dumps({"exercises": [
        {"stem_en": "What fraction of the shape is shaded?", "stem_ar": "ما الكسر المظلل من الشكل؟",
         "options": ["1", "1/2", "1/4"], "options_ar": ["1", "1/2", "1/4"], "answer": "1",
         "answer_format": "MCQ", "competency_code": "M.G4.EQ", "source_language": "en", "page": 2,
         "figure_box": [0.25, 0.375, 0.5, 0.25], "figure_alt_en": "A blue rectangle", "figure_alt_ar": "مستطيل أزرق"},
    ]}))
    ai.set_client(fake)
    try:
        s.get(School, ids["a1"]).ai_import_enabled = True
        s.commit()
        r = _create(client, ids, filename="worksheet.pdf", data=pdf)
        assert r.status_code == 201, r.text
        imp = r.json()
        assert imp["can_recrop"] and imp["source_pages"] == 2
        ex = imp["exercises"][0]
        assert ex["figure"]["asset_id"]
        png = s.get(Asset, uuid.UUID(ex["figure"]["asset_id"])).data
        img = Image.open(io.BytesIO(png)).convert("RGB")
        w, h = img.size
        assert img.getpixel((w // 2, h // 2))[2] > 100 and img.getpixel((w // 2, h // 2))[0] < 80   # bleu : page 2
        # aperçu de page pour le recadrage
        pg = client.get(f"/doc-imports/{imp['id']}/source?page=2", headers=auth(ids["t4a"]))
        assert pg.status_code == 200 and pg.headers["content-type"] == "image/png"
        # page 1 (blanche) : la figure redécoupée n'est plus bleue
        moved = client.patch(f"/doc-imports/{imp['id']}", json={"exercises": [{"key": 0, "page": 1}]},
                             headers=auth(ids["t4a"])).json()
        png1 = s.get(Asset, uuid.UUID(moved["exercises"][0]["figure"]["asset_id"])).data
        px = Image.open(io.BytesIO(png1)).convert("RGB").getpixel((5, 5))
        assert px[0] > 200 and px[2] > 200
        pub = client.post(f"/doc-imports/{imp['id']}/publish", json={"share_scope": "private"}, headers=auth(ids["t4a"]))
        assert pub.status_code == 200
        assert client.get(f"/doc-imports/{imp['id']}/source?page=1", headers=auth(ids["t4a"])).status_code == 404
    finally:
        ai.set_client(None)
        teardown()
