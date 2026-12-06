# 03 — Plan de migration

Unité d'effort : **j** = une journée de fondateur pilotant Claude Code, tests inclus. Les estimations sont des ordres de grandeur, pas des engagements.
Contrainte transverse : **la démo actuelle reste fonctionnelle à la fin de chaque étape**. Les payloads consommés par `web/lib/types.ts` ne changent pas (ajouts seulement) tant que l'étape 10 n'est pas décidée.

---

## 0. Vue d'ensemble

| # | Étape | Effort | Dépend de | Livrable visible |
|---|---|---|---|---|
| 0 | Filet de sécurité et petits correctifs | 1,5 j | — | Tests de contrat, item signalé retiré du pool, Makefile, docs réalignées |
| 1 | Découpage de l'API en routers, schémas de sortie, `/v1` | 2 j | 0 | Même API, OpenAPI lisible, zéro régression |
| 2 | Journal d'événements + rejeu | 4 j | 1 | `assessment_event`, `rebuild_projection`, test « rejeu == vécu » |
| 3 | Items versionnés | 3 j | 2 | `item_version`, publication immuable, flag → retrait |
| 4 | Curriculums comme données | 4 j | 1 | Frameworks en table, import JSON v2, CBSE importable sans code |
| 5 | Isolation du `core/` et test de frontières | 3 j | 2, 3 | `core/` sans SQLAlchemy ni LLM, import-linter en CI |
| 6 | Atelier items (super admin) + file de tâches | 4 j | 3 | Brouillons, revue, publication, génération asynchrone |
| 7 | Export complet élève/école + rapport parent v1 | 4 j | 2 | Exports JSON/CSV, PDF parent déterministe |
| 8 | Serveur MCP lecture seule | 3 j | 1, 5 | 6 outils, OAuth Keycloak |
| 9 | Modèle d'abonnement | 1 j | — | Tables + migration, aucune UI |
| 10 | Exercise builder école | 5 j | 3, 6 | Items tenant-scopés, file de revue école, décision Q7 préalable |
| | **Total** | **≈ 34,5 j** | | |

Ordre critique : 0 → 1 → 2 → 3 → 5. Les étapes 4, 7, 8, 9 sont parallélisables après 1 (4, 9) ou après 2 (7, 8).

---

## Étape 0 — Filet de sécurité (1,5 j)

Objectif : rendre toute refonte interne détectable, et corriger ce qui est petit et dangereux.

