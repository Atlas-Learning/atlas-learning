"""F5 · Import de programmes : réservé au super admin, brouillon validé avant publication,
publication dans le graphe de la matière, questions en `ai_generated` (file de revue), IA
alimentée par le seul document importé (invariant 2)."""
import base64
import json
from pathlib import Path

from sqlalchemy import select

from src.imports import ai as ai_mod
from src.items.review_queue import build_queue
from src.models.audit import AuditLog
from src.models.base import ItemOrigin, ItemStatus, Role
from src.models.competency import Competency, CompetencyPrerequisite
from src.models.item import Item
from src.models.subject import SubjectArea
from src.rbac.authz import UserContext
from tests.phase_d_fixtures import auth, build, teardown

EXAMPLE = Path(__file__).resolve().parents[1] / "data" / "imports" / "example_science_g4.json"


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def _science(s):
    s.add(SubjectArea(code="SCIENCE", name_en="Science", name_ar="العلوم")); s.commit()


def _upload(client, who, data: bytes, filename="example.json", subject="SCIENCE", path="/super/imports"):
    return client.post(path, json={"subject": subject, "filename": filename, "content_b64": _b64(data)},
                       headers=auth(who))


def test_only_super_admin_and_unknown_subject_or_bad_file_refused():
    client, ids, s = build()
    try:
        _science(s)
        data = EXAMPLE.read_bytes()
        for who in ("t4a", "ped", "lead", "it", "ga", "lead_b", "parent"):
            assert _upload(client, ids[who], data).status_code == 403, who
            assert client.get("/super/imports", headers=auth(ids[who])).status_code == 403, who
        assert _upload(client, ids["sup"], data, subject="NOPE").status_code == 400
        assert _upload(client, ids["sup"], b"{oops", filename="x.json").status_code == 400
        assert _upload(client, ids["sup"], b"hello", filename="x.xlsx").status_code == 400
        assert client.post("/super/imports", json={"subject": "SCIENCE", "filename": "x.json", "content_b64": "%%%"},
                           headers=auth(ids["sup"])).status_code == 400
    finally:
        teardown()


def test_draft_then_publish_adds_graph_and_review_items_only():
    client, ids, s = build()
    try:
        _science(s)
        h = auth(ids["sup"])
        r = _upload(client, ids["sup"], EXAMPLE.read_bytes())
        assert r.status_code == 200, r.text
        imp = r.json()
        assert imp["status"] == "draft" and imp["counts"] == {"competencies": 6, "prerequisites": 5, "items": 8}
        assert imp["n_errors"] == 0 and imp["n_warnings"] == 1 and imp["can_publish"]
        # rien dans le graphe avant publication
        assert s.execute(select(Competency).where(Competency.subject == "SCIENCE")).first() is None
        assert [x["id"] for x in client.get("/super/imports", headers=h).json()["imports"]] == [imp["id"]]

        pub = client.post(f"/super/imports/{imp['id']}/publish", headers=h)
        assert pub.status_code == 200, pub.text
        assert pub.json()["status"] == "published" and pub.json()["summary"]["items"] == 8
        comps = s.execute(select(Competency).where(Competency.subject == "SCIENCE")).scalars().all()
        assert len(comps) == 6
        ids_sci = {c.id for c in comps}
        edges = s.execute(select(CompetencyPrerequisite).where(CompetencyPrerequisite.target_id.in_(ids_sci))).scalars().all()
        assert len(edges) == 5
        items = s.execute(select(Item).where(Item.competency_id.in_(ids_sci))).scalars().all()
        assert len(items) == 8
        assert all(i.status == ItemStatus.AI_GENERATED and i.origin == ItemOrigin.IMPORT and not i.ar_validated
                   for i in items)                                      # invariant 6 : aucune question active
        mcq = next(i for i in items if i.content_en["stem"] == "Which of these is a gas?")
        assert mcq.content_ar["answer"] == "البخار" and mcq.provenance["source"] == "file"
        # les questions attendent dans la file de revue, source « import »
        q = build_queue(s, source="import", ctx=UserContext(user_id=ids["sup"], roles=frozenset({Role.SUPER_ADMIN})))
        assert q["counts"]["import"] == 8
        # republier ou modifier un import publié : refusé
        assert client.post(f"/super/imports/{imp['id']}/publish", headers=h).status_code == 409
        assert client.put(f"/super/imports/{imp['id']}", json={"payload": {"competencies": []}}, headers=h).status_code == 409
        # réimporter le même fichier : codes déjà pris → brouillon bloqué
        again = _upload(client, ids["sup"], EXAMPLE.read_bytes()).json()
        assert again["n_errors"] == 6 and not again["can_publish"]
        assert client.post(f"/super/imports/{again['id']}/publish", headers=h).status_code == 409
        assert client.post(f"/super/imports/{again['id']}/discard", headers=h).json()["status"] == "discarded"
        actions = {a for (a,) in s.execute(select(AuditLog.action).where(AuditLog.action.like("super.import_%"))).all()}
        assert {"super.import_create", "super.import_publish", "super.import_discard"} <= actions
    finally:
        teardown()


