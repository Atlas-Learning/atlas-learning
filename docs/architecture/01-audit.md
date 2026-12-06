# 01 — Audit de l'existant

**Base auditée** : branche `claude/charming-hopper-vjphv7` (19 commits de « refonte » au-dessus de `main` `97773c3`, non fusionnés dans `main` au 2026-12-06), fusionnée dans la branche de session. La version précédente de cet audit portait sur `main` seul et concluait à tort que la démo manquait : elle est corrigée ici.
**Suite rejouée** : **565 verts, 1 skippé** sur la branche ; **570 verts** après le correctif Q10 (section 8, D5). `make demo-reset` rejoué sur SQLite : succès.

---

## 1. L'état « connu » du brief, confronté au repo

| Affirmation du brief | Constat | Écart |
|---|---|---|
| Plus de 460 tests | 566 collectés, 565 verts, 1 skip (concurrence Postgres, dé-skippé en CI). | Conforme. |
| Docker Compose derrière Caddy | `deploy/prod/` : Caddy, Keycloak, 2 Postgres, crons, Terraform OCI. | Conforme. |
| Démo en 5 écrans | Parcours démo de la refonte : E1 plan de la semaine → E2 check-in projeté → E3 groupe et mini-leçon → E4 carte de preuve → S3 élève « débloqué ». 31 pages Next.js au total. | Conforme si « 5 écrans » = ce parcours. |
| Seed 3 classes / ~75 élèves / 6-8 semaines | `make demo-reset` : 1 groupe, **2 écoles, 2 classes, 36 élèves** (4B : 26 élèves, 6 semaines ; 4A : 10 élèves, 2 semaines), 3 014 réponses, 20 check-ins, 8 plans, 32 actions, 108 preuves, 21 leçons. | Ordre de grandeur plus petit que le brief. Paramétrable (`--students`, `--weeks`). |
| `make demo-reset` | `04_code/Makefile` : `test`, `migrate`, `demo-reset`. | Conforme. |
| Étape 5 : maîtrise qui évolue en direct | Pendant le check-in : `GET /checkins/{id}/progress` renvoie des compteurs anonymes et une tuile par élève. En fin de session élève : écran S3 compare la trajectoire avant/après et met en avant ce qui vient d'être débloqué. Pas de delta Elo par item renvoyé à l'élève. | Conforme à l'esprit. Le delta par réponse n'est pas exposé (02 §7.1 le propose). |
| Rendu AR déterministe, 37 gabarits, 300/300 | `src/items/arabic_deterministic.py` : 37 gabarits d'énoncé, `coverage()` = 300/300, proposition puis validation linguiste. 300 items actifs, 300 avec clé de gabarit, 300 AR validés sur la base de démo. | Conforme. |
| L'IA sert uniquement à générer des exercices | La banque servie est **100 % déterministe** (EN et AR). Le LLM subsiste pour : brouillons d'items hors gabarit, traduction AR hors gabarit (dont un appel synchrone dans l'API), juge de validation (script). | Conforme. Détail §5. |

Conclusion : le code de la branche correspond au brief. Le seul écart factuel est la taille du seed.

---

## 2. Carte des modules

```
04_code/
  src/
    api/          app.py (2 615 l., 110 routes, un seul fichier) · session_service · views_service (790 l.)
                  checkin_service · plan_service · proof_service · lesson_service · curricula_service
    engine/       elo.py (pur) · selection.py (pur) · stopping.py (pur) · service.py (on_response, transaction)
    graph/        validator.py (DAG)
    restitution/  aggregate · scale · diagnosis · plan (purs) · proof · tutor · remediation (→ llm, orphelin)
    items/        deterministic (32 générateurs EN) · arabic_deterministic (37 gabarits AR) · templates (lignées, régénération)
                  difficulty · generation (→ llm) · arabic (→ llm, hors gabarit) · review (états, flags, supersede) · review_queue · quarantine
    llm/          client.py (Protocol + GroqClient + Fake)
    models/       base (enums) · competency · curriculum (frameworks en table) · item (+ItemFlag) · measurement · session
                  org (+DeptLeadScope) · checkin · plan (WeeklyPlan, PlanAction, Member, Proof) · lesson · audit · token
    rbac/         auth (HMAC) · authz (10 rôles) · oidc · single_use · grants
    rostering/    google · oneroster · oneroster_csv · wonde · directory · sync · scheduler · mapping
    compliance/   audit, export, erase, legal hold        licensing/  onboarding/  notify/ (+weekly_plan)
  alembic/        32 migrations (0001 → 0031), round-trip testé en CI sur Postgres
  demo/           seed_demo_school.py (six semaines de boucle)
  scripts/        36 scripts + scripts/analysis/ (DIF, item fit, fidélité, invariance, speededness)
  tests/          72 fichiers, 566 tests
  web/            Next.js 14, 31 pages, composants domaine, api.ts, types.ts alignés à la main
  deploy/         compose prod, Caddy, Keycloak, Terraform OCI, crons
docs/refonte/     spec de la refonte (produit, rôles, modèle, plan en 5 phases, questions, maquettes)
CLAUDE.md         10 invariants du dépôt
```

Volumes : `src` 12 735 lignes, `tests` 13 086, `src/api` 4 930.

### 2.1 Sens des dépendances constaté

```
api/app.py ──► session_service ──► engine/service ──► engine/elo (pur) + models
   ├──► checkin_service ──► session_service                ├──► plan_service ──► restitution/plan (pur) + models
   ├──► proof_service, lesson_service, curricula_service   ├──► views_service ──► restitution/{diagnosis,scale,aggregate} + models
   ├──► items/{review, review_queue, templates}            ├──► items/arabic ──► llm/client   (POST /admin/arabic/{id}/propose)
   └──► compliance, licensing, onboarding, rostering, notify, rbac
restitution/remediation ──► items/generation ──► llm/client   (aucun appelant : orphelin)
```

Déjà pur et réutilisable tel quel dans un `core/` : `engine/elo`, `engine/selection`, `engine/stopping`, `restitution/diagnosis`, `restitution/scale`, `restitution/aggregate`, `restitution/plan`, `graph/validator`, `items/difficulty`, `items/deterministic`, `items/arabic_deterministic`.

Mélangent domaine, persistance et présentation : `engine/service.py`, `api/views_service.py` (requêtes, règle de maîtrise, wording curriculaire EN/AR), `api/app.py` (auth, routes, règles d'accès, payloads), les cinq `*_service.py` (cas d'usage + requêtes, acceptable).

---

## 3. Modèle de données actuel

| Table | Rôle | Remarques vs cible |
|---|---|---|
| `competency`, `competency_prerequisite` | graphe neutre : 32 nœuds, arêtes HARD/SOFT pondérées | `subject` enum à une valeur. Pas de jeu de compétences versionné. Poids d'arêtes écrasés à la ré-estimation (pas d'historique). |
| `curriculum_framework` (table, 0030), `curriculum_standard`, `competency_curriculum_map` | frameworks importables (brouillon → publié), standards, correspondances type + confiance, `suggested`, revue | **Principe 6 largement tenu.** Import = standards et correspondances (CSV/JSON). Le graphe lui-même (nœuds, arêtes) n'est importable que par `seed_referentiel.py`. |
| `item` (+ `origin`, `template_key`, `version`, `supersedes_id`, `calibration_reset_at`, `owner_school_id`), `item_flag` | banque, lignées de versions, signalements | **Principe 4 largement tenu** : une version = une ligne ; `supersede` crée la suivante et retire l'ancienne ; Elo porté par la ligne. Reste : `review.edit` et `set_arabic` modifient le contenu **sans garde de statut** (un item `active` reste éditable en place) ; aucune interdiction DB. |
| `response` (+ `selected`, `language`) | réponse brute, append-only par convention | Pas de séquence totale, pas d'état avant/après, pas de version de paramètres, `competency_id` et `session_id` sans FK. |
| `student_competency_ability` | état Elo élève × compétence | **État mutable, pas de projection ni de rejeu.** |
| `assessment_session` (+ `checkin_id`) | session, locale, cibles, raison d'arrêt | OK. |
| `checkin`, `weekly_plan`, `plan_action`, `plan_action_member`, `proof`, `mini_lesson` | boucle hebdomadaire enseignant | `proof` fige `before_*` à la création de l'action : premier **snapshot** auditable. |
| `organization` → `school` (+ réglages mail) → `classroom` (+ `grade`) → `student` | tenant | OK. Pas de table d'abonnement (`organization.seats` seul). |
| `app_user`, `membership`, `dept_lead_scope`, `teacher_classroom`, `student_classroom`, `parent_student` | identités, 10 rôles | super_admin, it_admin, ped_admin, teacher, parent, student, linguist, dept_lead, group_admin, content_reviewer. |
| `audit_log`, `consumed_token`, `tenant_integration`, `roster_run` | audit, anti-rejeu, rostering | OK. |

