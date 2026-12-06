# 02 — Architecture cible

Monolithe modulaire Python (FastAPI + SQLAlchemy + Alembic), Postgres en prod, SQLite en dev/CI. Pas de microservices. Un seul dépôt, un seul déploiement, des frontières vérifiées par un test d'imports.

---

## 1. Les principes du brief traduits en règles vérifiables

| Principe | Règle d'implémentation | Vérification |
|---|---|---|
| 1. Aucun LLM à l'évaluation | Le package `core/` n'importe ni `llm`, ni `httpx`, ni `requests`. | Test d'imports (import-linter) en CI. |
| 2. Moteur séparé des interfaces | `core/` n'importe ni FastAPI, ni SQLAlchemy, ni Next. Il expose des fonctions pures et des *ports* (Protocols). | Test d'imports. |
| 3. Journal d'événements | Table `assessment_event` append-only avec séquence totale. Projections reconstruites par `replay()`. | Test « rejeu == vécu » sur la base de démo. |
| 4. Items versionnés | `item_version` immuable après `published_at`. Elo attaché à la version. L'événement référence la version. | Contrainte DB + test : UPDATE sur version publiée refusé. |
| 5. IA en coulisses | Tout appel LLM vit dans `workshop/`, produit un `item_draft`, jamais un `item_version` publié. Publication = action humaine auditée. | Test d'imports + test de machine à états. |
| 6. Curriculums comme données | Tables `curriculum_framework`, `competency_set`, import JSON validé. Plus aucun enum de framework ou de matière dans le code. | Test : importer un framework inconnu sans migration. |
| 7. Multi-tenant et conformité | `school_id` sur toute donnée élève ; RBAC serveur ; `audit_log` ; export complet et suppression par élève. | Tests existants + test d'export complet. |
| 8. Rester simple | Un processus FastAPI, un worker de tâches (même image, autre commande), un serveur MCP (même image). | Compose : 3 commandes, 1 image. |

---

## 2. Découpage en modules et sens des dépendances

```
                 ┌─────────────────────────────────────────────────────┐
                 │ interfaces (ne contiennent aucune règle métier)      │
                 │  api/ (FastAPI routers v1)  mcp/  reports/  exports/ │
                 └───────────────┬─────────────────────────────────────┘
                                 │ appelle
                 ┌───────────────▼─────────────────────────────────────┐
                 │ services (cas d'usage, transactions, autorisations)  │
                 │  assessment/  mastery/  catalog/  tenancy/  workshop/│
                 └───────────────┬─────────────────────────────────────┘
                                 │ appelle                 ▲ implémente les ports
                 ┌───────────────▼──────────┐    ┌─────────┴───────────┐
                 │ core/ (pur, sans I/O)    │    │ store/ (SQLAlchemy) │
                 │  graph · elo · selection │    │  models · repos ·   │
                 │  stopping · diagnosis    │    │  migrations         │
                 │  projection · events     │    └─────────────────────┘
                 │  scale · aggregate       │
                 └──────────────────────────┘
```