Travaux :
- Tests de **contrat d'API** : snapshot JSON des payloads de `/me`, `/classrooms/{id}/gaps`, `/classrooms/{id}/students`, `/classrooms/{id}/digest`, `/students/{id}/profile`, `/students/{id}/trajectory`, `/students/{id}/tutor`, `/schools/{id}/overview`, `/schools/{id}/proof`, `/sessions/*`, `/competencies`, `/remediation/preview`, sur la base `seed_demo_movements`. Toute différence de clé ou de type fait échouer la CI.
- Correctif D5 : `linguist_flag` retire l'item du pool (`status = quarantined`, réversible), et `active_pool` exige `ar_validated` quand la session est en AR.
- `Makefile` à la racine de `04_code/` : `make demo-reset` (migrations + seed référentiel + banque déterministe + provision démo), `make test`, `make api`, `make web`.
- README et `web/README.md` réalignés (SSO-only, `/dev/login`, compteur de tests).
- Décider du sort de `restitution/remediation.py` (garder pour l'atelier, étape 6, ou supprimer).

Tests ajoutés : contrats (≈ 12), flag → pool (2), Makefile vérifié en CI (`make demo-reset` sur SQLite).
Risque : faible. Démo : inchangée.

---

## Étape 1 — Découpage de l'API (2 j)

Objectif : un contrat explicite, sans changer un octet des réponses.

Travaux :
- `api/app.py` → `api/routers/{auth,onboarding,admin,rostering,compliance,sessions,mastery,catalog,linguist}.py` + `api/schemas/*.py` (Pydantic `response_model` sur chaque route).
- Montage double : routes actuelles inchangées **et** alias `/v1/...`. Le front continue sur les routes actuelles ; `next.config.mjs` et Caddy n'ont rien à changer.
- Tags OpenAPI, `operation_id` stables (base des clients MCP et du front).
- `views_service.py` scindé : requêtes (store) / règles (mastery) / wording curriculaire (catalog).

Tests ajoutés : les tests de contrat de l'étape 0 passent sur les deux préfixes ; test « OpenAPI généré sans erreur de schéma ».
Risque : régression de payload. Mitigé par l'étape 0.

---

## Étape 2 — Journal d'événements et rejeu (4 j)

Objectif : principe 3. L'état devient une projection vérifiée par rejeu.

Travaux :
1. Migration `0021_assessment_event` : table `assessment_event` (voir 02 §3.1), `REVOKE UPDATE, DELETE` sur Postgres pour le rôle applicatif (trigger de refus sur SQLite pour les tests).
2. **Backfill** depuis `response` ordonné par `(created_at, id)`, un événement `response.submitted` par ligne, `engine_params_version = "v1-2026-07"`, `graph_version = "fractions-v1"`. Les sessions existantes produisent `session.started` / `session.ended` depuis `assessment_session`.
3. Double écriture : `on_response` écrit l'événement **et** la ligne `response` dans la même transaction (la table `response` reste lue par `proof.py` et les scripts d'analyse jusqu'à l'étape 7).
4. `core/projection.py` : `apply(state, event, params, graph)` et `replay(events, ...)` purs, extraits de `engine/service.py` sans en changer les maths.
5. `services/mastery.rebuild_projection(school_id | all)` + CLI `scripts/rebuild_projection.py --dry-run` qui affiche les écarts avant d'écrire.
6. `EngineParams` figé en dataclass versionnée ; `engine_params_version` écrit dans chaque événement.

Tests ajoutés :
- **Golden replay** : sur la base de démo, après N sessions simulées via l'API, `replay(all events) == état vécu` à 1e-9 pour abilities et difficultés.
- Ordre total : deux soumissions concurrentes (test PG existant) produisent des `seq` distincts et un rejeu identique.
- Idempotence : rejouer un `submit` ne crée pas de second événement.
- Interdiction d'UPDATE/DELETE sur `assessment_event`.
- Backfill : la migration sur une base peuplée produit autant d'événements que de réponses, dans l'ordre.

Risques : volume (un événement par réponse, même ordre de grandeur que `response`, acceptable) ; divergence rejeu/vécu si des poids d'arêtes ont déjà été modifiés en base (le test le révèlera ; dans ce cas on fige `graph_version` au backfill et on documente l'écart).
Démo : inchangée (double écriture).

---

## Étape 3 — Items versionnés (3 j)

Objectif : principe 4.

Travaux :
1. Migration `0022_item_version` : création de `item_version`, backfill `version_no = 1` pour chaque `item` (contenu, prior, Elo, n_responses, ar_validated, `published_at = created_at` si `status = active`), `assessment_event.item_version_id` renseigné, `response.item_id` conservé pour compatibilité.
2. Sélection et correction lisent `item_version` ; `on_response` met à jour `item_version.difficulty_elo`.
3. `review.edit` et `set_arabic` refusés sur une version publiée (`InvalidTransition`) ; chemin « nouvelle version » : brouillon → revue → publication → retrait de l'ancienne.
4. `item` ne garde que l'identité et le statut de ligne ; les colonnes de contenu deviennent des vues de la version courante le temps que le front soit migré (aucun champ retiré des payloads).

Tests ajoutés : UPDATE d'une version publiée refusé (ORM et DB) ; une nouvelle version démarre en burn-in ; l'événement référence la version servie ; le payload `next-item` expose `item_id` **et** `item_version_id`.
Risque : scripts (`generate_bank_deterministic`, `translate_bank_ar`, `run_quarantine`, `check_ar_fidelity`) à adapter. Compter 0,5 j dedans.
Démo : inchangée.