---

## 4. Flux d'une session d'évaluation

Deux entrées, un seul moteur :

```
Entrée A (élève seul)       POST /sessions {student_id, locale, target_competency_ids?}
Entrée B (check-in classe)  POST /classrooms/{id}/checkins {kind, competency_ids?, student_ids?}
                            → code 4 chiffres → POST /checkins/join {code, locale} → start_session(... checkin_id)

GET /sessions/{id}/next-item
  └─ _build : active_pool (+ filtre AR validé si locale=ar, Q10) ∩ cibles ; abilities ; arêtes HARD
  └─ should_stop (confiance ≥ 0.75 partout | 25 items | 1 200 s) → select_next → contenu SANS "answer"

POST /sessions/{id}/responses {item_id, selected, lang, response_time_ms}
  └─ grade_answer (serveur) → submit_response (409 si terminée ou déjà répondu ; id déterministe uuid5)
  └─ on_response (UNE transaction, FOR UPDATE ordonné) : update_elo → confidence → item.difficulty_elo
     (gelé 20 réponses) → propagate 1 saut → INSERT response(selected, language)
  └─ audit → item suivant + was_correct

POST /checkins/{id}/close
  └─ full     : plan_service → restitution/plan (pur) → WeeklyPlan + 2-4 PlanAction (groupes par cause racine)
  └─ targeted : proof_service → Proof par élève (before figé / after / IC / outcome)
```

