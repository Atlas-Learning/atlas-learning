# 03 — Plan de migration

Unité d'effort : **j** = une journée de fondateur pilotant Claude Code, tests inclus. Ordres de grandeur, pas des engagements.
Point de départ : la branche de refonte (01). Contrainte transverse : **la démo (`make demo-reset`, parcours E1 → E4, S1 → S3) reste fonctionnelle à la fin de chaque étape**. Les payloads consommés par `web/lib/types.ts` ne changent pas (ajouts seulement).

Ce plan **ne remplace pas** `docs/refonte/04-plan.md` : les phases D (département, direction, groupe, famille, IT) et E (exercise builder) de la refonte restent valables. Il s'intercale pour poser les fondations du brief (journal, immuabilité, frontières, API, MCP, exports) avant d'empiler d'autres écrans.

---

## 0. Vue d'ensemble

| # | Étape | Effort | Dépend de | Livrable visible |
|---|---|---|---|---|
| 0 | Filet de sécurité | 1,5 j | — | Fusion dans `main`, tests de contrat, docs réalignées, Q10 (fait) |
| 1 | Découpage de l'API en routers, schémas de sortie, `/v1` | 3 j | 0 | Même API, OpenAPI lisible, zéro régression |
| 2 | Journal d'événements + rejeu | 4 j | 1 | `assessment_event`, `rebuild_projection`, test « rejeu == vécu » |
| 3 | Immuabilité des items publiés | 1 j | 2 | `published_at`, édition refusée, réhabilitation D16 |
| 4 | Graphe comme données | 2,5 j | 1 | `competency_set`, arêtes historisées, import nœuds/arêtes par l'API |
| 5 | Isolation du `core/` et test de frontières | 3 j | 2, 3 | `core/` sans SQLAlchemy ni LLM, import-linter en CI |
| 6 | Atelier : file de tâches pour le LLM hors gabarit | 2 j | 3 | `POST /admin/arabic/{id}/propose` asynchrone, worker minimal |
| 7 | Exports complets + rapport parent v1 | 4 j | 2 | Export élève/école complet, PDF parent déterministe |
| 8 | Serveur MCP lecture seule | 3 j | 1, 5 | 8 outils, OAuth Keycloak |
| 9 | Modèle d'abonnement | 1 j | — | Tables + migration, aucune UI |
| | **Total** | **≈ 25 j** | | |

