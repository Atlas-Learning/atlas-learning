"""Tests de contrat d'API (docs/architecture/03-migration-plan.md, étape 0).

Le front (`web/lib/types.ts`) consomme des payloads construits en dicts libres dans
`src/api/app.py` et les `*_service.py`. Aucun schéma de sortie ne les fige : une refonte
interne (découpage en routers, journal d'événements, isolation du core) peut casser un écran
sans qu'un test rougisse. Ici, la FORME de chaque payload (clés et types, pas les valeurs) est
figée dans `tests/contracts/<nom>.json`, sur la base de démo réduite (`demo/seed_demo_school.py`,
2 semaines, 8 élèves — déterministe, seed 42).

Règle : un champ peut être AJOUTÉ (le snapshot est à régénérer, et la différence est visible en
revue) ; un champ ne disparaît ni ne change de type sans décision explicite. Dans un snapshot,
`?clé` = clé optionnelle (absente chez certains éléments du jeu de démo) ; `*` = tableau associatif
indexé par des codes de compétence ; `number` couvre int et float ; `null` est compatible avec tout.
La base de démo n'est pas identique d'une exécution à l'autre (ordre d'itération sur des UUID dans
la sélection, voir docs/architecture/01-audit.md §6) : la comparaison tolère donc une clé optionnelle
absente ou une liste vide, jamais une clé en moins, en plus, ou retypée.

Régénérer après un changement voulu :  UPDATE_CONTRACTS=1 .venv/bin/python -m pytest tests/test_api_contracts.py

Même module : le test de l'invariant 4 de CLAUDE.md (aucun résultat agrégé par enseignant pour
`ped_admin` / `group_admin`), qui partage la base de démo.
"""
import json
import os
import sys
import tempfile
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "tests" / "contracts"
UPDATE = os.environ.get("UPDATE_CONTRACTS") == "1"


# --- forme d'un payload --------------------------------------------------------------------
#
# Une forme décrit la STRUCTURE : clés et types. Elle ignore volontairement ce qui dépend des
# données de la base de démo (identifiants, ordre des listes, un champ nul chez un élève et non
# chez un autre, un entier là où un flottant est possible) : `null` est compatible avec tout type,
# `int` et `float` sont un même `number`, et un dict dont toutes les clés sont des codes de
# compétence (`MATH.G4.NF.…`) est un tableau associatif, décrit par la forme commune de ses
# valeurs sous la clé `*`. Ainsi deux bases de démo différentes donnent la même forme.

import re

_CODE_KEY = re.compile(r"^[A-Z][A-Z0-9_.]+$")