Vérifié : aucun import LLM sur ces chemins ; correction serveur ; idempotence ; `progress` d'un check-in sans identifiant d'élève (test explicite).

---

## 5. Où un LLM est appelé

| Emplacement | Modèle | Moment | Gate humain | Verdict |
|---|---|---|---|---|
| `items/generation.py` via scripts | Groq llama-3.3-70b | hors ligne | revue → linguiste → `promote_to_active` | Coulisses. **Inutilisé pour la banque courante** (300/300 déterministes). |
| `items/arabic.py` via `scripts/translate_bank_ar.py` et **`POST /admin/arabic/{id}/propose`** | ALLaM-2-7b via Groq | hors ligne + **synchrone dans l'API** | gate `validate_arabic` (fidélité déterministe) + linguiste | Coulisses. Réservé aux items hors gabarit. Appel synchrone = dette D7. |
| `scripts/validate_bank.py` | gpt-oss-120b (juge) | hors ligne | oui | Coulisses. |
| `restitution/remediation.py` | injectable | **aucun appelant** (tests seulement) | n/a | Orphelin. Q14. |
| `curricula_service.suggest_mappings` | aucun (lexique + grade) | | | Déterministe, conforme. |
| Chemin d'évaluation, plan, preuve, tuteur | aucun | | | **Principe 1 tenu.** |

Garde-fou PII : prompts limités à compétence + contexte (tests `FakeLLMClient.calls`).

---

## 6. Déterminisme et rejouabilité

Ce qui tient : maths pures testées au chiffre ; `response` jamais mise à jour ; `proof.before_*` figé ; une réponse ne dépend que de l'état courant (ability, difficulté, compteurs, arêtes).

Ce qui empêche « même historique en entrée, même résultat en sortie » :
1. **Pas d'ordre total** : `response.created_at` à la microseconde, pas de séquence. L'ordre entre élèves change la difficulté des items.
2. **Pas de snapshot des paramètres** par réponse : poids d'arêtes (`weight_version` écrasé), constantes du moteur, version du contenu servi (la lignée existe, mais `response.item_id` pointe la ligne, et `review.edit` peut encore modifier cette ligne en place).
3. **Pas d'outil de rejeu** : rien ne reconstruit `student_competency_ability` ni `item.difficulty_elo` depuis `response`. La propriété n'est donc pas testée.
4. `calibration_reset_at` remet les compteurs d'un item à zéro **sans trace de l'état d'avant** : non rejouable.
5. `erase_student` supprime physiquement ses réponses : la calibration des items a consommé ces réponses, le rejeu global devient impossible (Q11, décidé : pseudonymisation par défaut).
6. **Départage non déterministe dans la sélection** (trouvé à l'étape 0 en figeant les contrats d'API) : `session_service._build` construit les candidats depuis `set(by_comp)`, un ensemble d'UUID, et `pick_competency` prend le premier minimum à égalité de (confiance, n_direct). L'ordre d'itération d'un ensemble d'UUID dépend des valeurs des identifiants : deux bases seedées à l'identique servent des items différents à la première égalité. Dans une même base le comportement est stable, mais « même historique en entrée, même résultat en sortie » suppose un départage par une clé métier (code de compétence), pas par l'ordre mémoire.

---

## 7. Tests

