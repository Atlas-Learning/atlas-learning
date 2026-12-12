# 02 — Rôles et écrans

## Rôles

Base : enum `Role` dans `src/models/base.py`, portée via `Membership` (`organization_id`, `school_id`) dans `src/models/org.py`, contrôles dans `src/rbac/authz.py`.

| Persona | Rôle | Portée | Connexion | Statut |
| --- | --- | --- | --- | --- |
| Super admin | `super_admin` | Global | Lien magique | Existe |
| Relecteur de contenu | `content_reviewer` | Global, banque d'items | Lien magique (`/admin/request-link`) ou SSO | Créé (`0024`), onboarding `scripts/onboard_staff.py` |
| Linguiste | `linguist` | Global, arabe de la banque | Lien magique | Existe |
| Admin IT de l'école | `it_admin` | Organisation ou école | SSO OIDC | Existe |
| Direction | `ped_admin` | École | SSO | Existe |
| Enseignant | `teacher` | Ses classes (`TeacherClassroom`) | SSO | Existe |
| Élève | `student` | Lui-même | SSO + code de check-in | Existe, code à ajouter |
| Parent | `parent` | Ses enfants (`ParentStudent`) | Lien magique | Existe |
| Coordinateur maths | `dept_lead` | École + liste de niveaux | SSO, ou lien magique sans SSO | Créé (A1) — attribué hors roster, voir `06` |
| Admin groupe scolaire | `group_admin` | Organisation (toutes ses écoles) | SSO, ou lien magique sans SSO | Créé (A1) — attribué hors roster, voir `06` |

## Matrice d'accès aux nouveaux objets

L = lecture, E = écriture, — = aucun accès.

| Objet | teacher | dept_lead | ped_admin | group_admin | it_admin | super_admin | content_reviewer | linguist |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CheckIn de sa classe | E | L (ses niveaux) | L (son école, Q19) | — | — | L | — | — |
| WeeklyPlan, PlanAction | E (ses classes) | L (ses niveaux) | L (son école, Q19) | — | — | L | — | — |
| Proof par élève | L (ses classes) | L (ses niveaux) | L (son école, Q19) | — | — | L | — | — |
| Proof agrégée par niveau | L | L | L | L (par école) | — | L | — | — |
| DepartmentDecision | L | E | L | — | — | L | — | — |
| Adoption (usage par classe) | — | L | L | L (par école) | L | L | — | — |
| MiniLesson Atlas | L | L | — | — | — | E | E | E (arabe) |
| Item d'école (phase E) | E (les siens) | E (partage département) | — | — | — | E | E | E (arabe) |
| ItemFlag | E | E | — | — | — | E | E | E |
| CurriculumFramework, mapping | L (publié) | L | L | L | — | E | — | — |
| Choix du curriculum affiché par l'école (`POST /admin/curriculum`) | — | — | — | — | — | E (Q14) | — | — |
| Attribution dept_lead / group_admin (`/admin/roles`) | — | — | E (dept_lead de son école) | — | E (son organisation) | E | — | — |
| Réglages SSO, roster, rétention | — | — | — | — | E | E | — | — |

`ped_admin` ne voit jamais de résultat par enseignant ni par élève nominatif dans les vues agrégées (invariant 4). Il peut en revanche ouvrir une classe de son école et lire son plan et ses cartes de preuve (Q19, décision 2026-12-12) ; les écrans de direction restent par niveau, sans classement. Usage : MAU / QAU (Q18).

## Écrans

Chaque écran a sa maquette dans `maquettes/`. « Point de départ » = code existant à faire évoluer.

### Enseignant

