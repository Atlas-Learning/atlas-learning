"""Phase I, étape 1 : pièces jointes (figures) des questions — dépôt, lecture, isolation entre
organisations, SVG nettoyé, figures dans les exercices d'école."""
import base64

from src.models.asset import Asset
from src.models.base import Role
from src.models.measurement import Student
from src.models.org import AppUser, Membership
from tests.phase_d_fixtures import auth, build, teardown

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 40).decode()
SVG = base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script>'
                       b'<rect width="10" height="10"/></svg>').decode()


def _student_user(s, ids, key="child"):
    st = s.get(Student, ids[key])
    u = AppUser(email=f"{key}-user@x.io"); s.add(u); s.flush()
    s.add(Membership(user_id=u.id, role=Role.STUDENT, school_id=st.school_id)); st.user_id = u.id
    s.commit()
    return u


def test_upload_read_and_isolation():
    client, ids, s = build()
    try:
        body = {"school_id": str(ids["a1"]), "mime": "image/png", "data_base64": PNG, "filename": "fig.png"}
        assert client.post("/assets", json=body, headers=auth(ids["t4x"])).status_code == 403      # autre école
        assert client.post("/assets", json=body, headers=auth(ids["parent"])).status_code == 403
        r = client.post("/assets", json=body, headers=auth(ids["t4a"]))
        assert r.status_code == 201
        aid = r.json()["asset_id"]
        assert client.post("/assets", json=body, headers=auth(ids["t4b"])).json()["asset_id"] == aid  # dédoublonné
        got = client.get(f"/assets/{aid}", headers=auth(ids["t4b"]))
        assert got.status_code == 200 and got.headers["content-type"] == "image/png"
        assert "sandbox" in got.headers["content-security-policy"]
        kid = _student_user(s, ids)
        assert client.get(f"/assets/{aid}", headers=auth(kid.id)).status_code == 200            # élève de l'organisation
        assert client.get(f"/assets/{aid}", headers=auth(ids["lead_b"])).status_code == 403     # autre organisation
        assert client.post("/assets", json={**body, "mime": "application/pdf"}, headers=auth(ids["t4a"])).status_code == 400
        # figure globale : staff Atlas seulement
        g = {"mime": "image/png", "data_base64": PNG}
        assert client.post("/assets", json=g, headers=auth(ids["t4a"])).status_code == 403
        gid = client.post("/assets", json=g, headers=auth(ids["sup"])).json()["asset_id"]
        assert client.get(f"/assets/{gid}", headers=auth(ids["lead_b"])).status_code == 200
    finally:
        teardown()


def test_svg_is_sanitized():
    client, ids, s = build()
    try:
        r = client.post("/assets", json={"school_id": str(ids["a1"]), "mime": "image/svg+xml", "data_base64": SVG},
                        headers=auth(ids["t4a"]))
        a = s.get(Asset, __import__("uuid").UUID(r.json()["asset_id"]))
        text = a.data.decode()
        assert "<script" not in text and "onload" not in text and "<rect" in text
    finally:
        teardown()


def test_school_item_with_figures():
    client, ids, s = build()
    try:
        aid = client.post("/assets", json={"school_id": str(ids["a1"]), "mime": "image/png", "data_base64": PNG},
                          headers=auth(ids["t4a"])).json()["asset_id"]
        base = {"school_id": str(ids["a1"]), "competency_id": str(ids["R4"]), "answer_format": "MCQ",
                "stem_en": "What fraction of the bar is shaded?", "answer": "3/4", "options": ["3/4", "1/4", "2/3"],
                "stem_ar": "ما الكسر المظلل من الشريط؟", "figure": {"asset_id": aid, "alt": "A bar in 4 parts, 3 shaded"},
                "figure_alt_ar": "شريط من 4 أجزاء، 3 منها مظللة"}
        r = client.post("/school-items", json=base, headers=auth(ids["t4a"]))
        assert r.status_code == 201, r.text
        it = r.json()
        assert it["content_en"]["figure"]["asset_id"] == aid and it["content_ar"]["figure"]["alt"].startswith("شريط")
        # image d'une autre organisation refusée
        other = client.post("/assets", json={"school_id": str(ids["b1"]), "mime": "image/png",
                                             "data_base64": base64.b64encode(b"\x89PNG other").decode()},
                            headers=auth(ids["sup"])).json()["asset_id"]
        bad = client.post("/school-items", json={**base, "figure": {"asset_id": other}}, headers=auth(ids["t4a"]))
        assert bad.status_code == 422
        # une figure SVG inline est nettoyée
        svg = client.post("/school-items", json={**base, "figure": {"svg": '<svg onclick="x()"><circle r="3"/></svg>'}},
                          headers=auth(ids["t4a"])).json()
        assert "onclick" not in svg["content_en"]["figure"]["svg"]
        # retirer la figure
        p = client.patch(f"/school-items/{it['id']}", json={"clear_figure": True}, headers=auth(ids["t4a"])).json()
        assert "figure" not in p["content_en"]
    finally:
        teardown()