---

## Étape 4 — Curriculums comme données (4 j)

Objectif : principe 6. Ajouter CBSE sans migration ni code.

Travaux :
1. Migration `0023_curriculum_tables` : `curriculum_framework`, `competency_set` ; colonnes `competency.competency_set_id`, `organization.curriculum_framework_id` ; backfill depuis les enums (CCSS_M, UK_NC, MOE_UAE, ATLAS) ; suppression des enums en deux temps (colonne gardée nullable une version, puis retirée en 0024).
2. Historisation des arêtes : `competency_prerequisite.graph_version`, `valid_from`, `valid_to` (une ré-estimation ferme une ligne et en ouvre une autre).
3. Format `referentiel.v2.json` + convertisseur des fichiers actuels + validateur (DAG, codes, cibles, types) + `scripts/catalog_import.py --dry-run`.
4. Endpoints super admin : import, liste des frameworks, graphe par jeu.
5. Wording curriculaire (`_ALIGNMENT_WORDING_*`) déplacé en table `alignment_wording(framework_id, alignment_type, enrich_kind, lang, template)`, avec les valeurs actuelles seedées. Les tables fermées restent fermées : seul le super admin édite.

Tests ajoutés : import d'un framework fictif « TEST_FW » sans changement de code ; import idempotent (upsert met à jour) ; vue tenant inchangée pour les 4 frameworks existants (tests `curriculum_views` conservés).
Risque : enum → table sur Postgres demande un `ALTER TYPE` prudent ; le round-trip CI le couvrira.
Démo : inchangée.

---

## Étape 5 — Isolation du `core/` (3 j)

Objectif : principes 1 et 2 vérifiés mécaniquement.

Travaux :
- Déplacement des modules purs vers `src/core/` (imports mis à jour, zéro changement de logique).
- Ports (Protocols) pour ce dont `services/assessment` a besoin : `ItemRepository`, `AbilityRepository`, `EventStore`. Implémentations dans `store/`.
- `import-linter` en CI avec les contrats : `core` n'importe que la stdlib ; `core` et `services` n'importent pas `fastapi` ; seul `workshop` importe `llm`.
- Le front n'est pas touché.

Tests ajoutés : le lint d'imports est un test. Les tests purs existants déménagent sans modification.
Risque : faible, mécanique.

---

## Étape 6 — Atelier items super admin + file de tâches (4 j)

Objectif : principe 5 avec une surface d'exploitation.

Travaux :
- Table `item_draft` (02 §4) ; `insert_generated_items` écrit des brouillons, plus des `item`.
- Worker de tâches minimal : table `job` + commande `atlas-worker` (boucle Python, même image, `SELECT ... FOR UPDATE SKIP LOCKED`). Pas de Redis ni Celery (principe 8). Les appels LLM (génération EN, traduction AR, juge) y passent ; `POST /admin/arabic/{id}/propose` devient asynchrone (retourne `job_id`, la console interroge).
- Endpoints `/v1/workshop/*` (02 §7.3). La console linguiste existante est reliée aux brouillons.
- Suggestions de calibration : le worker exécute `scripts/analysis/item_fit.py` périodiquement et dépose des suggestions (quarantaine, prior à revoir) que le super admin accepte ou refuse.
- Écran super admin minimal (Next.js, nouvelle route `/superadmin/workshop`) : file, diff EN/AR, boutons approuver / corriger / rejeter / publier. Seul ajout front du plan.

Tests ajoutés : machine à états brouillon → version ; job LLM mocké ; aucune route de publication sans rôle super admin ; prompts sans PII (test existant conservé).
Risque : écran front nouveau, hors contrainte « pas de réécriture » puisqu'il est additif.

---

## Étape 7 — Exports complets + rapport parent v1 (4 j)

