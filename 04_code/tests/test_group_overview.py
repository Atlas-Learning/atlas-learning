"""Refonte D3 — vue multi-écoles (écran G1).

« Fait quand » : par école, curriculum, niveaux, classes actives, déblocages par élève, causes
communes entre écoles ; comparaison sur le graphe, jamais sur des scores bruts de curriculum.
RBAC : group_admin de l'organisation et super admin seulement (invariant 7). Invariant 4.
"""
import json

from src.models.curriculum import CurriculumFrameworkDef
from src.models.base import FrameworkStatus
from src.models.org import Organization
from tests.phase_d_fixtures import auth, build, teardown

WIN = "since=2026-10-01&until=2026-11-30"


def test_overview_per_school_and_common_causes():
    client, ids, s = build()
    try:
        fw = CurriculumFrameworkDef(key="UK_NC", name_en="National Curriculum (England)", name_ar="المنهج الوطني",
                                    status=FrameworkStatus.PUBLISHED)
        s.add(fw); s.flush()
        s.get(Organization, ids["org_a"]).curriculum_framework_id = fw.id
        s.commit()
        r = client.get(f"/organizations/{ids['org_a']}/overview?{WIN}", headers=auth(ids["ga"]))
        assert r.status_code == 200
        body = r.json()
        assert [x["name"] for x in body["schools"]] == ["A1", "A2"]          # B1 (autre org) absente
        a1, a2 = body["schools"]
        assert a1["curriculum"]["key"] == "UK_NC" and a1["grades"] == [4, 5]
        assert a1["classes_total"] == 4 and a1["classes_active"] == 1 and a1["n_students"] == 18
        assert a1["unlocks"] == 2 and a1["unlocks_per_student"] == round(2 / 18, 2)
        assert a2["unlocks_per_student"] is None                             # aucune boucle bouclée : pas de chiffre
        assert a1["root_causes"][0]["code"] == "M.G4.EQ"
        common = body["common_causes"]
        assert len(common) == 1 and common[0]["root_cause"]["code"] == "M.G4.EQ"
        assert common[0]["n_schools"] == 2 and set(common[0]["school_ids"]) == {str(ids["a1"]), str(ids["a2"])}
        assert body["totals"]["schools"] == 2 and body["totals"]["students"] == 22
        assert a1["teachers"]["total"] == 2 and "mau" in a1["students"]                 # Q18 : MAU / QAU par école
        assert body["totals"]["teachers_active"]["total"] == 3
        # invariant 4 : aucune classe, aucun enseignant
        raw = json.dumps(body)
        for k in ("c4a", "c4b", "c4c", "c4x", "t4a", "t4b", "t4x"):
            assert str(ids[k]) not in raw, k
        assert "mean_ability" not in raw and "classroom_id" not in raw
    finally:
        teardown()


def test_rbac_organization_overview():
    client, ids, _ = build()
    try:
        url = lambda o: f"/organizations/{ids[o]}/overview"
        assert client.get(url("org_a"), headers=auth(ids["ga"])).status_code == 200
        assert client.get(url("org_a"), headers=auth(ids["sup"])).status_code == 200
        assert client.get(url("org_b"), headers=auth(ids["ga"])).status_code == 403     # autre organisation
        for who in ("it", "ped", "lead", "t4a", "parent"):
            assert client.get(url("org_a"), headers=auth(ids[who])).status_code == 403, who
        import uuid
        assert client.get(f"/organizations/{uuid.uuid4()}/overview", headers=auth(ids["sup"])).status_code == 404
    finally:
        teardown()
