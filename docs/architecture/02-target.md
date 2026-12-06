# 02 — Architecture cible

Monolithe modulaire Python (FastAPI + SQLAlchemy + Alembic), Postgres en prod, SQLite en dev/CI. Pas de microservices. Un seul dépôt, un seul déploiement, des frontières vérifiées par un test d'imports.

Point de départ : la branche de refonte (01 §2). Les 10 invariants de `CLAUDE.md` restent valables et sont repris ci-dessous là où le brief les complète. La boucle hebdomadaire (check-in, plan, leçon, preuve) est un module de plein droit de la cible, pas une couche à refaire.

---

## 1. Les principes du brief traduits en règles vérifiables

| Principe | Règle d'implémentation | Vérification |
|---|---|---|
| 1. Aucun LLM à l'évaluation | Le package `core/` n'importe ni `llm`, ni `httpx`, ni `requests`. | Test d'imports (import-linter) en CI. |
| 2. Moteur séparé des interfaces | `core/` n'importe ni FastAPI, ni SQLAlchemy, ni Next. Il expose des fonctions pures et des *ports* (Protocols). | Test d'imports. |
| 3. Journal d'événements | Table `assessment_event` append-only avec séquence totale. Projections reconstruites par `replay()`. | Test « rejeu == vécu » sur la base de démo. |
| 4. Items versionnés | Modèle existant conservé : **une version = une ligne `item`**, lignée par `template_key` et `supersedes_id`, Elo porté par la ligne. À ajouter : `published_at` figé, refus de toute modification de contenu après publication (ORM + trigger DB), l'événement référence la ligne servie. | Test : `review.edit` sur un item publié lève `InvalidTransition` ; UPDATE direct refusé en DB. |
| 5. IA en coulisses | Tout appel LLM vit dans `workshop/`, produit un item `ai_generated`, jamais un item publié. Publication = action humaine auditée. | Test d'imports + test de machine à états. |
| 6. Curriculums comme données | `curriculum_framework` existe (0030). À ajouter : `competency_set` versionné, historisation des arêtes, import du graphe (nœuds, arêtes) par l'API, `subject` en donnée. | Test : importer un framework **et** un jeu de compétences inconnus sans migration. |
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
| `core/plan` | générateur de plan (groupes par cause racine, phrase « parce que ») | `restitution/plan.py` tel quel |
| `core/templates` | générateurs EN et gabarits AR déterministes | `items/deterministic.py`, `items/arabic_deterministic.py` tels quels |
| `core/elo` | update, confiance, propagation, constantes **versionnées** (`EngineParams`) | `engine/elo.py` tel quel |
| `core/selection`, `core/stopping` | sélection adaptative, règles d'arrêt | tels quels |
| `core/diagnosis` | cause racine, chaînes | `restitution/diagnosis.py` |
| `core/events` | types d'événements (dataclasses figées), schéma JSON, règles d'ordre | nouveau |
| `core/projection` | `apply(state, event) → state` pour maîtrise élève et difficulté item ; `replay(events)` | extrait de `engine/service.py` |
| `core/scale`, `core/aggregate` | restitution lisible, agrégats | tels quels |
| `store/` | modèles SQLAlchemy, repositories, Alembic | `models/`, `db.py`, `alembic/` |
| `services/assessment` | démarrer une session, item suivant, soumettre (transaction, verrous, idempotence, écriture événement + projection) | `api/session_service.py`, `engine/service.py` |
| `services/mastery` | lecture des projections : élève, classe, école, trajectoire, preuve école | `api/views_service.py`, `restitution/proof.py` |
| `services/loop` | boucle hebdomadaire : check-ins, plans, actions, membres, preuves par élève, leçons, message hebdomadaire | `api/checkin_service.py`, `plan_service.py`, `proof_service.py`, `lesson_service.py`, `notify/weekly_plan.py` |
| `services/catalog` | curriculums, compétences, crosswalk, items et lignées, import/export de référentiels | `api/curricula_service.py`, `models/curriculum.py`, `scripts/seed_*`, `items/review.py`, `items/templates.py` |
| `services/tenancy` | organisations, écoles, classes, utilisateurs, rôles, rostering, licences, abonnements, conformité | `rbac/`, `rostering/`, `compliance/`, `licensing/`, `onboarding/` |
| `services/workshop` | file de revue (existante), gabarits et régénération (existants), brouillons LLM hors gabarit, traduction AR hors gabarit, calibration suggérée | `items/review_queue.py`, `items/templates.py`, `items/generation.py`, `items/arabic.py`, `llm/` |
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
| `type` | text | `session.started`, `item.served`, `response.submitted`, `session.ended`, `checkin.opened`, `checkin.closed`, `calibration.reset` (remplace la perte d'information de `calibration_reset_at`), `ability.adjusted` (correction manuelle, auditée) |
| `occurred_at` | timestamptz | horodatage métier |
| `school_id`, `student_id` (nullable), `session_id` | uuid | isolation tenant, index. `student_id` est mis à NULL à l'effacement (Q11) |
| `pseudonym` | bytea null | posé à l'effacement de l'élève : hash salé par tenant, non réversible (Q11, option C) |
| `item_id` | uuid null | ligne `item` exacte servie (= la version, cf. §4) |
| `competency_id` | uuid null | dénormalisé |
| `payload` | jsonb | réponse choisie, `is_correct`, `response_time_ms`, `language`, client (user-agent court), locale |
| `engine_params_version` | text | version des constantes du moteur utilisées |
| `graph_version` | text | version du graphe de prérequis utilisée |
| `prev_hash` / `hash` | bytea null | chaînage optionnel (preuve d'intégrité pour inspection). Décision 04 Q13. |

Interdits : UPDATE et DELETE applicatifs, à une exception près, la procédure d'effacement (Q11, option C) : par défaut elle **pseudonymise** les événements de l'élève (`student_id` → NULL, `pseudonym` posé, payload purgé) ; sur demande expresse de l'école (`hard=True`) elle les supprime et journalise `student.erased_hard`. En Postgres : `REVOKE UPDATE, DELETE` au rôle applicatif, la procédure d'effacement tournant sous un rôle dédié.

### 3.2 Projections (recalculables)

| Projection | Table | Reconstruction |
|---|---|---|
| Maîtrise élève × compétence | `student_competency_ability` (existante, devient dérivée) | `replay(events where student_id)` ne suffit pas : la difficulté item dépend de tous les élèves. Rejeu **global** ordonné par `seq`. |
| Difficulté par version d'item | `item.difficulty_elo`, `n_responses` (une ligne par version) | idem |
| Session | `assessment_session` | depuis `session.*` + `response.submitted` |

`core/projection.replay(events, params, graph) → (abilities, item_difficulties)` est pur. Le service `mastery.rebuild_projection(school_id?)` l'exécute et écrit le résultat. Un test compare `rebuild` à l'état vécu sur la base de démo après chaque session.

### 3.3 Chemin d'écriture (une transaction)

```
submit_response:
  verrous (inchangés : item, abilities triées)
  state_before → apply(response.submitted) → state_after
  INSERT assessment_event (seq auto)
  UPDATE projections avec state_after
  INSERT audit_log
  COMMIT
```

La table `response` actuelle devient une **vue** ou reste alimentée en double pendant la migration, puis est retirée (03, étape 2).

---

## 4. Items versionnés

Le modèle de la refonte est conservé : **une ligne `item` par version**, reliée par `template_key` (lignée) et `supersedes_id` (chaîne), `origin` (gabarit Atlas ou école), `calibration_reset_at`, `owner_school_id`. `review.supersede` crée la version suivante en `ai_generated`, retire l'ancienne (`quarantined` ou rejet). L'Elo est porté par la ligne, donc par la version.

Ce qui manque et s'ajoute sans nouvelle table :
- `item.published_at` (posé par `promote_to_active`, jamais modifié).
- Immuabilité du contenu publié : `review.edit`, `set_arabic` et tout `UPDATE` de `content_en`, `content_ar`, `answer_format` refusés dès que `published_at IS NOT NULL` (garde ORM + trigger Postgres / SQLite). Corriger = `supersede`.
- Événement `calibration.reset` dans le journal quand `reset_calibration` est appelé, pour que le rejeu reproduise la remise à zéro.
- Réhabilitation d'une version publiée puis signalée (D16) : `validate_arabic` accepte un item `quarantined` (il pose `ar_validated=True` sans transition), puis `promote(ACTIVE)` par le relecteur.
- Le signalement (`item_flag`, `linguist_flag`) retire la version du pool par la machine à états (fait, Q10).

## 5. Curriculums comme données

Existant (refonte C1-C3) : `curriculum_framework` en table (brouillon → publié), `curriculum_standard`, `competency_curriculum_map` (type, confiance, `suggested`, revue), import CSV/JSON des standards, suggestion déterministe, publication gardée, wording fermé par type d'alignement, `organization.curriculum_framework_id`.

À ajouter :

```
competency_set        (code, subject, name_en/ar, version, status)          -- « fractions v1 », « décimaux v1 »
competency            (+ competency_set_id)
competency_prerequisite (+ graph_version, valid_from, valid_to)              -- historisé, plus jamais écrasé
subject               (code, name_en/ar)  ou simple colonne texte            -- remplace l'enum à une valeur
```

- Import du **graphe** (nœuds, arêtes) par `POST /v1/catalog/competency-sets/imports` avec le même format que `data/referentiel_fractions.json`, validé (DAG, codes, cibles) : aujourd'hui seul `scripts/seed_referentiel.py` le fait.
- Les tables de wording (`_ALIGNMENT_WORDING_*`) restent fermées dans le code (décision de la refonte) : elles ne deviennent des données que si un framework exige un vocabulaire différent.
- Le graphe reste neutre : une compétence Atlas, des correspondances par framework (04 Q3).

## 6. Multi-tenant, rôles, conformité

- Rôles conservés : les 10 de la refonte (`super_admin`, `content_reviewer`, `linguist`, `it_admin`, `ped_admin`, `dept_lead`, `group_admin`, `teacher`, `parent`, `student`). Le brief en nomme 5 ; les 5 de plus sont des spécialisations déjà codées et testées (matrice d'accès dans `docs/refonte/02`).
- Toute lecture passe par `services/tenancy.authorize(ctx, resource)` (existant, à conserver).
- `audit_log` existant, inchangé. Chaque publication d'item, import de curriculum, export et suppression y écrit.
- Export d'un élève : `GET /v1/students/{id}/export` → JSON complet (profil, événements, projections, plans et preuves le concernant, rapports générés) + CSV. Export tenant étendu de même (D6 : aujourd'hui structure et comptes seulement).
- Invariant 4 de `CLAUDE.md` (aucun résultat agrégé par enseignant pour `ped_admin` / `group_admin`) : à couvrir par un test explicite sur chaque endpoint d'agrégat.
- Suppression d'un élève : logique existante (compte, profil, plans, preuves supprimés), plus Q11 option C sur les événements : pseudonymisation par défaut, suppression physique sur demande expresse de l'école.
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
| GET | `/v1/sessions/{id}/next-item` | | `{done:false, item_id, template_key, version, competency_id, answer_format, content_en, content_ar}` (sans `answer`) ou `{done:true, reason}` |
| POST | `/v1/sessions/{id}/responses` | `{item_id, selected, response_time_ms?}` | `{was_correct, mastery_delta: {competency_id, ability_before, ability_after, confidence}, next: <next-item>}` |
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

### 7.3 Boucle hebdomadaire (existante, à exposer sous `/v1` telle quelle)

`/classrooms/{id}/checkins`, `/checkins/{id}` (+ `progress`, `start`, `close`, `join`), `/classrooms/{id}/plan`, `/plan-actions/{id}` (+ `members`, `done`, `dismiss`, `proof`), `/classrooms/{id}/proofs`, `/lessons`, `/students/{id}/unlocks`. Contrats figés par les tests de contrat de l'étape 0. `progress` reste sans identifiant d'élève (invariant 5).

### 7.4 Catalogue et atelier

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/v1/catalog/competency-sets/imports` | super admin : import d'un jeu de compétences (nœuds, arêtes), dry-run par défaut |
| … | `/ops/curricula/*` | existant (frameworks, standards, mappings, couverture, publication), exposé sous `/v1/catalog/frameworks/*` |
| … | `/ops/review*`, `/items/*`, `/ops/templates/*` | existant (file unique, signalements, transitions, quarantaine et régénération par gabarit), exposé sous `/v1/workshop/*` |
| POST | `/v1/workshop/generate` | **enfile** une tâche de génération (LLM ou déterministe) ; retourne un `job_id` |
| GET | `/v1/workshop/jobs/{id}` | état de la tâche |

### 7.5 Exports et rapports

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
| `weekly_plan` | `classroom_id`, `week?` | actions du plan : cause racine, compétence bloquée, effectif, statut (sans nom d'élève) |
| `action_proof` | `action_id` | « X sur Y ont débloqué », intervalle, outcomes |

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
| Tenants | organization, school, classroom, student, app_user, membership, dept_lead_scope, teacher_classroom, student_classroom, parent_student, tenant_integration, roster_run, subscription, subscription_seat_assignment |
| Curriculums | curriculum_framework, curriculum_standard, competency_set, competency, competency_prerequisite (historisé), competency_curriculum_map |
| Items | item (une ligne par version, lignée par template_key), item_flag |
| Boucle | checkin, weekly_plan, plan_action, plan_action_member, proof, mini_lesson, department_decision (D1 refonte) |
| Événements | assessment_event (append-only), audit_log (append-only) |
| Projections | student_competency_ability, assessment_session, item.difficulty_elo / n_responses |
| Rapports | report |
| Technique | consumed_token, alembic_version |

---

## 12. Hors périmètre (confirmé)

Tuteur IA conversationnel élève ; B2C ; réécriture du front ; facturation au-delà du modèle de données.