def _scalar(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "bool"
    if isinstance(v, (int, float)):
        return "number"
    return "str"


def _key(k: str) -> str:
    return k[1:] if k.startswith("?") else k


def _merge_dicts(a: dict, b: dict) -> dict:
    """Clé présente des deux côtés : forme fusionnée ; d'un seul côté : OPTIONNELLE (`?clé`)."""
    ak = {_key(k): (k, v) for k, v in a.items()}
    bk = {_key(k): (k, v) for k, v in b.items()}
    out = {}
    for name in sorted(set(ak) | set(bk)):
        if name in ak and name in bk:
            (ka, va), (kb, vb) = ak[name], bk[name]
            optional = ka.startswith("?") or kb.startswith("?")
            out[("?" if optional else "") + name] = _merge(va, vb)
        else:
            out["?" + name] = (ak.get(name) or bk.get(name))[1]
    return out


def _merge(a, b):
    """Union commutative et associative de deux formes."""
    if a == b:
        return a
    if a == "null":
        return b
    if b == "null":
        return a
    if isinstance(a, str) and isinstance(b, str):
        return "|".join(sorted(set(a.split("|")) | set(b.split("|"))))
    if isinstance(a, dict) and isinstance(b, dict):
        return _merge_dicts(a, b)
    if isinstance(a, list) and isinstance(b, list):
        if not a or not b:
            return a or b
        return [_merge(a[0], b[0])]
    # types incompatibles (scalaire vs objet, objet vs liste) : union explicite, canonique
    return {"__union__": sorted([json.dumps(a, sort_keys=True), json.dumps(b, sort_keys=True)])}


def shape(v):
    if isinstance(v, dict):
        if len(v) >= 2 and all(isinstance(k, str) and _CODE_KEY.match(k) for k in v):
            merged = None
            for x in v.values():
                merged = shape(x) if merged is None else _merge(merged, shape(x))
            return {"*": merged}
        return {k: shape(x) for k, x in sorted(v.items())}
    if isinstance(v, list):
        out = []
        for x in v:
            out = [shape(x)] if not out else [_merge(out[0], shape(x))]
        return out
    return _scalar(v)


def incompatibilities(expected, got, path="$"):
    """Écarts qui cassent le contrat : clé requise absente, clé nouvelle, type nouveau, structure
    nouvelle. Ne SONT PAS des écarts : une clé optionnelle absente, une valeur nulle, une liste
    vide (ce sont des variations de données, pas de contrat)."""
    if got == "null" or expected == "null" or expected == got:
        return []   # `null` : type inconnu d'un côté → compatible (donnée absente dans ce jeu de démo)
    if isinstance(expected, str) and isinstance(got, str):
        extra = set(got.split("|")) - set(expected.split("|"))
        return [f"{path} : type(s) nouveau(x) {sorted(extra)} (attendu {expected})"] if extra else []
    if isinstance(expected, dict) and isinstance(got, dict):
        if "__union__" in expected or "__union__" in got:
            return [] if expected == got else [f"{path} : union modifiée"]
        ek = {_key(k): (k, v) for k, v in expected.items()}
        gk = {_key(k): (k, v) for k, v in got.items()}
        errs = []
        for name, (k, v) in ek.items():
            if not k.startswith("?") and name not in gk:
                errs.append(f"{path}/{name} : clé requise absente")
        for name, (k, v) in gk.items():
            if name not in ek:
                errs.append(f"{path}/{name} : clé nouvelle (ajout voulu ? régénérer le snapshot)")
            else:
                errs += incompatibilities(ek[name][1], v, f"{path}/{name}")
        return errs
    if isinstance(expected, list) and isinstance(got, list):
        if not got:
            return []
        if not expected:
            return []   # liste vide dans le snapshot : structure inconnue, comme `null`
        return incompatibilities(expected[0], got[0], f"{path}[]")
    return [f"{path} : structure différente (attendu {json.dumps(expected)[:80]}, obtenu {json.dumps(got)[:80]})"]


# --- base de démo partagée (module) ----------------------------------------------------------

@pytest.fixture(scope="module")
def demo():
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False); tmp.close()
    url = f"sqlite:///{tmp.name}"
    previous = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = url
    try:
        cfg = Config(str(ROOT / "alembic.ini")); cfg.set_main_option("script_location", str(ROOT / "alembic"))
        command.upgrade(cfg, "head")
        from scripts.seed_referentiel import load_referentiel, seed
        from src.db import SessionLocal, make_engine
        engine = make_engine(url)
        with SessionLocal(bind=engine) as s:
            seed(s, load_referentiel()); s.commit()
        from demo.seed_demo_school import ACCOUNTS, main
        summary = main(["--weeks", "2", "--students", "8", "--quiet"])

        from src.api.app import app, get_db
        from src.models.base import CheckInKind, PlanStatus
        from src.models.checkin import CheckIn
        from src.models.lesson import MiniLesson
        from src.models.measurement import Student
        from src.models.org import AppUser
        from src.models.plan import PlanAction, WeeklyPlan
        from src.rbac.auth import make_token

        with SessionLocal(bind=engine) as s:
            def tok(email):
                u = s.execute(select(AppUser).where(AppUser.email == email)).scalar_one()
                return make_token(str(u.id)), u.id
            classroom_id = uuid.UUID(summary["classroom_id"])
            plan = s.execute(select(WeeklyPlan).where(WeeklyPlan.classroom_id == classroom_id,
                                                      WeeklyPlan.status == PlanStatus.ACTIVE)
                             .order_by(WeeklyPlan.week_start.desc())).scalars().first()
            action = s.execute(select(PlanAction).where(PlanAction.plan_id == plan.id)
                               .order_by(PlanAction.rank)).scalars().first()
            # action faite la plus riche en états de preuve (unlocked / unchanged / not_rechecked),
            # pour que le snapshot voie le plus de clés (certaines sont optionnelles selon l'état).
            from src.models.base import ProofOutcome
            from src.models.plan import Proof
            richness = {}
            for pr in s.execute(select(Proof).where(Proof.school_id == uuid.UUID(summary["school_id"]))).scalars():
                richness.setdefault(pr.action_id, set()).add(pr.outcome)
            done_action = None
            if richness:
                best = max(richness, key=lambda aid: (len(richness[aid]), str(aid)))
                done_action = s.get(PlanAction, best)
            # élève du snapshot : un élève DE L'ÉCOLE DE L'ENSEIGNANT (sinon 403) qui a au moins un
            # déblocage prouvé, pour que `/unlocks` ne soit pas une liste vide.
            unlocked = s.execute(select(Proof).where(Proof.outcome == ProofOutcome.UNLOCKED,
                                                     Proof.school_id == uuid.UUID(summary["school_id"]))
                                 .order_by(Proof.computed_at)).scalars().first()
            full_checkin = s.execute(select(CheckIn).where(CheckIn.classroom_id == classroom_id,
                                                           CheckIn.kind == CheckInKind.FULL)).scalars().first()
            lesson = s.execute(select(MiniLesson)).scalars().first()
            # élève du snapshot : un élève qui a au moins un déblocage prouvé (sinon le premier)
            if unlocked is not None:
                student = s.get(Student, unlocked.student_id)
            else:
                student_user = s.execute(select(AppUser).where(AppUser.email == "eleve01@demo.atlas")).scalar_one()
                student = s.execute(select(Student).where(Student.user_id == student_user.id)).scalar_one()
            student_user = s.get(AppUser, student.user_id)
            teacher_tok, teacher_id = tok(ACCOUNTS["teacher"])
            ids = dict(
                organization_id=summary["organization_id"], school_id=summary["school_id"],
                classroom_id=str(classroom_id), plan_week=plan.week_start.isoformat(),
                action_id=str(action.id), done_action_id=str(done_action.id) if done_action else None,
                checkin_id=str(full_checkin.id), lesson_id=str(lesson.id), student_id=str(student.id),
                teacher=teacher_tok, teacher_id=str(teacher_id), teacher_email=ACCOUNTS["teacher"],
                teacher2_email=ACCOUNTS["teacher2"],
                ped=tok(ACCOUNTS["ped"])[0], group=tok(ACCOUNTS["group"])[0],
                student=make_token(str(student_user.id)), parent=tok(ACCOUNTS["parent"])[0],
            )
        app.dependency_overrides[get_db] = lambda: Session(bind=engine)
        yield TestClient(app), ids, engine
        app.dependency_overrides.clear()
        engine.dispose()
    finally:
        if previous is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous
        os.unlink(tmp.name)