def test_edit_fixes_errors_and_csv_with_cycle_is_blocked():
    client, ids, s = build()
    try:
        _science(s)
        h = auth(ids["sup"])
        csv = ("code,label_en,label_ar,grade,prerequisites\n"
               "SCI.G5.A,Forces,القوى,5,SCI.G5.B\n"
               "SCI.G5.B,Motion,,5,SCI.G5.A\n").encode()
        d = _upload(client, ids["sup"], csv, filename="prog.csv").json()
        msgs = [i["message"] for i in d["issues"] if i["level"] == "error"]
        assert any("boucle" in m for m in msgs) and any("arabe" in m for m in msgs)
        p = d["payload"]
        p["competencies"][1]["label_ar"] = "الحركة"
        p["prerequisites"] = [e for e in p["prerequisites"] if e["target"] != "SCI.G5.A"]
        fixed = client.put(f"/super/imports/{d['id']}", json={"payload": p}, headers=h).json()
        assert fixed["n_errors"] == 0, fixed["issues"]
        assert client.post(f"/super/imports/{d['id']}/publish", headers=h).status_code == 200
        # une question peut viser une compétence déjà publiée de la même matière, pas une de maths
        more = {"competencies": [], "items": [
            {"competency": "SCI.G5.A", "answer_format": "SHORT", "stem_en": "Name a force.", "answer": "gravity"},
            {"competency": "M.G4.R", "answer_format": "SHORT", "stem_en": "x", "answer": "y"}]}
        d2 = _upload(client, ids["sup"], json.dumps(more).encode()).json()
        errs = [i for i in d2["issues"] if i["level"] == "error"]
        assert len(errs) == 1 and errs[0]["where"] == "items[1]"
    finally:
        teardown()


def test_ai_import_sends_only_the_document_and_needs_a_key():
    client, ids, s = build()
    try:
        _science(s)
        h = auth(ids["sup"])
        doc = b"Grade 4 science: states of matter. Students name solids, liquids and gases."
        assert client.get("/super/imports/capabilities", headers=h).json()["ai_available"] is False
        assert _upload(client, ids["sup"], doc, filename="prog.txt", path="/super/imports/ai").status_code == 503
        out = {"competencies": [{"code": "SCI.G4.MAT.STATES", "label_en": "Name the states of matter",
                                 "label_ar": "تسمية حالات المادة", "grade": 4, "description": ""}],
               "prerequisites": [],
               "items": [{"competency": "SCI.G4.MAT.STATES", "answer_format": "MCQ", "stem_en": "Which is a gas?",
                          "stem_ar": "أيٌّ مما يلي غاز؟", "options": ["Ice", "Steam"], "options_ar": ["الجليد", "البخار"],
                          "answer": "Steam"}]}
        fake = ai_mod.FakeImportClient(json.dumps(out))
        ai_mod.set_client(fake)
        assert _upload(client, ids["sup"], doc, filename="x.xlsx", path="/super/imports/ai").status_code == 422
        r = _upload(client, ids["sup"], doc, filename="prog.txt", path="/super/imports/ai")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["source"] == "ai" and d["ai_model"] == "fake-import-model" and d["can_publish"]
        # invariant 2 : un seul appel, avec la matière et le document — rien d'autre
        (call,) = fake.calls
        assert call["subject_code"] == "SCIENCE" and call["document"]["source"]["data"] == doc.decode()
        sent = json.dumps(call, ensure_ascii=False)
        for secret in ("child", "Adam", "@a1.io", str(ids["child"])):
            assert secret not in sent
        assert client.post(f"/super/imports/{d['id']}/publish", headers=h).status_code == 200
        it = s.execute(select(Item).where(Item.origin == ItemOrigin.IMPORT)).scalar_one()
        assert it.provenance["source"] == "ai" and it.status == ItemStatus.AI_GENERATED
        # sortie illisible de l'IA → 422, aucun brouillon créé
        ai_mod.set_client(ai_mod.FakeImportClient("not json"))
        n = len(client.get("/super/imports", headers=h).json()["imports"])
        assert _upload(client, ids["sup"], doc, filename="prog.txt", path="/super/imports/ai").status_code == 422
        assert len(client.get("/super/imports", headers=h).json()["imports"]) == n
    finally:
        ai_mod.set_client(None)
        teardown()


def test_document_blocks():
    import io
    import zipfile
    pdf = ai_mod.document_block("p.pdf", b"%PDF-1.4 x")
    assert pdf["source"]["type"] == "base64" and pdf["source"]["media_type"] == "application/pdf"
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("word/document.xml", "<w:p><w:r><w:t>Fractions &amp; decimals</w:t></w:r></w:p>")
    assert ai_mod.document_block("p.docx", b.getvalue())["source"]["data"] == "Fractions & decimals"
    schema = ai_mod.output_schema()
    assert schema["additionalProperties"] is False and set(schema["required"]) == {"competencies", "prerequisites", "items"}


def test_every_issue_code_is_translated_in_en_and_ar():
    import re
    root = Path(__file__).resolve().parents[1]
    codes = set(re.findall(r'err\((?:w|"file"|"prerequisites"), "([a-z_]+)"', (root / "src/imports/parse.py").read_text()))
    assert len(codes) >= 20
    i18n = (root / "web/lib/i18n.ts").read_text()
    for c in codes:
        line = re.search(rf'"imp\.issue\.{c}": \{{ en: "([^"]+)", ar: "([^"]+)" \}}', i18n)
        assert line, f"traduction manquante : imp.issue.{c}"