| Domaine | Couverture | Manques |
|---|---|---|
| Moteur pur (elo, selection, stopping, service, concurrence PG) | très bonne | aucun test de rejeu |
| Boucle enseignant (checkins, plan, proof, lessons, weekly_plan_mail, demo_seed) | bonne, déterminisme du plan testé | |
| Items (deterministic, arabic_deterministic, templates, flags, review, review_queue, quarantine) | bonne | garde d'édition d'un item publié |
| Curriculum (curricula, curriculum_views, crosswalk_pipeline) | bonne | import de nœuds/arêtes |
| Sécurité / tenant (rbac, rbac_a1_api, role_grants, oidc, soft_delete, parent, guardians) | bonne | invariant 4 testé explicitement depuis l'étape 0 |
| Conformité (compliance, retention, legal_hold, audit, timezone, migrations) | bonne | export des nouvelles tables (plan, proof, checkin) et des données pédagogiques |
| Contrats d'API | 23 snapshots de forme (`tests/test_api_contracts.py`, étape 0) | — |
| Frontières de modules | **aucun** | lint d'imports |

---

## 8. Dette identifiée

🔴 bloque un principe du brief · 🟠 risque produit ou sécurité · 🟡 hygiène. ✅ = traité dans cette session.

| # | Sév. | Constat | Où |
|---|---|---|---|
| D1 | 🔴 | État de maîtrise mutable, pas de journal ordonné ni de rejeu | `engine/service.py`, `student_competency_ability` |
| D2 | 🟠 | Lignées de versions en place, mais `review.edit` / `set_arabic` modifient un item publié en place, et aucune interdiction DB | `items/review.py` |
| D3 | 🟠 | Frameworks en table, mais le graphe (nœuds, arêtes, jeu de compétences) n'est ni versionné ni importable par l'API ; `Subject` enum | `models/competency.py`, `scripts/seed_referentiel.py` |
| D4 | 🔴 | Un seul fichier de routes (110 routes, 2 615 l.), payloads en dicts, pas de version d'API | `api/app.py` |
| D5 | ✅ | Item signalé par le linguiste restait `active` et servi, y compris en AR | corrigé : quarantaine par la machine à états + filtre AR validé en session AR (`tests/test_linguist_flag_quarantine.py`, 5 tests) |
| D6 | 🟠 | `GET /admin/export` exporte structure et comptes, pas les réponses, abilities, plans, preuves | `compliance/service.py` (inchangé par la refonte, contrairement à `docs/refonte/03` §Rétention) |
| D7 | 🟠 | Appel LLM synchrone dans une requête HTTP | `POST /admin/arabic/{id}/propose` |
| D8 | 🟠 | Données de démo synthétiques possibles dans un tenant de prod (`PROVISION_ON_BOOT`, seeds) | `demo/`, `scripts/` |
| D9 | 🟠 | Pas de modèle d'abonnement | `models/org.py` |
| D10 | ✅ | `web/README.md` et README racine réalignés (étape 0) | docs |
| D11 | 🟡 | `restitution/remediation.py` orphelin | |
| D12 | 🟡 | FK manquantes (`response.competency_id`, `response.session_id`), statuts en string libre | `models/measurement.py`, `models/session.py` |
| D13 | 🟡 | CSP `unsafe-inline` ; `src/api/static/index.html` legacy (CI passée en 3.12 à l'étape 0) | Caddyfile |
| D14 | 🟡 | Jetons HMAC maison (non JWT) : frein pour MCP/OAuth | `rbac/auth.py` |
| D15 | ✅ | La branche de refonte n'était pas fusionnée dans `main` (état déployé par le compose) | fusionnée le 2026-12-06 (Q16) |
| D17 | 🟠 | Départage à égalité par ordre d'itération d'un `set` d'UUID dans la sélection (§6 point 6) : non reproductible entre bases | `api/session_service.py:_build`, `engine/selection.py:pick_competency` |
| D16 | 🟡 | Réhabilitation d'un item publié puis signalé : `validate_arabic` refuse un item `quarantined` (409). Le chemin « corriger l'AR → revalider → réactiver » passe donc par `promote` direct, hors écran linguiste | `items/review.py:validate_arabic` |

---

## 9. Déjà conforme, à ne pas reconstruire

- Moteur, sélection, arrêt, diagnostic causal, générateur de plan, restitution : purs et testés.
- Banque 100 % déterministe EN + AR, lignées de versions, régénération au gabarit, file de revue unique.
- Frameworks curriculaires en table, import, suggestion déterministe, publication gardée.
- Boucle hebdomadaire complète (check-in → plan → leçon → re-mesure → preuve) avec snapshots.
- RBAC 10 rôles, attribution hors roster, isolation tenant testée, audit, rétention, legal hold.
- Déploiement, migrations réversibles, `make demo-reset`, 10 invariants écrits dans `CLAUDE.md`.