Règle unique : **une flèche ne remonte jamais.** `core/` ne dépend de rien du projet. `store/` dépend de `core/` (pour les types d'événements et de projections). `services/` dépend de `core/` et `store/`. Les interfaces dépendent de `services/`.

### 2.1 Contenu de chaque module

| Module | Contenu cible | Ce qui y migre depuis l'existant |
|---|---|---|
| `core/graph` | DAG de compétences, prérequis typés, clôture amont, validation | `graph/validator.py`, parties pures de `diagnosis.py` |
| `core/elo` | update, confiance, propagation, constantes **versionnées** (`EngineParams`) | `engine/elo.py` tel quel |
| `core/selection`, `core/stopping` | sélection adaptative, règles d'arrêt | tels quels |
| `core/diagnosis` | cause racine, chaînes | `restitution/diagnosis.py` |
| `core/events` | types d'événements (dataclasses figées), schéma JSON, règles d'ordre | nouveau |
| `core/projection` | `apply(state, event) → state` pour maîtrise élève et difficulté item ; `replay(events)` | extrait de `engine/service.py` |
| `core/scale`, `core/aggregate` | restitution lisible, agrégats | tels quels |
| `store/` | modèles SQLAlchemy, repositories, Alembic | `models/`, `db.py`, `alembic/` |
| `services/assessment` | démarrer une session, item suivant, soumettre (transaction, verrous, idempotence, écriture événement + projection) | `api/session_service.py`, `engine/service.py` |
| `services/mastery` | lecture des projections : élève, classe, école, trajectoire, preuve | `api/views_service.py`, `restitution/proof.py` |
| `services/catalog` | curriculums, compétences, crosswalk, items et versions, import/export de référentiels | `models/curriculum.py`, `scripts/seed_*`, `items/review.py` (publication) |
| `services/tenancy` | organisations, écoles, classes, utilisateurs, rôles, rostering, licences, abonnements, conformité | `rbac/`, `rostering/`, `compliance/`, `licensing/`, `onboarding/` |
| `services/workshop` | brouillons d'items (déterministe ou LLM), traduction AR, calibration suggérée, file de revue super admin et école | `items/generation.py`, `items/arabic.py`, `items/deterministic.py`, `llm/` |
| `api/` | routers FastAPI par domaine, schémas Pydantic de sortie, `/v1` | `api/app.py` découpé |
| `mcp/` | serveur MCP lecture seule | nouveau |
| `reports/` | rapport parent, rapport direction (HTML → PDF) | nouveau, s'appuie sur `services/mastery` |
| `exports/` | CSV/PDF conformité, export de données d'un élève | `compliance/service.py:export_tenant` étendu |

---

## 3. Journal d'événements

### 3.1 Table `assessment_event` (append-only)

| Colonne | Type | Rôle |
|---|---|---|
| `seq` | bigint identity, PK | **ordre total** de rejeu. Jamais réutilisé. |
| `id` | uuid unique | idempotence (uuid5 déterministe pour une soumission) |
| `type` | text | `session.started`, `item.served`, `response.submitted`, `session.ended`, `ability.adjusted` (correction manuelle, auditée) |
| `occurred_at` | timestamptz | horodatage métier |
| `school_id`, `student_id`, `session_id` | uuid | isolation tenant, index |
| `item_version_id` | uuid null | version exacte servie |
| `competency_id` | uuid null | dénormalisé |
| `payload` | jsonb | réponse choisie, `is_correct`, `response_time_ms`, `language`, client (user-agent court), locale |
| `engine_params_version` | text | version des constantes du moteur utilisées |
| `graph_version` | text | version du graphe de prérequis utilisée |
| `prev_hash` / `hash` | bytea null | chaînage optionnel (preuve d'intégrité pour inspection). Décision 04 Q13. |

Interdits : UPDATE et DELETE applicatifs. En Postgres : `REVOKE UPDATE, DELETE` au rôle applicatif, ou trigger. La suppression d'un élève passe par une **pseudonymisation** de ses événements (décision 04 Q11) ou une suppression physique assumée et journalisée.

### 3.2 Projections (recalculables)

| Projection | Table | Reconstruction |
|---|---|---|
| Maîtrise élève × compétence | `student_competency_ability` (existante, devient dérivée) | `replay(events where student_id)` ne suffit pas : la difficulté item dépend de tous les élèves. Rejeu **global** ordonné par `seq`. |
| Difficulté par version d'item | `item_version.difficulty_elo`, `n_responses` | idem |
| Session | `assessment_session` | depuis `session.*` + `response.submitted` |

`core/projection.replay(events, params, graph) → (abilities, item_difficulties)` est pur. Le service `mastery.rebuild_projection(school_id?)` l'exécute et écrit le résultat. Un test compare `rebuild` à l'état vécu sur la base de démo après chaque session.

### 3.3 Chemin d'écriture (une transaction)

```
submit_response:
  verrous (inchangés : item_version, abilities triées)
  state_before → apply(response.submitted) → state_after
  INSERT assessment_event (seq auto)
  UPDATE projections avec state_after
  INSERT audit_log
  COMMIT
```

La table `response` actuelle devient une **vue** ou reste alimentée en double pendant la migration, puis est retirée (03, étape 2).

---

## 4. Items versionnés

```
item                      item_version                         item_draft (workshop)
----                      ------------                         ----------
id                        id                                   id
competency_id             item_id, version_no                  item_id null | competency_id
tenant_id null (global)   content_en, content_ar (jsonb, figés) content_en, content_ar
status (live|retired)     answer_format, context_tags           source (deterministic|llm|school)
created_at                difficulty_prior                     provenance (modèle, prompt_id, auteur)
                          difficulty_elo, n_responses (mutables : projection)
                          ar_validated_by, reviewed_by
                          published_at (NOT NULL = immuable)
                          retired_at
```

Règles :
- Servir en session = choisir une `item_version` avec `published_at IS NOT NULL AND retired_at IS NULL`.
- Corriger un item publié = créer `version_no + 1` depuis un brouillon, publier, retirer l'ancienne. L'ancienne garde son Elo et reste référencée par les événements passés.
- La nouvelle version démarre avec `difficulty_prior` de l'ancienne et `n_responses = 0` (burn-in : difficulté gelée 20 réponses, règle existante). Option : hériter de l'Elo si la correction est purement linguistique (décision 04 Q7).
- Le signalement linguiste (`flag`) retire la version du pool (`retired_at` ou `status=quarantined`), jamais un simple booléen.
- Les contenus EN et AR figent ensemble : une version est bilingue ou n'est pas publiable (règle actuelle `ar_validated` conservée).

---

## 5. Curriculums comme données

```
curriculum_framework (code, name_en, name_ar, country, grade_labels jsonb, source_url, version)
curriculum_standard  (framework_id, code, display_code null, label_en, label_ar, grade_hint)   -- existe
competency_set       (code, subject, name_en/ar, version, status)                               -- nouveau : « référentiel fractions v1 »
competency           (+ competency_set_id)                                                       -- existe
competency_prerequisite (+ graph_version, valid_from, valid_to)                                  -- historisé
competency_curriculum_map (alignment_type, confidence, enrich_kind, note, weight_version)       -- existe
organization.curriculum_framework_id (remplace l'enum curriculum_view)
```

Import/export :
- Format JSON unique `referentiel.v2.json` : `{framework?, competency_set, nodes[], edges[], standards[], mappings[]}`. Les fichiers existants (`referentiel_fractions.json`, `crosswalk_fractions_draft.json`) sont convertibles sans perte.
- CLI `atlas catalog import <fichier> --dry-run` : validation (DAG, codes uniques, cibles existantes, types fermés) puis upsert versionné (CRIT-2 déjà corrigé en esprit : l'upsert met à jour).
- Endpoints super admin : `POST /v1/catalog/imports` (fichier), `GET /v1/catalog/frameworks`, `GET /v1/catalog/competency-sets/{id}/graph`.
- Les enums `Subject`, `CurriculumFramework`, `CurriculumView` disparaissent au profit de lignes.

Le graphe reste **neutre** : une compétence Atlas, des correspondances par framework. On n'a pas un graphe par curriculum (04 Q3).

---

## 6. Multi-tenant, rôles, conformité

- Rôles conservés : `super_admin`, `it_admin`, `ped_admin` (direction), `teacher`, `parent`, `student`, `linguist`. Le brief en nomme 5 ; les 2 de plus sont des spécialisations utiles (SSO et banque AR). Décision 04 Q9.
- Toute lecture passe par `services/tenancy.authorize(ctx, resource)` (existant, à conserver).
- `audit_log` existant, inchangé. Chaque publication d'item, import de curriculum, export et suppression y écrit.
- Export d'un élève : `GET /v1/students/{id}/export` → JSON complet (profil, événements, projections, rapports générés) + CSV. Export tenant étendu de même.
- Suppression d'un élève : conserve la logique existante, plus la décision sur les événements (04 Q11).
- Abonnement (modèle de données seulement) :

```
subscription (id, organization_id, school_id null, plan_code, price_per_student_year, currency,
              seats, starts_on, ends_on, status, external_ref)
subscription_seat_assignment (subscription_id, student_id, assigned_at, released_at)
```

---

## 7. Contrats d'API (REST/JSON, OpenAPI, préfixe `/v1`)

Schémas Pydantic de **sortie** obligatoires (aujourd'hui dicts libres). Les payloads actuels consommés par `web/lib/types.ts` sont figés par des tests de contrat, et servis à l'identique sous `/v1` pendant la transition.

### 7.1 Évaluation

| Méthode | Route | Entrée | Sortie |
|---|---|---|---|
| POST | `/v1/sessions` | `{student_id, locale, target_competency_ids?}` | `{session_id, status, locale}` |
| GET | `/v1/sessions/{id}/next-item` | | `{done:false, item_version_id, competency_id, answer_format, content_en, content_ar}` (sans `answer`) ou `{done:true, reason}` |
| POST | `/v1/sessions/{id}/responses` | `{item_version_id, selected, response_time_ms?}` | `{was_correct, mastery_delta: {competency_id, ability_before, ability_after, confidence}, next: <next-item>}` |
| GET | `/v1/sessions/{id}` | | état, compteurs, raison d'arrêt |

`mastery_delta` est l'ajout qui permet l'écran « maîtrise qui évolue en direct » sans second appel.

### 7.2 Maîtrise (lecture)

| Méthode | Route | Sortie |
|---|---|---|
| GET | `/v1/students/{id}/mastery` | compétences : ability, confiance, n_direct, measured, mastered, restitution (percentile, niveau, fourchette) |
| GET | `/v1/students/{id}/diagnoses` | lacunes avec cause racine et chaîne |
| GET | `/v1/students/{id}/trajectory` | vue parent : niveau, acquis, prochaine étape, activité maison |
| GET | `/v1/classrooms/{id}/gaps` | lacunes par cause racine, effectifs |
| GET | `/v1/classrooms/{id}/at-risk` | élèves sous seuil (règle déterministe documentée) |
| GET | `/v1/schools/{id}/mastery` | par compétence × classe, sans PII |
| GET | `/v1/schools/{id}/proof` | avant/après période, gains, distribution |
| GET | `/v1/competencies?set=...&framework=...` | graphe + crosswalk |

Toute réponse de lecture porte `{"source": "measured|estimated", "as_of": ..., "engine_params_version": ..., "claims_tier": 0}` pour respecter la politique de claims.

### 7.3 Catalogue et atelier

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/v1/catalog/imports` | super admin : import d'un référentiel/framework (dry-run par défaut) |
| GET/POST | `/v1/workshop/drafts` | file de brouillons (filtre : source, compétence, tenant) |
| POST | `/v1/workshop/drafts/{id}/review` | approuver / corriger / rejeter (audité) |
| POST | `/v1/workshop/drafts/{id}/publish` | crée une `item_version` publiée (gate AR inchangé) |
| POST | `/v1/workshop/generate` | **enfile** une tâche de génération (LLM ou déterministe) ; retourne un `job_id` |
| GET | `/v1/workshop/jobs/{id}` | état de la tâche |

### 7.4 Exports et rapports

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/v1/students/{id}/export` | JSON + CSV, données complètes d'un élève |
| GET | `/v1/schools/{id}/exports/mastery.csv` | une ligne par élève × compétence, horodatée, avec `measured` et `confidence` |
| POST | `/v1/reports/parent/{student_id}` | génère un rapport (HTML/PDF), stocké, lien signé |
| GET | `/v1/reports/{id}` | téléchargement |

---

## 8. Serveur MCP (lecture seule)

- **Stack** : SDK Python officiel `mcp` (FastMCP), même image Docker, commande `atlas-mcp`, transport Streamable HTTP derrière Caddy sur `/mcp`. Aucun HTTP interne : le serveur appelle directement `services/mastery` (même processus Python, même règles d'autorisation).
- **Auth** : OAuth 2.1 via Keycloak (le realm existe déjà). Le jeton porte l'utilisateur ; `UserContext` est construit comme pour l'API. Un enseignant via ChatGPT ne voit que ses classes.
- **Outils v1** (tous en lecture, tous audités) :

| Outil | Entrée | Sortie |
|---|---|---|
| `list_my_classrooms` | | classes accessibles |
| `classroom_gaps` | `classroom_id`, `competency_code?` | lacunes par cause racine, effectifs |
| `students_at_risk` | `classroom_id` | élèves sous seuil avec cause racine dominante (ref externe, pas de nom si le rostering ne l'a pas) |
| `student_trajectory` | `student_id` | niveau, acquis, prochaine étape |
| `competency_graph` | `set`, `framework?` | nœuds, arêtes, correspondances |
| `explain_diagnosis` | `student_id`, `competency_code` | texte déterministe du tuteur causal existant |

- Aucun outil d'écriture. Les chiffres renvoyés sont ceux des projections, jamais recalculés par le modèle appelant. Chaque sortie porte `claims_tier` et `source`.

---

## 9. Rapport parent

- Entrée : projection de maîtrise + diagnostics + trajectoire (chiffres figés au moment de la génération, stockés avec le rapport).
- Gabarit déterministe EN/AR (phrases fermées, comme `restitution/tutor.py` aujourd'hui). C'est la version par défaut.
- Option LLM : réécriture du **texte seul** à partir du gabarit, avec validation automatique que tous les nombres et codes du gabarit sont présents à l'identique dans la sortie (même technique que `ar_stem_numbers_preserved`). En cas d'écart, repli sur le gabarit. Aucune PII dans le prompt (prénom injecté après).
- Sortie : HTML → PDF (WeasyPrint, polices IBM Plex Arabic déjà choisies), RTL natif. Lien signé à durée limitée, stocké dans `report` (id, student_id, kind, as_of, payload figé, file_ref, generated_by).

---

## 10. Exports conformité (KHDA/ADEK)

- Un **dictionnaire de données** publié : chaque colonne, son origine (mesure directe / propagation), son échelle, sa version de moteur.
- Formats : CSV par élève × compétence × date ; PDF de synthèse par classe/école avec les gains de période (`proof` existant) et les effectifs.
- Wording verrouillé par la `Politique-Claims-Mesure.md` (étage 0 aujourd'hui) : « mesure interne de maîtrise par compétence », jamais « benchmark », jamais d'équivalence avec GL / NWEA MAP / ACER. Les exports sont des **preuves de suivi interne**, complémentaires aux tests agréés.
- Validation du contenu réglementaire : décision 04 Q5 (le repo ne contient aucune spécification KHDA/ADEK vérifiée).

---

## 11. Modèle de données cible (récapitulatif)

| Groupe | Tables |
|---|---|
| Tenants | organization, school, classroom, student, app_user, membership, teacher_classroom, student_classroom, parent_student, tenant_integration, roster_run, subscription, subscription_seat_assignment |
| Curriculums | curriculum_framework, curriculum_standard, competency_set, competency, competency_prerequisite (historisé), competency_curriculum_map |
| Items | item, item_version, item_draft |
| Événements | assessment_event (append-only), audit_log (append-only) |
| Projections | student_competency_ability, assessment_session, item_version.difficulty_elo/n_responses |
| Rapports | report |
| Technique | consumed_token, alembic_version |

---

## 12. Hors périmètre (confirmé)

Tuteur IA conversationnel élève ; B2C ; réécriture du front ; facturation au-delà du modèle de données.