Ordre critique : 0 → 1 → 2 → 3 → 5. Parallélisables : 4 et 9 après 1 ; 6 après 3 ; 7 et 8 après 2.
La phase D de la refonte (D1 à D6) peut s'intercaler après l'étape 1 ; la phase E (items d'école) après l'étape 3 et la décision Q7.

---

## Étape 0 — Filet de sécurité (1,5 j) — ✅ livrée le 2026-12-06

- ✅ **Fusion dans `main`** (D15, Q16).
- ✅ Tests de **contrat d'API** : `tests/test_api_contracts.py`, 23 snapshots de forme (clés et types) dans `tests/contracts/`, sur la base de démo réduite (2 semaines, 8 élèves, déterministe). Couvre `/me`, `/classrooms/{id}/{gaps,students,digest,matrix,plan,proofs,checkins}`, `/students/{id}/{profile,trajectory,tutor,unlocks}`, `/plan-actions/{id}` (+ `proof`), `/checkins/{id}` (+ `progress`), `/schools/{id}/{overview,proof}`, `/sessions` (démarrage, item suivant, réponse), `/competencies`, `/lessons/{id}`. Un champ ajouté demande une régénération explicite (`UPDATE_CONTRACTS=1`) visible en revue ; un champ retiré ou retypé fait échouer la CI.
- ✅ Q10 (`tests/test_linguist_flag_quarantine.py`).
- ✅ Test explicite de l'**invariant 4** (aucun résultat par enseignant pour `ped_admin` / `group_admin`) sur `/schools/{id}/overview` et `/schools/{id}/proof` (même module).
- ✅ Docs : `web/README.md` (SSO-only, `/dev/login`, comptes de la démo), README racine (compteur, `make demo-reset`, `docs/`), `scripts/provision_demo.py` marqué legacy, `CLAUDE.md` (CI, contrats, `docs/architecture/`).
- ✅ CI en Python 3.12 (Q8) ; syntaxe 3.9 conservée jusqu'à l'étape 5.

Résultat : 595 tests verts, 1 skip. Démo : inchangée.

## Étape 1 — Découpage de l'API (3 j)

- `api/app.py` (2 615 l.) → `api/routers/{auth,onboarding,admin,roles,rostering,compliance,sessions,checkins,plans,lessons,mastery,catalog,workshop,linguist}.py` + `api/schemas/*.py` (`response_model` Pydantic sur chaque route).
- Montage double : routes actuelles inchangées **et** alias `/v1/...`. Front, `next.config.mjs`, Caddy : rien à changer.
- Tags et `operation_id` stables (base des clients MCP et front).
- `views_service.py` scindé : requêtes (store) / règles (mastery) / wording curriculaire (catalog, tables fermées conservées).

Tests ajoutés : contrats de l'étape 0 sur les deux préfixes ; OpenAPI généré sans erreur. Risque : régression de payload, couverte par l'étape 0.

---

## Étape 2 — Journal d'événements et rejeu (4 j)

1. Migration `0032_assessment_event` : table (02 §3.1), `REVOKE UPDATE, DELETE` au rôle applicatif sur Postgres (trigger de refus sur SQLite).
2. **Backfill** depuis `response` ordonné par `(created_at, id)` : un `response.submitted` par ligne (`selected`, `language`, `response_time_ms` dans le payload), `engine_params_version = "v1-2026-07"`, `graph_version = "fractions-v1"`. `session.started` / `session.ended` depuis `assessment_session` ; `checkin.opened` / `checkin.closed` depuis `checkin`.
3. Double écriture : `on_response` écrit l'événement **et** `response` dans la même transaction. `response` reste lue par `proof.py`, `plan_service`, `scripts/analysis/*` jusqu'à l'étape 7.
4. `core/projection.py` : `apply(state, event, params, graph)` et `replay(events, ...)` purs, extraits de `engine/service.py` sans en changer les maths. `reset_calibration` émet `calibration.reset` (aujourd'hui perte d'information).
5. `services/mastery.rebuild_projection(school_id | all)` + CLI `scripts/rebuild_projection.py --dry-run` (affiche les écarts avant d'écrire).
6. `EngineParams` figé en dataclass versionnée.
6 bis. D17 : départage déterministe dans `pick_competency` et `_build` (tri des candidats par code de compétence avant `min`), sans changer les maths. Sans cela le golden replay ne peut pas comparer deux bases.
7. Q11 (décidé : option C) : `erase_student` pseudonymise les événements par défaut (`student_id` NULL, `pseudonym` salé par tenant, payload purgé) ; `hard=True` les supprime et journalise `student.erased_hard`. Test : après effacement par défaut, `replay` donne les mêmes difficultés d'items ; après effacement dur, l'écart est journalisé.

Tests ajoutés : **golden replay** sur la base de `make demo-reset` (3 014 réponses) : `replay(all) == état vécu` à 1e-9 ; ordre total sous concurrence (test PG existant étendu) ; idempotence ; UPDATE/DELETE refusés ; backfill complet et ordonné ; `calibration.reset` rejoué.
Risques : divergence rejeu/vécu si des poids d'arêtes ont déjà été modifiés (le test le révèle ; on fige `graph_version` au backfill et on documente). Démo : inchangée (double écriture).

---

## Étape 3 — Immuabilité des items publiés (1 j)

- `item.published_at` posé par `promote_to_active` (migration `0033`, backfill = `updated_at` des items `active`/`quarantined`).
- `review.edit` et `set_arabic` lèvent `InvalidTransition` si `published_at IS NOT NULL` ; trigger DB refusant l'UPDATE de `content_en`, `content_ar`, `answer_format` sur une ligne publiée.
- D16 : `validate_arabic` accepte un item `quarantined` (pose `ar_validated`, pas de transition) ; la réhabilitation reste `promote(ACTIVE)` par relecteur ou super admin.
- `next-item` expose `item_id` **et** `template_key` + `version` (ajout).

Tests : UPDATE publié refusé (ORM et DB) ; `supersede` reste le seul chemin de correction ; cycle flag → quarantaine → revalidation → réactivation par l'écran linguiste + relecteur.

---

## Étape 4 — Graphe comme données (2,5 j)

- Migration `0034` : `competency_set` (le référentiel fractions = `fractions-v1`), `competency.competency_set_id`, `subject` en texte, `competency_prerequisite.graph_version / valid_from / valid_to` (une ré-estimation ferme une ligne et en ouvre une autre).
- `POST /v1/catalog/competency-sets/imports` (dry-run par défaut) sur le format de `data/referentiel_fractions.json` + le validateur de `seed_referentiel.py` ; `GET /v1/catalog/competency-sets/{id}/graph`.
- `scripts/seed_referentiel.py` devient un appel de ce service.

Tests : import d'un jeu fictif sans code ; import idempotent ; décimaux (`referentiel_decimals_draft.json`) importable en brouillon ; `simulate_cohort.py` inchangé.

---

## Étape 5 — Isolation du `core/` (3 j)

- Déplacement des modules purs vers `src/core/` (imports mis à jour, zéro changement de logique) : elo, selection, stopping, diagnosis, scale, aggregate, plan, deterministic, arabic_deterministic, validator, difficulty, projection.
- Ports (Protocols) pour `services/assessment` : `ItemRepository`, `AbilityRepository`, `EventStore`. Implémentations dans `store/`.
- `import-linter` en CI : `core` → stdlib seulement ; `core` et `services` sans `fastapi` ; seul `workshop` importe `llm` ; `engine` sans `curriculum` (invariant 1 de `CLAUDE.md`, enfin mécanique).

Tests : le lint est un test. Les tests purs déménagent sans modification.

---

## Étape 6 — File de tâches pour le LLM hors gabarit (2 j)

- Table `job` + commande `atlas-worker` (boucle Python, `FOR UPDATE SKIP LOCKED`, même image Docker). Pas de Redis ni Celery.
- `POST /admin/arabic/{id}/propose` retourne un `job_id` ; la console linguiste interroge `GET /v1/workshop/jobs/{id}`.
- `restitution/remediation.py` déplacé dans `workshop/` comme source de brouillons soumis à la file de revue existante, ou supprimé (Q14).
- Suggestions de calibration : le worker exécute `scripts/analysis/item_fit.py` périodiquement et dépose des propositions dans la file de revue (nouvelle source `calibration`).

Tests : job LLM mocké ; aucune publication sans rôle ; prompts sans PII (test existant).

---

## Étape 7 — Exports complets + rapport parent v1 (4 j)

- `GET /v1/students/{id}/export` et extension de `export_tenant` : événements, projections, plans, preuves, rapports (D6).
- `GET /v1/schools/{id}/exports/mastery.csv` + dictionnaire de données dans `docs/exports/`.
- Rapport parent : gabarit déterministe EN/AR → HTML → PDF (WeasyPrint, IBM Plex Arabic), table `report`, lien signé. Il reprend P1 de la refonte (message famille mensuel, D4) : un seul chantier.
- Option LLM derrière un drapeau, désactivée par défaut, avec contrôle d'invariance des nombres (même technique que `ar_stem_numbers_preserved`).
- `proof.py`, `plan_service`, `scripts/analysis/*` basculent sur `assessment_event` ; `response` devient une vue puis est retirée (`0035`).

Tests : export contient toutes les réponses et preuves d'un élève ; rapport = mêmes nombres que la projection ; option LLM refusée si un nombre manque ; RTL du PDF (snapshot texte).
Risque : WeasyPrint et polices arabes dans `backend.Dockerfile`.

---

## Étape 8 — Serveur MCP lecture seule (3 j)

- Package `mcp/` avec FastMCP, 8 outils (02 §8), appel direct de `services/mastery` et `services/loop`.
- OAuth 2.1 : client `atlas-mcp` dans le realm Keycloak ; validation via le JWKS existant (`rbac/oidc.py`).
- Caddy : `handle_path /mcp/*` → `mcp:8001`. Compose : service `mcp`, même image.
- Audit `mcp.tool_call` sans contenu élève.

Tests : un enseignant ne voit que ses classes ; aucun outil n'écrit (lint d'imports) ; sorties avec `claims_tier` et `source` ; `progress` d'un check-in jamais exposé nominativement.

---

## Étape 9 — Modèle d'abonnement (1 j)

Migration `subscription`, `subscription_seat_assignment` ; `licensing.seat_usage` lit l'abonnement actif si présent, sinon `organization.seats`. Aucune UI, aucune facturation. L'écran D2 (licences) de la refonte s'y branche.

---

## Risques transverses

| Risque | Probabilité | Impact | Mitigation |
|---|---|---|---|
| `main` et la branche de refonte divergent (déploiement sur un état obsolète) | avérée | fort | Étape 0 : fusion d'abord. |
| Régression silencieuse du front pendant les refontes internes | moyenne | fort | Tests de contrat avant tout. |
| Rejeu ≠ vécu sur des données déjà altérées (poids, `calibration_reset`) | moyenne | moyen | Golden test sur `make demo-reset` ; `graph_version` figé au backfill. |
| Dispersion entre ce plan et la phase D de la refonte | forte | fort | Une étape ouverte à la fois ; 0 → 1 → 2 → 3 → 5 avant tout nouvel écran. |
| Dépendance Groq (tiers, hors GCC) pour l'atelier hors gabarit | faible | faible | Déjà injectable ; le worker l'isole ; la banque servie n'en dépend pas. |

---

## Ce qui ne bouge pas

- Les maths du moteur, du plan et du diagnostic, et leurs tests au chiffre.
- Les 31 écrans et leurs payloads (ajouts seulement).
- Les gabarits EN/AR, la file de revue, la régénération par gabarit.
- Le déploiement compose + Caddy + Keycloak (ajout de deux services sur la même image : `worker`, `mcp`).
- Les 10 invariants de `CLAUDE.md` et la politique de claims (étage 0).