Travaux :
- `GET /v1/students/{id}/export` et extension de `export_tenant` : événements, projections, rapports.
- `GET /v1/schools/{id}/exports/mastery.csv` avec dictionnaire de données versionné dans `docs/exports/`.
- Rapport parent : gabarit déterministe EN/AR → HTML → PDF (WeasyPrint), table `report`, lien signé. Option LLM derrière un drapeau, désactivée par défaut, avec contrôle d'invariance des nombres.
- `proof.py` et `scripts/analysis/*` basculent de `response` vers `assessment_event` ; `response` devient une vue SQL puis est retirée (migration `0025`).

Tests ajoutés : export contient toutes les réponses d'un élève ; rapport contient les mêmes nombres que la projection ; option LLM refusée si un nombre manque ; RTL du PDF vérifié sur un échantillon (snapshot texte extrait).
Risque : WeasyPrint et polices arabes en Docker (ajout de dépendances système dans `backend.Dockerfile`).

---

## Étape 8 — Serveur MCP lecture seule (3 j)

Travaux :
- Package `mcp/` avec FastMCP, 6 outils (02 §8), appel direct de `services/mastery`.
- Auth OAuth 2.1 : client `atlas-mcp` dans le realm Keycloak (template déjà versionné), validation du jeton via le JWKS existant (`rbac/oidc.py`).
- Caddy : `handle_path /mcp/*` → `mcp:8001`. Compose : service `mcp` sur la même image.
- Audit de chaque appel d'outil (`mcp.tool_call`, sans contenu élève).

Tests ajoutés : un enseignant ne voit que ses classes via MCP (réutilise `test_rbac`) ; aucun outil n'écrit (test d'imports : `mcp` n'importe pas `services/assessment` ni les repositories en écriture) ; sortie porte `claims_tier` et `source`.
Risque : enregistrement du client côté ChatGPT/Claude hors code ; à traiter comme T7.x (externe).

---

## Étape 9 — Modèle d'abonnement (1 j)

Migration `subscription`, `subscription_seat_assignment` ; `licensing.seat_usage` lit l'abonnement actif si présent, sinon `organization.seats` (compatibilité). Aucune UI, aucune facturation.

---

## Étape 10 — Exercise builder école (5 j, après décision Q7)

- `item.tenant_id` nullable (NULL = banque globale) ; `item_draft.source = school`.
- File de revue **école** (ped_admin) distincte de la file super admin ; un item école ne devient jamais global sans passage super admin.
- Sélection : pool = global ∪ items du tenant publiés.
- Calibration : Elo des items école isolé par tenant (les réponses d'une école ne touchent que ses items).
- UI : formulaire guidé (stem, options, réponse, compétence, AR obligatoire) réutilisant l'écran de l'étape 6.

---

## Risques transverses

| Risque | Probabilité | Impact | Mitigation |
|---|---|---|---|
| Régression silencieuse du front pendant les refontes internes | moyenne | fort | Étape 0 (tests de contrat) avant tout. |
| Rejeu ≠ vécu sur des données déjà altérées (poids, items édités) | moyenne | moyen | Golden test sur base de démo fraîche ; backfill qui fige `graph_version`. |
| Migration enum → table sur Postgres | faible | moyen | Deux migrations, round-trip CI existant. |
| Dispersion (atelier, MCP, exports en parallèle) | forte | fort | Ordre critique 0→1→2→3→5 d'abord ; une étape ouverte à la fois. |
| L'état de démo décrit par le brief n'existe pas dans le repo | avérée | moyen | Décision Q12 avant l'étape 0 : récupérer le travail ou le reconstruire (≈ 1,5 j). |
| Dépendance Groq (modèles tiers, hors GCC) pour l'atelier | moyenne | faible | Déjà injectable ; le worker isole la dépendance. |

---

## Ce qui ne bouge pas pendant tout le plan

- Les maths du moteur (`elo.py`, `selection.py`, `stopping.py`, `diagnosis.py`, `scale.py`) et leurs tests au chiffre.
- Les 10 écrans du front et leurs payloads (ajouts seulement).
- Le pipeline AR et son gate de fidélité.
- Le déploiement compose + Caddy + Keycloak (ajout de deux services sur la même image : `worker`, `mcp`).
- La politique de claims (étage 0).
