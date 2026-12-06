# 01 — Audit de l'existant

**Base auditée** : commit `97773c3` (main), 2026-12-06. Lecture seule : aucun fichier de `04_code/` modifié.
**Suite de tests rejouée** : `455` collectés, **454 verts, 1 skippé** (test de concurrence Postgres, dé-skippé en CI). Durée : 23 s sur SQLite.

---

## 1. L'état « connu » du brief, confronté au repo

| Affirmation du brief (§2) | Constat dans le repo | Écart |
|---|---|---|
| Plus de 460 tests | 455 collectés, 454 verts. Le README dit 451. | Mineur. Chiffres à réaligner. |
| Docker Compose derrière Caddy | `04_code/deploy/prod/` : Caddy (TLS, `/api/*` → FastAPI, reste → Next), Keycloak + 2 Postgres, crons (backup, quarantaine, rétention, rostering). Terraform OCI. | Conforme. |
| Démo en 5 écrans | Le front liste **10 écrans** pour 5 personas (web/README.md). Parcours P0 = vue classe → fiche élève → diagnostic causal → remédiation. | Le « 5 écrans » n'est pas documenté tel quel. À préciser (voir 04 Q12). |
| Seed 3 classes / ~75 élèves / 6-8 semaines | `scripts/provision_demo.py` : 1 org, 1 école, **1 classe, 12 élèves**, pas d'historique. `scripts/seed_demo_movements.py` : base SQLite fraîche, 6 compétences, réponses « avant » (J-40) / « après » (J-3). | **Absent du repo.** Soit non commité, soit sur une autre machine. |
| `make demo-reset` | **Aucun Makefile** dans le repo. | Absent. |
| Étape 5 : maîtrise qui évolue en direct pendant la session | `web/app/student/page.tsx` : phases intro → question → feedback → done. Le retour est `was_correct` par item, et un compteur de compétences pratiquées en fin de session. Aucun affichage d'ability/confiance en cours de session, aucun polling. | **Absent du repo.** |
| Rendu AR déterministe, 37 gabarits, couverture 300/300 | Le générateur déterministe (`src/items/deterministic.py`) couvre **32 compétences en EN** (32 fonctions enregistrées). L'arabe est produit par **LLM** (ALLaM via Groq, `src/items/arabic.py`) puis validé par un linguiste humain avec un gate de fidélité déterministe (nombres, structure MCQ, tokens latins, glyphes). | **Divergence.** L'AR n'est pas rendu par gabarits dans ce repo. |
| L'IA sert uniquement à générer des exercices | Vrai pour le chemin d'évaluation. En plus : traduction AR (brouillon), juge de validation de banque (script), remédiation générée (module présent, non branché à l'API). | Conforme à l'esprit. Détail §5. |

Conclusion : le code en main est **en retard sur l'état décrit** pour la démo (seed, Makefile, écran « maîtrise en direct », gabarits AR). Il faut savoir si ce travail existe ailleurs avant de planifier (04 Q12).

---

## 2. Carte des modules

```
04_code/
  src/
    api/          app.py (1 476 l., 62 routes, un seul fichier) · session_service.py · views_service.py (721 l.)
    engine/       elo.py (pur) · selection.py (pur) · stopping.py (pur) · service.py (on_response, transaction)
    graph/        validator.py (DAG)
    restitution/  aggregate.py · scale.py · diagnosis.py (purs) · proof.py · tutor.py · remediation.py (→ llm)
    items/        deterministic.py (fractions) · difficulty.py · generation.py (→ llm) · arabic.py (→ llm) · review.py · quarantine.py
    llm/          client.py (Protocol + GroqClient + Fake)
    models/       base · competency · curriculum · item · measurement · session · org · audit · token
    rbac/         auth.py (HMAC) · authz.py · oidc.py · single_use.py
    rostering/    google · oneroster · oneroster_csv · wonde · directory · sync · scheduler · mapping
    compliance/   service.py (audit, export, erase, legal hold)
    licensing/    seats
    onboarding/   onboard_tenant
    notify/       email + templates
  alembic/        20 migrations (0001 → 0020), round-trip testé en CI sur Postgres
  scripts/        27 scripts + scripts/analysis/ (DIF, item fit, fidélité, invariance, speededness)
  tests/          58 fichiers, 455 tests
  web/            Next.js 14, 25 pages (~2 600 l. TSX), client api.ts, types.ts alignés à la main
  deploy/         compose prod, Caddy, Keycloak realm, Terraform OCI, crons
```

Volumes : `src` 8 112 lignes, `tests` 9 361, `scripts` 4 074.

### 2.1 Sens des dépendances constaté

```
api/app.py ──► session_service ──► engine/service ──► engine/elo (pur)
   │                 │                  │
   │                 └──► items/quarantine.active_pool    └──► models (SQLAlchemy)
   ├──► views_service ──► restitution/{diagnosis,scale,aggregate} (purs) + models
   ├──► items/review, items/arabic ──► llm/client
   ├──► compliance, licensing, onboarding, rostering, notify, rbac
   └──► restitution/proof (lit Response + abilities)
restitution/remediation ──► items/generation ──► llm/client   (non appelé par l'API)
```

Ce qui est déjà pur et sans dépendance (réutilisable tel quel dans un `core/`) :
`engine/elo.py`, `engine/selection.py`, `engine/stopping.py`, `restitution/diagnosis.py`, `restitution/scale.py`, `restitution/aggregate.py`, `graph/validator.py`, `items/difficulty.py`, `items/deterministic.py`.

Ce qui mélange domaine et persistance : `engine/service.py` (orchestration + verrous + écriture), `api/views_service.py` (requêtes, règles de maîtrise, wording curriculaire EN/AR, payloads), `api/app.py` (auth, routes, règles d'accès, payloads).

---

## 3. Modèle de données actuel

| Table | Portée | Rôle | Remarques vs cible |
|---|---|---|---|
| `competency` | globale | nœud du graphe (code, labels EN/AR, grade, prior, statut) | `subject` est un enum à une valeur (MATH). Pas de notion de « jeu de compétences » ni de version du graphe. |
| `competency_prerequisite` | globale | arête HARD/SOFT, `correlation_strength`, `weight_source`, `weight_version` | Pas d'historique des poids : une ré-estimation écrase. |
| `curriculum_standard`, `competency_curriculum_map` | globale | crosswalk (type EXACT/PARTIAL/BROADER/PREREQ/ENRICH + confiance H/M) | **Frameworks = enum Python/Postgres** (CCSS_M, UK_NC, MOE_UAE). Ajouter CBSE = migration + code. |
| `item` | globale | contenu EN/AR JSON, `difficulty_prior`, `difficulty_elo`, `n_responses`, statut, provenance | **Pas de version.** `difficulty_elo` mute en place. `content_en` modifiable à tout statut via `review.edit`. Pas de `tenant_id`. |
| `response` | école | réponse brute, append-only par convention | Pas d'`item_version`, pas d'état avant/après, pas de séquence totale, `competency_id` et `session_id` sans FK. |
| `student_competency_ability` | école | état Elo élève × compétence (ability, n_direct, confiance) | **État mutable**, pas une projection : aucun outil de recalcul. |
| `assessment_session` | école | session (statut string, locale, cibles, raison d'arrêt) | OK. |
| `organization` → `school` → `classroom` → `student` | tenant | hiérarchie, `seats`, `curriculum_view`, soft delete, legal hold | OK. Pas de table d'abonnement. |
| `app_user`, `membership`, `teacher_classroom`, `student_classroom`, `parent_student` | tenant | identités SSO, 7 rôles | Rôles : super_admin, it_admin, ped_admin, teacher, parent, student, linguist. |
| `tenant_integration`, `roster_run` | tenant | rostering | OK. |
| `audit_log` | tenant | journal append-only qui/quoi/quand | OK, sans PII. |
| `consumed_token` | globale | anti-rejeu liens magiques | OK. |

Conventions respectées partout : UUID PK, timestamptz (migration 0016), enums natifs PG émulés sur SQLite, soft delete, FK ON DELETE explicites.

---

## 4. Flux d'une session d'évaluation (tel que codé)

```
POST /sessions {student_id, target_competency_ids?, locale}
  └─ _authorize_student (RBAC serveur, soft delete filtré)
  └─ start_session : INSERT assessment_session + audit "session.create"

GET /sessions/{id}/next-item
  └─ _build : active_pool (items active non supprimés) ∩ cibles ; abilities élève ; arêtes HARD
  └─ should_stop (confiance ≥ 0.75 sur toutes les cibles | 25 items | 1 200 s)
  └─ select_next : compétence la moins confiante (redirection vers prérequis HARD < 1300),
                   item le plus proche de l'ability, jamais vu si possible
  └─ renvoie content_en / content_ar SANS la clé "answer"

POST /sessions/{id}/responses {item_id, selected, lang, response_time_ms}
  └─ grade_answer : correction serveur (égalité stricte avec content[lang].answer)
  └─ submit_response : refus si session terminée (409), anti double-submit (409),
                       response_id déterministe = uuid5(session, item)
  └─ on_response (UNE transaction, SELECT FOR UPDATE ordonné) :
        update_elo(ability, difficulté) → ability.n_direct++ → confidence
        item.difficulty_elo mis à jour (gelé pendant 20 réponses de burn-in)
        propagate 1 saut vers voisins moins confiants (×0.4×poids)
        INSERT response (append-only)
  └─ audit "response.submit" → renvoie l'item suivant + was_correct
```

Points forts vérifiés : aucun import LLM sur ce chemin ; correction côté serveur ; idempotence ; verrouillage déterministe anti-deadlock ; `response.language` tracé (C-0).

---

## 5. Où un LLM est appelé

| Emplacement | Modèle | Moment | Validation humaine | Verdict |
|---|---|---|---|---|
| `items/generation.py` via `scripts/generate_bank.py`, `generate_items_demo.py` | Groq llama-3.3-70b | hors ligne (scripts) | oui : `review.approve` → linguiste → `promote_to_active` | Coulisses. La banque actuelle vient du générateur déterministe, pas du LLM. |
| `items/arabic.py` via `scripts/translate_bank_ar.py` et **`POST /admin/arabic/{id}/propose`** | ALLaM-2-7b via Groq | hors ligne + **appel synchrone dans l'API** (console linguiste) | oui : gate `validate_arabic` (fidélité déterministe) + linguiste | Coulisses. L'appel synchrone dans une requête HTTP est une dette (timeout, dépendance réseau). |
| `scripts/validate_bank.py` | gpt-oss-120b (juge) | hors ligne | oui | Coulisses. |
| `restitution/remediation.py` | injectable | **jamais appelé par l'API** (tests seulement). `POST /remediation/preview` sert un item actif de la banque. | n/a | Module mort côté produit. À garder ou supprimer. |
| Chemin d'évaluation (`sessions/*`, `engine/*`, `views_service`) | aucun | | | **Conforme au principe 1.** |

Garde-fou PII : les prompts ne contiennent que compétence + contexte (tests `FakeLLMClient.calls`). Vérifié.

---

## 6. Déterminisme et rejouabilité : ce qui tient, ce qui manque

Ce qui tient :
- Toutes les maths sont pures et testées au chiffre (`test_elo`, `test_selection`, `test_stopping`, `test_restitution`).
- `response` est le journal brut, jamais mis à jour.
- Le résultat d'une réponse ne dépend que de : ability courante, difficulté courante de l'item, `n_direct`, `n_responses`, arêtes et poids courants.

Ce qui empêche aujourd'hui « même historique en entrée, même résultat en sortie » :
1. **Pas d'ordre total** sur `response` : `created_at` à la microseconde, pas de séquence. Deux réponses d'élèves différents sur le même item à la même microseconde donnent un rejeu ambigu (la difficulté de l'item dépend de l'ordre).
2. **Pas de snapshot des paramètres** au moment de l'événement : poids d'arêtes (`correlation_strength`, `weight_version`), constantes du moteur (K, burn-in, damping), version du contenu de l'item. Si un poids est ré-estimé, le rejeu diverge du vécu.
3. **Pas de version d'item** : un item édité après publication change la preuve de ce que l'élève a vu.
4. **Pas d'outil de rejeu** : aucun script ne reconstruit `student_competency_ability` ni `item.difficulty_elo` depuis `response`. Donc la propriété n'est pas testée.
5. **`erase_student` supprime ses `response`** (RGPD/PDPL). Correct pour l'élève, mais la calibration des items a consommé ces réponses : le rejeu global de la difficulté des items n'est plus reproductible après une suppression. À trancher (04 Q11).

---

## 7. Tests

| Domaine | Fichiers (tests) | Couverture |
|---|---|---|
| Moteur pur | elo (16), selection (14), stopping (6), service (6), engine_concurrency (18, PG) | Très bonne. |
| Restitution | restitution (19), views (6), mastery_flag_views (4), movement01-04 (18) | Bonne. |
| Items / AR | deterministic (11), difficulty (7), generation (8), review (7), quarantine (7), arabic (16), ar_latin_tokens (12), linguist_backoffice (15) | Bonne. |
| Curriculum | crosswalk_pipeline (19), curriculum_views (14), generate_crosswalk_md (4) | Bonne. |
| Sécurité / tenant | rbac (11), oidc (20), auth_flow (7), magic_link_replay (8), soft_delete_access (9), parent_access (8), guardians (6), prod_realm (7) | Bonne. |
| Rostering | rostering (18), google_directory (5), oneroster (5+4), wonde (4), scheduler (3), admin_rostering (5) | Bonne. |
| Conformité | compliance (6), retention (9), legal_hold_cli (4), audit (5), timezone_integrity (8), migrations (7) | Bonne. |
| Bout en bout | e2e_buyer_path (1), session_api (8), next_item_empty_bank (3) | Correcte. |

Manques pour la cible :
- Aucun **test de rejeu** (journal → projection identique à l'état vécu).
- Aucun **test de contrat d'API** (snapshot des payloads consommés par `web/lib/types.ts`). Une refonte interne peut casser le front sans test rouge.
- Aucun test que **l'item servi en session est celui qui a été validé** (versionnage absent).
- Aucun test de **frontière** (import d'un module interdit, par exemple `llm` depuis `engine`).
- Pas de test de l'export complet des données d'un élève (l'export actuel ne couvre pas les données pédagogiques, voir §8).

---

## 8. Dette identifiée

Classement : 🔴 bloque un principe du brief · 🟠 risque produit ou sécurité · 🟡 hygiène.

| # | Sév. | Constat | Où | Effet |
|---|---|---|---|---|
| D1 | 🔴 | État de maîtrise mutable, pas de projection ni de rejeu | `engine/service.py`, `student_competency_ability` | Principe 3 non tenu. |
| D2 | 🔴 | Items non versionnés ; `difficulty_elo` sur la ligne item ; `review.edit` sans garde de statut | `models/item.py`, `items/review.py` | Principe 4 non tenu. |
| D3 | 🔴 | Frameworks curriculaires en enum ; une seule matière en enum ; pas d'import générique | `models/base.py` (`CurriculumFramework`, `Subject`, `CurriculumView`) | Principe 6 non tenu. |
| D4 | 🔴 | Un seul fichier de routes (62 routes, 1 476 l.), payloads en dicts, pas de version d'API, pas de tags OpenAPI | `api/app.py` | Principe 2 fragile : l'API existe mais son contrat est implicite. |
| D5 | 🟠 | `POST /linguist/items/{id}/flag` met `ar_validated=False` mais laisse `status=active` ; `active_pool` ne filtre que le statut → **un item signalé reste servi, y compris en arabe** | `api/app.py:1421`, `items/quarantine.py:active_pool` | Risque de servir un item faux en AR. Correctif petit. |
| D6 | 🟠 | `GET /admin/export` exporte structure et comptes, **pas les réponses ni les abilities** | `compliance/service.py:export_tenant` | « Export des données d'un élève » (principe 7) incomplet. |
| D7 | 🟠 | Appel LLM synchrone dans une requête HTTP | `POST /admin/arabic/{id}/propose` | Timeout, couplage réseau, pas de file. |
| D8 | 🟠 | MAJ-3 de la revue 2026-07-12 toujours ouvert : réponses synthétiques possibles dans un tenant de prod | `scripts/seed_demo_movements.py`, `PROVISION_ON_BOOT` | Pollue le journal avant pilote. |
| D9 | 🟠 | Pas de modèle d'abonnement (seulement `organization.seats`) | `models/org.py` | Hors périmètre code, mais le modèle de données est demandé. |
| D10 | 🟡 | `web/README.md` décrit un login par mot de passe + MFA TOTP ; le code est SSO-only depuis la migration 0013 | `web/README.md` | Doc fausse pour qui reprend le projet. |
| D11 | 🟡 | `restitution/remediation.py` et `generate_remediation` ne sont appelés nulle part en prod | `restitution/remediation.py` | Code mort ou futur ; à décider. |
| D12 | 🟡 | `response.competency_id` et `response.session_id` sans FK ; `assessment_session.status` en string libre | `models/measurement.py`, `models/session.py` | Intégrité référentielle faible. |
| D13 | 🟡 | Contrainte Python 3.9 en CI ; `src/api/static/index.html` legacy avec `unsafe-inline` dans la CSP | `.github/workflows/ci.yml`, `Caddyfile` | Freine la stack ; CSP affaiblie. |
| D14 | 🟡 | Jetons de session HMAC maison (`rbac/auth.py`) plutôt que JWT standard | `rbac/auth.py` | Fonctionnel et testé ; non interopérable (MCP, OAuth). |
| D15 | 🟡 | Chiffres de tests désynchronisés (README 451, brief 460+, réel 454) | README | Crédibilité en due diligence. |

---

## 9. Ce qui est déjà conforme et ne doit pas être reconstruit

- Moteur Elo, sélection, arrêt, diagnostic causal, restitution : purs, testés, documentés (Manuel Technique de Mesure, pont Rasch exact).
- Aucun LLM sur le chemin d'évaluation. Correction serveur. Idempotence et verrous.
- `response` append-only avec langue servie. `audit_log` append-only sans PII.
- Hiérarchie tenant, RBAC serveur 7 rôles, soft delete filtré partout, legal hold, rétention, suppression dure d'un élève.
- Pipeline items : états stricts (ai_generated → human_reviewed → linguist_validated → active ↔ quarantined), gate de fidélité AR déterministe, quarantaine réversible.
- Crosswalk : type + confiance, wording fermé anti-sur-claim, politique de claims opposable.
- Déploiement : compose + Caddy + Keycloak, migrations testées en round-trip sur Postgres.
- Scripts d'analyse psychométrique prêts (DIF, item fit, fidélité, invariance, speededness).