**E1 · Cette semaine** — `maquettes/Main.dc.html`, version arabe `maquettes/Main-AR.dc.html` — livré (B5), vérification navigateur dans `07-tests-beta.md`
- Route : `/teacher` (redirige vers la classe par défaut) et `/teacher/[classroomId]/week`
- API : `GET /classrooms/{id}/plan?week=YYYY-MM-DD` (livré B2 ; 404 explicite = état vide), `GET /classrooms/{id}/proofs?since=` (B4)
- Acceptation :
  - affiche 2 à 4 `PlanAction` triées par nombre d'élèves débloquables ;
  - chaque action montre cause racine → compétence bloquée, la phrase « parce que », le badge mesuré / partiellement estimé, les membres ;
  - bandeau de la dernière preuve disponible ;
  - « Lancer un check-in » est l'action principale ;
  - compteur de boucles bouclées visible par l'enseignant seul ;
  - aucun plan : état vide qui propose le premier check-in.

**E2 · Check-in projeté** — `maquettes/Checkin.dc.html` — livré (B5)
- Route : `/teacher/[classroomId]/checkin/[checkinId]`
- API : `POST /classrooms/{id}/checkins` `{kind: "full" | "targeted", competency_ids?, student_ids?, action_id?}` → `{id, code, …}` ; `GET /classrooms/{id}/checkins` ; `GET /checkins/{id}` (code visible par l'enseignant seul) ; `GET /checkins/{id}/progress` ; `POST /checkins/{id}/close` — livrés (B1)
- Acceptation :
  - code à 4 chiffres affiché en grand, unique parmi les check-ins ouverts ;
  - `progress` ne renvoie que des compteurs (rejoints, en cours, terminés, absents) et une tuile anonyme par élève (invariant 5) ;
  - à la clôture, génération du plan (`full`) ou de la preuve (`targeted`) en moins d'une minute.

**E3 · Groupe et mini-leçon** — `maquettes/Group.dc.html` — livré (B5)
- Route : `/teacher/[classroomId]/actions/[actionId]`
- API : `GET /plan-actions/{id}`, `PATCH /plan-actions/{id}/members` `{add, remove}`, `POST /plan-actions/{id}/dismiss` (livrés B2) ; `GET /lessons/{id}`, `GET /lessons?competency_id=`, `POST /linguist/lessons/{id}/arabic`, `POST /linguist/lessons/{id}/validate`, `POST /lessons/{id}/activate` (livrés B3) ; `POST /plan-actions/{id}/done` → `{action, recheck}` puis `POST /checkins/{id}/start` pour ouvrir le re-check planifié (livrés B4)
- Point de départ : `web/components/DiagnosisBlock.tsx`, `RemediationModal.tsx`, `POST /remediation/preview`
- Acceptation :
  - liste des élèves avec l'erreur typique observée et l'état de la compétence racine ;
  - ajout ou retrait d'un élève enregistré avec l'auteur ;
  - mini-leçon en étapes, EN et AR, avec boutons projeter et imprimer ;
  - « Marquer comme enseignée » crée un check-in `targeted` planifié pour les membres.

**E4 · Carte de preuve** — `maquettes/Proof.dc.html` — livré (B5)
- Route : `/teacher/[classroomId]/actions/[actionId]/proof`
- API : `GET /plan-actions/{id}/proof` (livré B4 : `header {unlocked, rechecked, not_rechecked}`, par élève `before/after/ci/outcome/suggestion`, `loop_closed`) ; `GET /classrooms/{id}/proofs?since=` (bandeau E1 + `loops_closed`)
- Point de départ : `GET /schools/{school_id}/proof` (existant, niveau école)
- Acceptation :
  - par élève : position avant, position après, intervalle de confiance, état (débloqué, inchangé, non re-mesuré) ;
  - en-tête « X sur Y ont débloqué » calculé uniquement sur les élèves re-mesurés ;
  - suggestions pour les inchangés (cause en amont) et les absents (ajout au prochain re-check) ;
  - partage au coordinateur.

**E5 · Ma classe** — `maquettes/Class.dc.html` — matrice livrée (B5)
- Route : `/teacher/[classroomId]` (refonte de la page existante)
- API : `GET /classrooms/{id}/students`, `GET /classrooms/{id}/gaps` (existants)
- Acceptation : matrice élèves × compétences de l'unité avec 4 états (maîtrisé, prochaine étape, estimé, non mesuré), groupe de la semaine, compétences débloquées ce trimestre.

**E6 · Fiche élève** — `maquettes/Student-profile.dc.html` — fil causal et déblocages livrés (B5) ; aperçu famille livré (D4)
- Route : `/teacher/[classroomId]/s/[studentId]` (refonte)
- API : `GET /students/{id}/profile`, `/trajectory`, `/tutor` (existants)
- Acceptation : chaîne causale en héros (maîtrisé → cause racine → où ça se voit), maîtrise par compétence avec fourchette, historique des déblocages, aperçu du message famille.

**E7 · Exercise builder (phase E)** — `maquettes/Builder.dc.html` — livré (E1, E2)
- Route : `/teacher/lessons/new` (+ bibliothèque `/teacher/lessons`)
- API : `POST /school-items/check` (brouillon), `POST /school-items`, `GET /school-items`, `GET|PATCH|DELETE /school-items/{id}`, `POST /school-items/{id}/check` ; question de sortie `GET /sessions/{id}/exit-question`, `POST /sessions/{id}/exit-answer`
- Acceptation : compétence obligatoire, format (MCQ, NUMERIC, SHORT), réponse vérifiée par calcul quand c'est possible, unicité de la bonne réponse en MCQ, partage moi seul ou département, mention claire « hors mesure jusqu'à revue ».

### Élève

**S1 · Rejoindre** — `maquettes/Student-join.dc.html` — livré (B5)
- Route : `/student/join`
- API : `POST /checkins/join {code, locale?}` → `{session_id, checkin_id}` (crée une `AssessmentSession` liée au check-in ; idempotent : re-rejoindre renvoie la session ouverte) — livré (B1)
- Acceptation : compte SSO déjà connecté, refus clair si code inconnu, clos, ou si l'élève n'est pas dans la classe.

**S2 · Session** — `maquettes/Student-session.dc.html` — complété : progression en points (sans total ni score), expressions mathématiques isolées en LTR dans l'énoncé arabe (`MathText`), mention « pas de minuteur »
- Route : `/student` (existant)
- API : `GET /sessions/{id}/next-item`, `POST /sessions/{id}/responses` (existants)
- Acceptation : pas de minuteur, pas de score, progression en points, bascule AR, maths toujours LTR.

**S3 · Débloqué** — `maquettes/Student-unlocked.dc.html` — livré (B5)
- Fin de session : compétence débloquée mise en avant (or), puis « en progrès » et « prochaine étape ». Jamais de rouge, jamais de note.

### Parent

**P1 · Prochaine étape (mobile)** — `maquettes/Family.dc.html` — livré (D4)
- Route : `/parent/[studentId]` (refonte)
- API : `GET /parent/children` (existant) + `GET /students/{id}/family-summary?month=` (livré D4 ; parent lié, enseignant de l'élève pour l'aperçu E6, coordinateur, admins de l'école) ; envoi mensuel `scripts/send_family_update.py`, opt-in `school.family_mail_enabled`
- Acceptation : débloqué ce mois, en cours, activité de 5 min, EN/AR, aucun classement. Envoi mensuel par `src/notify/`.

### Coordinateur maths

**C1 · Revue de département** — `maquettes/Department.dc.html` — livré (D1)
- Route : `/department/[schoolId]?grade=4`
- API : `GET /schools/{id}/department-review?grade=&month=YYYY-MM` (dept_lead du niveau, super admin), `GET /schools/{id}/department-decisions?grade=` (enseignant du niveau, dept_lead, ped_admin, super admin), `POST /schools/{id}/department-decisions` `{grade, month?, text, root_cause_competency_id?}` (dept_lead) — livrés (D1)
- Acceptation : causes racines communes × classes avec effectifs, actions menées et effet mesuré par leçon et classe (sans nom d'enseignant), décision consignée, la revue suivante s'ouvre sur l'effet de la décision.

### Direction

**D1 · Preuves par niveau** — `maquettes/Leadership.dc.html` — livré (D2)
- Route : `/admin/[schoolId]/report` (refonte)
- API : `GET /schools/{id}/evidence`, `GET /schools/{id}/evidence-pack` (ped_admin, group_admin, super admin ; pas l'admin IT), `GET /schools/{id}/proof` (existant, conservé dans le document imprimable)
- Acceptation : enseignants actifs (total école), boucles bouclées, déblocages mesurés, tableau par niveau, pack de preuves exportable. Aucun résultat par enseignant.

**D2 · Classes et licences** — `maquettes/Licences.dc.html` — livré (D2)
- Route : `/admin/[schoolId]/classes` (refonte)
- API : `GET /schools/{id}/classes-usage` (ped_admin, it_admin, super admin) : sièges (`src/licensing/`), offre et pilote (`organization.stage / plan_label / pilot_*`, 0033), curriculum, statut d'usage par classe
- Acceptation : sièges utilisés / total, statut par classe (actif, enseignant invité, non démarré), dernier check-in. Usage seulement, pas de résultats.

### Groupe scolaire

**G1 · Vue multi-écoles** — `maquettes/School-group.dc.html` — livré (D3)
- Route : `/group/[organizationId]`
- API : `GET /organizations/{id}/overview?window_days=` (group_admin de l'organisation, super admin)
- Acceptation : par école : curriculum, niveaux, classes actives, déblocages par élève, causes communes entre écoles. Comparaison sur le graphe, jamais sur des scores bruts de curriculum.

### Admin IT

**I1 · SSO et roster** — `maquettes/IT-sso.dc.html` — livré (D5) : `GET /admin/sso`, `GET /admin/roster/warnings` en plus des existants ; opt-in du message famille (D4) par école
- Route : `/it` (refonte)
- API : `/admin/integration`, `/admin/rostering/sync`, `/admin/rostering/runs`, `/admin/setup` (existants)
- Acceptation : 4 étapes (OIDC, source de roster, domaines, accès parents), avertissements de synchronisation actionnables, test de connexion. Réglages du message hebdomadaire par école (`GET/PATCH /schools/{id}/settings`, livrés B6) à exposer ici.

**I2 · Données et conformité** — `maquettes/IT-data.dc.html` — livré (D5) : `GET /admin/data-governance`, `GET /admin/students?q=`, `GET /admin/students/{id}/export` en plus des existants ; rétention affichée = plafond réel (30 jours), pas le sélecteur de la maquette (Q21)
- Route : `/it/data`
- API : `/admin/export`, `/admin/students/{id}/erase`, rétention et legal hold (`src/compliance/`, `scripts/`)
- Acceptation : région d'hébergement, données collectées et non collectées, réglage de rétention, export et effacement par élève, documents fournisseurs. Les documents eux-mêmes sont `[À CLARIFIER]` (à rédiger).

### Équipe Atlas

**O1 · Écoles et pilotes** — `maquettes/Admin-tenants.dc.html` — livré (D6)
- Route : `/ops/tenants`
- API : `GET /ops/tenants`, `GET /ops/tenants/{id}/pilot`, `PATCH /ops/tenants/{id}/pilot` (super admin)
- Acceptation : étape commerciale par école (démo, onboarding, pilote semaine N, licence), classes en boucle hebdo, critères de succès du pilote avec leur état, brouillon de rapport de pilote.

**O2 · File de revue** — `maquettes/Admin-review.dc.html` (super admin et relecteur)
- Route : `/ops/review`
- API : `GET /ops/review?source=flag|validation|school|arabic`, `GET /ops/review/items/{id}`, `POST /ops/templates/{key}/quarantine`, `POST /ops/templates/{key}/regenerate` (super admin), `POST /items/{id}/transition`, `POST /items/{id}/reject`, `POST /items/flags/{id}/resolve` — livrés (A2–A4)
- Acceptation : une file unique, filtres par source, détail EN/AR côte à côte, regroupement par gabarit, quarantaine en masse, rappel du cycle de statuts. Le relecteur ne voit pas les actions réservées au super admin.

**O3 · Mapping d'un curriculum** — `maquettes/Admin-curriculum.dc.html`
- Route : `/ops/curricula/[frameworkId]`
- API : `POST /ops/curricula` (import), `GET/PUT /ops/curricula/{id}/mappings`, `GET /ops/curricula/{id}/coverage`, `POST /ops/curricula/{id}/publish`
- API livrée (C2, super admin uniquement) : `GET /ops/curricula` (liste + statut), `POST /ops/curricula` (import JSON `standards[]` ou `csv` brut `code,label_en[,label_ar][,grade_hint]` ; upsert par code sur un brouillon, refusé sur un framework publié), `GET /ops/curricula/{id}` (fiche + couverture détaillée), `GET/PUT/DELETE /ops/curricula/{id}/mappings` (la couverture détaillée ; PUT crée ou valide une ligne, qui sort de `suggested`), `POST …/no-match` (attendu revu sans correspondance dans le graphe, ou réouvert), `POST …/suggest` (relance la suggestion déterministe pour les attendus sans ligne), `GET …/coverage` (compteurs `reviewed / suggested / unmapped` + `publishable`), `POST …/publish` (409 tant qu'un attendu n'est pas revu), `POST …/unpublish` (les écoles retombent en vue ATLAS), `DELETE /ops/curricula/{id}` (409 si publié ou choisi par une organisation). Chaque ligne porte `preview_en/preview_ar` : le libellé exact que verra l'école. `GET /ops/curricula/{id}/preview?standard_id&alignment_type&confidence[&enrich_kind]` donne le même aperçu pour une ligne en cours d'édition.
- Écran livré (C3) : `web/components/CurriculaWorkbench.tsx` sur `/ops/curricula` (liste, import) et `/ops/curricula/[frameworkId]` (table, édition, publication). Le bouton « Publish » reste inactif tant que `publishable` est faux, avec le rappel de la règle ; « Delete draft » n'apparaît que si aucune organisation ne pointe le brouillon ; la suppression d'une ligne, le « no match » et la réouverture passent par l'API, jamais par un état local.
- Point de départ : `scripts/` du crosswalk, `data/crosswalk_fractions_draft.json`, `GET/POST /admin/curriculum`
- Acceptation : liste des référentiels avec statut brouillon / publié, table compétence ↔ attendu avec alignement et confiance, édition d'une ligne, aperçu du libellé vu par l'école, publication bloquée tant que la couverture n'est pas revue.

**O5 · Éditeur de mini-leçons** (hors spec, décision 2026-10-31) — `/ops/lessons`, `GET/POST /ops/lessons`, `PUT /ops/lessons/{id}` : relecteur et super admin rédigent et éditent les leçons avec la validation des fichiers ; couverture des racines (Q3) affichée.

**O4 · Validation de l'arabe** — `maquettes/Linguist.dc.html` — complété : contrôles automatiques détaillés par item (`checks` : nombres, nombres de l'énoncé, structure MCQ, mots latins, glyphes — bloquants ; glossaire — conseil), gabarit d'origine, glossaire EN → AR (`GET /linguist/glossary`, `src/items/glossary.py`, termes tirés des gabarits validés)
- Route : `/linguist` (refonte)
- API : `/linguist/queue`, `/linguist/items/{id}`, `/linguist/items/{id}/arabic`, `/validate`, `/flag` (existants)
- Acceptation : source EN et texte AR éditable côte à côte, contrôles automatiques (`ar_fidelity_errors`), glossaire, validation ou renvoi commenté.