def _h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _check(name: str, payload):
    """Compare la forme du payload au snapshot ; UPDATE_CONTRACTS=1 le (ré)écrit."""
    got = shape(payload)
    path = CONTRACTS / f"{name}.json"
    if UPDATE or not path.exists():
        if not UPDATE:
            pytest.fail(f"snapshot manquant : {path.name} — générer avec UPDATE_CONTRACTS=1")
        if path.exists():
            # Régénération : on ENRICHIT le snapshot existant (un champ nul ou absent dans ce jeu
            # de démo garde le type vu précédemment) ; une suppression voulue se fait à la main.
            got = _merge(json.loads(path.read_text(encoding="utf-8")), got)
        path.write_text(json.dumps(got, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
        return
    expected = json.loads(path.read_text(encoding="utf-8"))
    errors = incompatibilities(expected, got)
    assert not errors, (
        f"contrat {name} rompu. Si le changement est voulu, régénérer le snapshot avec "
        f"UPDATE_CONTRACTS=1 et relire le diff de tests/contracts/{name}.json.\n- " + "\n- ".join(errors))


def _get(client, tok, path):
    r = client.get(path, headers=_h(tok))
    assert r.status_code == 200, (path, r.status_code, r.text[:300])
    return r.json()


# --- contrats : enseignant ---------------------------------------------------------------------

def test_contract_me(demo):
    client, ids, _ = demo
    _check("me_teacher", _get(client, ids["teacher"], "/me"))


@pytest.mark.parametrize("name,path", [
    ("classroom_gaps", "/classrooms/{classroom_id}/gaps"),
    ("classroom_students", "/classrooms/{classroom_id}/students"),
    ("classroom_digest", "/classrooms/{classroom_id}/digest"),
    ("classroom_matrix", "/classrooms/{classroom_id}/matrix"),
    ("classroom_plan", "/classrooms/{classroom_id}/plan?week={plan_week}"),
    ("classroom_proofs", "/classrooms/{classroom_id}/proofs"),
    ("classroom_checkins", "/classrooms/{classroom_id}/checkins"),
    ("student_profile", "/students/{student_id}/profile"),
    ("student_trajectory", "/students/{student_id}/trajectory"),
    ("student_unlocks", "/students/{student_id}/unlocks"),
    ("plan_action", "/plan-actions/{action_id}"),
    ("checkin", "/checkins/{checkin_id}"),
    ("checkin_progress", "/checkins/{checkin_id}/progress"),
    ("lesson", "/lessons/{lesson_id}"),
    ("competencies", "/competencies"),
])
def test_contract_teacher_reads(demo, name, path):
    client, ids, _ = demo
    _check(name, _get(client, ids["teacher"], path.format(**ids)))


def test_contract_student_tutor(demo):
    client, ids, _ = demo
    profile = _get(client, ids["teacher"], f"/students/{ids['student_id']}/profile")
    gaps = [d["gap"] for d in profile["diagnoses"]] or [c["code"] for c in profile["competencies"]]
    _check("student_tutor", _get(client, ids["teacher"],
                                 f"/students/{ids['student_id']}/tutor?competency_code={gaps[0]}"))


def test_contract_plan_action_proof(demo):
    client, ids, _ = demo
    if not ids["done_action_id"]:
        pytest.skip("aucune action faite dans la démo réduite")
    _check("plan_action_proof", _get(client, ids["teacher"], f"/plan-actions/{ids['done_action_id']}/proof"))


# --- contrats : direction ----------------------------------------------------------------------

@pytest.mark.parametrize("name,path", [
    ("school_overview", "/schools/{school_id}/overview"),
    ("school_proof", "/schools/{school_id}/proof"),
])
def test_contract_school_reads(demo, name, path):
    client, ids, _ = demo
    _check(name, _get(client, ids["ped"], path.format(**ids)))


# --- contrats : élève (session) ------------------------------------------------------------------

def test_contract_student_session(demo):
    client, ids, _ = demo
    r = client.post("/sessions", json={"student_id": ids["student_id"], "locale": "en"}, headers=_h(ids["student"]))
    assert r.status_code == 200, r.text
    _check("session_start", r.json())
    sid = r.json()["session_id"]
    nxt = _get(client, ids["student"], f"/sessions/{sid}/next-item")
    assert nxt["done"] is False
    _check("session_next_item", nxt)
    option = nxt["content_en"]["options"][0]
    r = client.post(f"/sessions/{sid}/responses",
                    json={"item_id": nxt["item_id"], "selected": option, "lang": "en"}, headers=_h(ids["student"]))
    assert r.status_code == 200, r.text
    _check("session_response", r.json())


# --- invariant 4 (CLAUDE.md) : aucun résultat agrégé par enseignant --------------------------------

def _walk(v):
    if isinstance(v, dict):
        for k, x in v.items():
            yield k, x
            yield from _walk(x)
    elif isinstance(v, list):
        for x in v:
            yield from _walk(x)


@pytest.mark.parametrize("role", ["ped", "group"])
@pytest.mark.parametrize("path", ["/schools/{school_id}/overview", "/schools/{school_id}/proof"])
def test_invariant4_no_per_teacher_results(demo, role, path):
    """Un agrégat accessible à la direction ou au groupe scolaire ne contient ni clé « teacher »,
    ni identifiant, ni email d'enseignant. L'usage par classe reste permis ; les résultats par
    enseignant, jamais (CLAUDE.md, invariant 4)."""
    client, ids, _ = demo
    payload = _get(client, ids[role], path.format(**ids))
    text = json.dumps(payload, ensure_ascii=False)
    assert ids["teacher_id"] not in text
    assert ids["teacher_email"] not in text and ids["teacher2_email"] not in text
    keys = {k.lower() for k, _ in _walk(payload)}
    assert not any("teacher" in k for k in keys), sorted(k for k in keys if "teacher" in k)
