# 04 — Plan d'implémentation

Un ticket = une session Claude Code = une PR. Chaque ticket se termine par `make test` vert et, s'il touche le front, une vérification EN et AR.

Format : **Objectif** · **Fichiers** · **Fait quand** · **Tests**.

## Phase A — Rôles et file de revue

**A1 · Rôles `dept_lead` et `group_admin`**
- Objectif : créer les deux rôles, leur portée et le niveau des classes.
- Fichiers : `src/models/base.py`, `src/models/org.py`, `alembic/versions/0023_*`, `src/rbac/authz.py`, `src/rostering/` (remplir `Classroom.grade` si la source le donne).
- Fait quand : un `dept_lead` lit les classes de ses niveaux et rien d'autre ; un `group_admin` lit toutes les écoles de son organisation et rien d'autre.
- Tests : `tests/test_rbac.py` (accès croisés), `tests/test_migrations.py`.

**A2 · Versions d'items et signalements**
- Objectif : champs de version et table `item_flag` (voir `03`, migration 0024).
- Fichiers : `src/models/item.py`, `alembic/versions/0024_*`, `src/items/review.py`, `src/api/app.py` (`POST /items/{id}/flags`).
- Fait quand : un enseignant signale un item ; le signalement apparaît dans la file ; aucune transition de statut ne contourne `ALLOWED_TRANSITIONS`.
- Tests : `tests/test_review.py`, `tests/test_quarantine.py`, nouveau `tests/test_item_flags.py`.

**A3 · Correction au gabarit et régénération**
- Objectif : quarantaine en masse des items d'un gabarit, puis régénération en nouvelle version après correction du gabarit dans le code.
- Fichiers : `src/items/deterministic.py`, `src/items/arabic_deterministic.py`, `src/items/quarantine.py`, `scripts/` (CLI `regenerate-template --key`).
- Fait quand : après correction de `EQUIV-MCQ-03`, la CLI crée N nouvelles versions `ai_generated` avec `supersedes_id`, les anciennes sont `quarantined`, leurs réponses ne pèsent plus sur la calibration.
- Tests : régénération idempotente, `calibration_reset_at` respecté par la mise à jour de `difficulty_elo`.
- Note : les gabarits vivent dans le code ; l'UI ne les édite pas, elle déclenche quarantaine et suivi.

**A4 · File de revue (`/ops/review`)**
- Objectif : écran O2 pour super admin et relecteur.
- Fichiers : `src/api/app.py` (routes `/ops/review*`), `web/app/ops/review/page.tsx`, `web/components/`.
- Fait quand : les 4 sources (signalements, échecs de validation, items d'école, arabe à valider) sont dans une file filtrable ; détail EN/AR ; regroupement par gabarit ; actions selon le rôle.
- Tests : RBAC (un `teacher` reçoit 403), contenu de la file.

## Phase B — Boucle enseignant

**B1 · Check-ins et code de classe**
- Objectif : table `checkin`, création, code, rejoindre, progression anonyme, clôture.
- Fichiers : `src/models/` (nouveau `checkin.py`), `src/models/session.py`, `alembic/versions/0025_*`, `src/api/session_service.py`, `src/api/app.py`.
- Fait quand : un enseignant ouvre un check-in, 26 élèves rejoignent avec le code, `progress` ne renvoie aucun identifiant, la clôture termine les sessions ouvertes proprement.
- Tests : code unique parmi les ouverts, élève hors classe refusé, `progress` sans PII (test explicite sur les clés renvoyées).

**B2 · Générateur de plan**
- Objectif : à la clôture d'un check-in `full`, produire `WeeklyPlan` + 2 à 4 `PlanAction`.
- Fichiers : nouveau `src/restitution/plan.py`, réutiliser `src/restitution/diagnosis.py`, `aggregate.py`, `remediation.py`.
- Règles : grouper les élèves par cause racine ; trier par nombre d'élèves débloquables ; `confidence = partly_estimated` si un membre a la racine estimée ; phrase « parce que » déterministe EN et AR.
- Fait quand : sur la base de démo, la classe 4B produit un plan stable (même entrée → même plan).
- Tests : déterminisme, aucune action sans membre, aucune action sur une compétence hors unité, `tests/test_restitution.py` étendu.

**B3 · Mini-leçons**
- Objectif : table `mini_lesson`, chargement depuis `data/lessons/*.json`, endpoint `GET /lessons/{id}`.
- Fichiers : `src/models/`, `alembic/versions/0027_*`, `scripts/seed_lessons.py`, `data/lessons/`.
- Fait quand : chaque compétence racine du plan de démo a une leçon EN ; l'AR passe par le linguiste.
- Contenu : `[À CLARIFIER]` liste des compétences à couvrir pour l'unité pilote ; la rédaction est humaine.

**B4 · Action faite, re-mesure, preuve**
- Objectif : `POST /plan-actions/{id}/done` fige les `before_*`, planifie un check-in `targeted` ; sa clôture calcule les `proof`.
- Fichiers : `src/restitution/proof.py` (existe, à étendre), `src/api/app.py`.
- Fait quand : sur la démo, marquer une action puis jouer le re-check produit « X sur Y ont débloqué » avec la définition de `01-produit.md`.
- Tests : élève absent → `not_rechecked`, jamais compté dans le dénominateur ; intervalle exposé.

**B5 · Écrans enseignant et élève**
- Objectif : E1 à E6, S1 à S3 (voir `02`), maquettes dans `maquettes/`.
- Fichiers : `web/app/teacher/**`, `web/app/student/**`, `web/components/`, `web/lib/i18n.ts`, `web/lib/types.ts`, `web/lib/api.ts`.
- Composants à créer : `CausalThread` (fil causal, miroir RTL), `GroupCard`, `ProofCard`, `MasteryRange` (barre avec fourchette, hachurée si estimée), `ProjectionLayout`.
- Fait quand : parcours démo complet en EN et AR : plan → check-in projeté → groupe → marquer fait → re-check → preuve.
- Tests : rendu RTL vérifié à la main, pas de rouge, mode projection sans nom.

**B6 · Message de début de semaine**
- Objectif : e-mail « votre plan est prêt », jour d'envoi par pays de l'école.
- Fichiers : `src/notify/templates.py`, `src/notify/email.py`, réglage de jour sur `School` ou `Organization` `[À CLARIFIER]`.
- Tests : `tests/test_email_sender.py` étendu, un enseignant sans plan ne reçoit rien.

**B7 · Démo**
- Objectif : `demo/seed_demo_school.py` produit des plans, des actions faites et des preuves sur 6 semaines.
- Fait quand : `make demo-reset` donne une école où chaque écran de la phase B a du contenu. **Livré** : `demo/seed_demo_school.py` (profils latents par élève, six semaines, deux écoles, rejouable).

## Phase C — Curriculums dynamiques

**C1 · Frameworks en table**
- Objectif : migration 0029 (voir `03`), sans régression sur les 3 frameworks existants.
- Fichiers : `src/models/base.py`, `src/models/curriculum.py`, `src/models/org.py`, `alembic/versions/0029_*`, tous les usages de `CurriculumFramework` et `CurriculumView`.
- Tests : `tests/test_curriculum_views.py`, `tests/test_crosswalk_pipeline.py`, aller-retour de migration avec données. **Livré** : `0030_curriculum_framework_table` (copie des données, downgrade refusé si un framework importé existe), `CurriculumFrameworkDef`, `school_framework()` (un framework non publié = vue ATLAS), `suggested` jamais servi, console `/admin/curriculum` sur la table.

**C2 · Import, mapping, couverture, publication**
- Objectif : API `/ops/curricula/*` (voir écran O3).
- Fait quand : importer un CSV d'attendus, mapper, voir la couverture, publier ; une école voit le framework publié dans son choix.
- Tests : une ligne `suggested` n'est jamais servie aux écoles ; publication refusée si des attendus restent non revus. **Livré** : `src/api/curricula_service.py` + endpoints `/ops/curricula/*` (super admin), migration `0031_curriculum_std_reviewed` (`curriculum_standard.reviewed_at` = attendu revu « sans correspondance »), suggestion déterministe (lexique + niveau, pas de LLM), réimport sans perte (lignes revues et arabe saisi conservés), `tests/test_curricula.py`. `GET /admin/curriculum` distingue désormais `curriculum_view` (servi) et `configured_view` (choisi, même brouillon).

**C3 · Écran O3 et libellés par alignement**
- Objectif : UI `/ops/curricula/[id]` et libellés côté école selon `alignment_type` (voir `01`).
- Fichiers : `web/app/ops/curricula/**`, `web/components/StandardBadge.tsx`. **Livré** : `web/components/CurriculaWorkbench.tsx` (liste + import CSV, table attendu ↔ compétence, panneau d'édition avec aperçu « ce que voit l'école » servi par `GET /ops/curricula/{id}/preview`), routes `/ops/curricula` et `/ops/curricula/[frameworkId]`, entrée de nav super admin. Libellés côté école alignés sur `01` (« aligned with », « covers part of », « part of », « prerequisite of », « taught earlier than in your curriculum ») dans `views_service.alignment_wording`, seule source du vocabulaire ; `StandardBadge` affiche le libellé (plus seulement en infobulle) sur la carte de compétence. Vérification navigateur et relecture AR → `07`.

## Phase D — Département, direction, groupe, famille, IT

**D1 · Revue de département** (écran C1, migration 0028) — **Livré** : `0032_department_decision`, `src/api/department_service.py` (causes racines communes × classes sur les plans actifs du mois, élèves distincts, `pattern` déterministe `all_classes | concentrated | spread | single_class` + `earlier_grade` ; actions faites du mois par leçon et classe avec effet `measured | recheck_scheduled | not_rechecked` ; décision du mois ; décision précédente et son effet : bloqués par sa racine au mois de la décision vs ce mois, déblocages mesurés), routeur `src/api/routers/department.py` (`GET /schools/{id}/department-review?grade=&month=`, `GET|POST /schools/{id}/department-decisions`), écran `/department/[schoolId]?grade=&month=`, `tests/test_department.py`. La revue est réservée au `dept_lead` du niveau et au super admin (elle contient des effectifs par classe ; la direction lit seulement les décisions). Démo : classe 4C (`prof3@demo.atlas`) et une décision le mois précédent.
**D2 · Preuves par niveau et licences** (écrans D1, D2) — vérifier l'invariant 4 par un test explicite. — **Livré** : `src/api/leadership_service.py` + routeur `src/api/routers/school.py` : `GET /schools/{id}/evidence` (enseignants actifs en total d'école, boucles bouclées, déblocages mesurés, tableau par niveau avec cause commune), `GET /schools/{id}/evidence-pack` (croissance par compétence et niveau avec fourchette, leçons par niveau × racine et leur effet, décisions de département, couverture mesuré / seulement estimé ; JSON téléchargeable et imprimable), `GET /schools/{id}/classes-usage` (sièges, offre, fin de pilote, curriculum, statut d'usage par classe `active | idle | teacher_invited | not_started`, dernier check-in). Migration `0033_organization_pilot` (étape commerciale, offre, dates et critères de pilote — Q8, réutilisée par D6). Invariant 4 : `GET /schools/{id}/overview` ne renvoie plus de niveau moyen par classe ; `tests/test_leadership.py` vérifie l'absence de clés par classe / enseignant dans les agrégats lus par la direction et le groupe. Usage en MAU / QAU (Q18, tranché le 2026-12-12, `src/api/activity.py`) ; statuts de classe `active_month | active_quarter | inactive | teacher_invited | not_started` ; la direction ouvre le plan d'une classe depuis D2 (Q19). Fourchette du pack ∝ 1/√n, provisoire comme Q17.
**D3 · Vue groupe** (écran G1) — **Livré** : `src/api/group_service.py` + routeur `src/api/routers/group.py`, `GET /organizations/{id}/overview` (group_admin de l'organisation, super admin ; pas l'admin IT) : par école curriculum, niveaux, classes actives, élèves, déblocages et déblocages par élève (absent tant qu'aucune boucle n'est bouclée), causes racines ; causes communes à ≥ 2 écoles avec nombre de curriculums. Écran `/group/[organizationId]` (tableau, colonne de la cause commune principale, export JSON). `UserContext.group_org_ids` ajouté. `tests/test_group_overview.py`.
**D4 · Message famille mensuel** (écran P1) — via `src/notify/`, opt-in de l'école. — **Livré** : `src/api/family_service.py` (débloqué ce mois : preuves `unlocked` puis compétences mesurées et maîtrisées dont la dernière mesure tombe dans le mois ; en cours : racine prioritaire du diagnostic, « attendue à ce stade » ou « d'un niveau antérieur », travaillée en classe cette semaine ; activité de 5 minutes = énoncé validé sans la réponse ; déblocages du trimestre), routeur `src/api/routers/family.py` (`GET /students/{id}/family-summary?month=`, `POST /admin/notify/family-update` super admin), envoi mensuel `src/notify/family.py` + `scripts/send_family_update.py` (cron horaire, premier jour de semaine réglé du mois au créneau B6, résume le mois écoulé, idempotent par parent × élève × mois), migration `0034_school_family_mail` (`school.family_mail_enabled`, opt-in, faux par défaut ; exposé par `GET/PATCH /schools/{id}/settings`). Écran `/parent/[studentId]` refondu (résumé en tête, trajectoire détaillée dépliable) et aperçu sur la fiche élève E6 (`components/FamilyNextStep.tsx`). `tests/test_family.py`. `src/api/deps.authorize_student` (sorti d'`app.py`).
**D5 · IT : SSO, roster, données** (écrans I1, I2) — réutilise les endpoints existants. — **Livré** : `src/api/it_service.py` + routeur `src/api/routers/it.py` (admin IT de l'organisation) : `GET /admin/sso` (fournisseurs OIDC activés, émetteur masqué), `GET /admin/roster/warnings` (élèves sans classe, classes sans niveau, enseignants hors domaine, dernière sync bloquée ou en erreur ; `blocking`), `GET /admin/data-governance` (région : Émirats arabes unis, Oracle Cloud, données collectées / non collectées, aucun modèle d'IA au runtime, droit applicable par pays, rétention RÉELLE plafonnée à 30 jours comme `scripts/purge_retention.py`, legal holds, documents « à venir »), `GET /admin/students?q=` (sélecteur, sans résultat), `GET /admin/students/{id}/export` (export d'un élève). Écrans : `/it` refondu en quatre étapes (OIDC + test de connexion, source de roster + avertissements actionnables + sync et garde-fou, domaines autorisés, accès parents + opt-in du message famille D4 par école), curriculum, message hebdomadaire et historique conservés ; `/it/data` nouveau (où et quoi, rétention, export / effacement par élève, export du tenant, journal d'audit, documents). `require_it_admin_org` déplacé dans `src/api/deps.py`. `tests/test_it_console.py`. Rétention : plafond juridique de 30 jours conservé, pas le choix « 12 / 6 mois » de la maquette (Q21, tranché le 2026-12-12).
**D6 · Écoles et pilotes** (écran O1) — critères de succès du pilote stockés par école `[À CLARIFIER]` format. — **Livré** : `src/api/tenants_service.py` + routeur `src/api/routers/tenants.py` (super admin) : `GET /ops/tenants` (par organisation : écoles et pays, curriculum, étape et semaine N sur M du pilote, élèves, classes avec un check-in sur 7 jours), `GET /ops/tenants/{id}/pilot` (critères stockés, indicateurs mesurés à côté — jamais fusionnés —, brouillon de rapport déterministe sans promesse de gain), `PATCH /ops/tenants/{id}/pilot` (étape, offre, dates, critères validés). Stockage Q8 : `0033_organization_pilot` (posé en D2). Écran `/ops/tenants` + entrée de nav super admin. `tests/test_tenants.py`.

Pour chacun : routes et critères dans `02-roles-et-ecrans.md`, tests RBAC obligatoires.

## Phase E — Exercise builder

Décisions du 2026-12-12 : lancée sans attendre le premier pilote ; les élèves répondent aux exercices d'école par une **question de sortie en fin de session** ; seuil Q7 = **30 réponses**.

**E1 · Items d'école** — migration 0030, statut `CLASS_USE`, `POST /school-items`, contrôles automatiques (réponse calculée, unicité en MCQ). — **Livré** : migrations `0035_item_status_class_use` (valeur d'enum, patron de 0024) et `0036_school_items` (`item.owner_user_id`, `item.share_scope` `private | department`, table `school_item_response` hors mesure). Contrôles déterministes `src/items/school_checks.py` (PPCM / PGCD y compris l'énoncé « tous les 4 et tous les 6 … ensemble », opérations sur fractions et entiers, simplification, conversions ; QCM : bonne réponse parmi les options, options distinctes, aucune autre option de même valeur ; format nombre) : un contrôle `fail` refuse l'enregistrement, `info` = non calculable, vérifié par un relecteur. Service `src/api/school_items_service.py`, routeur `src/api/routers/school_items.py` : `POST /school-items/check`, `POST /school-items`, `GET /school-items?competency_id=`, `GET|PATCH|DELETE /school-items/{id}`, `POST /school-items/{id}/check`. Un item ne sort jamais de son école ; le contenu se fige dès la première réponse.
**E2 · Écran builder** (écran E7) et intégration dans les mini-leçons. — **Livré** : `/teacher/lessons/new` (contrôles en direct, partage, « hors mesure jusqu'à revue », aperçu élève), `/teacher/lessons` (bibliothèque, avancement vers le seuil), section « exercices de l'école pour cette compétence » sur la page de l'action (E3 écran), question de sortie en fin de session élève (`GET /sessions/{id}/exit-question`, `POST /sessions/{id}/exit-answer` : au plus un item, compétence travaillée, privé seulement si l'auteur enseigne à l'élève ; réponse dans `school_item_response`, jamais dans `response`, aucun effet sur la maîtrise ni la difficulté ; en session arabe, sautée tant que l'arabe n'est pas validé par le linguiste — décision du 2026-12-12). Export et effacement d'un élève couvrent ces réponses. Démo : deux exercices de `prof@demo.atlas`, dont un avec 18 réponses de sortie.
**E3 · Passage en mesure** — transition `CLASS_USE → HUMAN_REVIEWED` après seuil de réponses, via la file de revue. — **Livré** : `ALLOWED_TRANSITIONS` += `class_use → human_reviewed`, garde du seuil (`SCHOOL_ITEM_MIN_RESPONSES`, 30 par défaut), action `promote_school` dans la file de revue (relecteur ou super admin), `review.promote_school_item` : difficulté de départ estimée depuis le taux de réussite des réponses de sortie (`d = ā + 400·log10((1−p)/p)`, p borné à [0,05 ; 0,95]), compteur et calibration remis à zéro ; l'item suit ensuite le cycle normal (linguiste, activation). `tests/test_school_items.py`.

## Phase F — Super admin multi-matières, devoirs maison

Décisions du 2026-12-12 (questions Q22 à Q25 de `05`). Cible de personas : **interne** super admin, admin pédagogique Atlas, admin linguistique ; **client** admin école, IT admin, admin pédagogique école, prof, élève, parent. Ordre retenu : l'espace super admin d'abord, sur les maths existantes ; ensuite multi-matières et import de programmes ; l'ouverture aux écoles vient en dernier.

**F1 · Personas** — aligner les libellés sans renommer les valeurs d'enum en base (pas de migration) : `content_reviewer` = « Admin pédagogique Atlas », `linguist` = « Admin linguistique », `ped_admin` = « Admin école », `dept_lead` = « Admin pédagogique école ». `group_admin` n'est pas dans la cible : conservé tel quel `[À CLARIFIER]`. Sélecteur de persona, `02-roles-et-ecrans.md` et i18n mis à jour.

**F2 · Espace super admin** — à la connexion, le super admin choisit matière → école → classe → élève, puis travaille dans les vues enseignant existantes (semaine, groupe et leçon, preuve, classe, fiche élève, check-in). L'API autorise déjà le super admin (`is_super` dans `src/rbac/authz.py`) : le travail est surtout un sélecteur et un bandeau « vous consultez 4B · Al Noor en super admin ». Chaque ouverture d'une classe ou d'un élève par le super admin est journalisée (`audit_log`).

**F3 · Devoirs maison** — le prof (ou le super admin) assigne un devoir à une classe ou à des élèves : compétences visées, nombre de questions, échéance. L'élève le retrouve dans « mes devoirs », sans code à 4 chiffres. Les réponses **comptent dans la mesure comme en classe** (Q23) ; chaque réponse garde sa source (`home`) pour pouvoir changer la pondération plus tard sans migration. Le prof suit fait / pas fait / réussite. Migration réversible, test d'accès croisé entre écoles.

**F4 · Multi-matières** — `Subject` passe d'un enum (`MATH` seul) à une table (code, libellés EN/AR). Compétences, classes, check-ins et devoirs portent une matière ; le sélecteur F2 filtre par matière. Le moteur ne change pas : il ne voit que des compétences (invariant 1).

**F5 · Import de programmes (super admin seulement, Q22)** — import d'un programme de n'importe quelle matière par fichier structuré (CSV ou JSON : compétences, prérequis, niveaux) en brouillon, revue, publication. Option IA (Q24) : extraction depuis un PDF ou un Word en propositions `ai_generated` (compétences, prérequis, exercices), qui passent par la revue humaine puis linguistique ; jamais de données d'élève envoyées à l'IA. Réglage par école dans les paramètres IT admin, **désactivé par défaut**.

**F6 · Exercices hors maths** — les matières sans générateur déterministe reçoivent des exercices écrits par un humain ou proposés par l'IA, qui suivent la machine à états (`ai_generated → human_reviewed → linguist_validated → active`). Les maths gardent leurs gabarits déterministes. L'invariant 2 de `CLAUDE.md` sera reformulé en ce sens au moment de F5 : aucun appel IA sur des données d'élève, aucun appel IA au runtime, propositions de contenu hors runtime via la revue.

**Plus tard · Ouverture aux écoles** — l'admin pédagogique école charge son programme et ses documents. Décision actuelle : le super admin seul modifie le graphe.

## Phase G — Refonte UI (avant F2)

Décision du 2026-12-12 : la refonte UI passe avant l'espace super admin, qui sera construit directement dans la nouvelle structure. Références : `maquettes/v2/` (41 écrans, `regles-d-interface.jpg` fait foi). Les données et les API ne changent pas, sauf G0.

**G0 · Prénoms depuis l'IdP (Q26)** — champ prénom affichable sur le compte, rempli à la connexion OIDC (claim `given_name`, sinon `name` ; le scope `profile` est déjà demandé) et à la synchro roster depuis l'annuaire de l'IdP (`full_name` de Google, OneRoster, Wonde, aujourd'hui ignoré), pour que l'enseignant voie les prénoms avant la première connexion de l'élève. Le code (4B-23) reste l'affichage de repli. Le prénom n'est visible que des comptes de l'école, n'entre jamais dans le moteur ni dans un appel IA, et suit l'export et l'effacement d'un élève. `/it/data` passe de « Not collected: name » à « First name, from the school's sign-in provider ». Migration réversible, test d'accès croisé entre écoles. `[À CLARIFIER]` relecture juridique (PDPL). — **Livré** : migration `0037_student_first_name`, `first_name_of` (`src/rostering/directory.py`), `extract_first_name` (`src/rbac/oidc.py`), synchro roster et callback SSO, `display_name` dans la classe, le groupe, la fiche élève, la carte de preuve et la matrice, étiquette parent, export élève et tenant, recherche IT, `/it/data` (« first name » collecté, « surname » non collecté), prénoms fictifs dans la démo. `tests/test_first_name.py`.

**G1 · Fondations** — jetons de couleur et de typographie (IBM Plex Sans, IBM Plex Sans Arabic), hachure sur la couleur de l'état, composants communs (bouton principal, secondaire, texte, désactivé gris ; pastilles d'état de maîtrise ; onglets ; « Show all » ; interrupteur ; légende). Deux gabarits : barre du haut (enseignant, élève, parent : trois entrées au plus, sélecteur de classe ou d'enfant, menu du compte avec persona de démo et déconnexion) et barre latérale (direction, coordinateur, groupe, IT, équipe Atlas). Un seul élément actif. Libellés des rôles (F1) et anglais britannique dans `i18n.ts`. — **Livré** : jetons de couleur des règles d'interface (`tailwind.config.ts`), hachure sur la couleur de l'état (`.hatch-teal`, `.hatch-amber`, `.hatch-sand`), surfaces plates ; `components/ui.tsx` : boutons `primary` / `secondary` / `text` (désactivé gris, l'or quitte les boutons ; `accent`, `outline`, `ghost` restent des alias), `PageHeader`, `MasteryPill`, `StatusPill`, `Swatch`, `Legend`, `Tabs`, `ShowAll` (+ `SHOW_FIRST = 5`), `Toggle`, `StatRow` ; `AppShell` : barre du haut (sélecteur de classe, sélecteur d'enfant, menu du compte avec persona de démo et déconnexion ; logo seul sur téléphone) et barre latérale par sections (direction, coordinateur, groupe, IT avec « Data and compliance », équipe Atlas), un seul élément actif (plus long préfixe) ; `/me` renvoie l'e-mail ; libellés des personas (F1) et anglais britannique. Au passage : une session ne resservait jamais un item déjà répondu sans bloquer l'élève (filtre des items servis avant la sélection, `session_service.next_item`). Les écrans eux-mêmes suivent en G2–G5.

**G2 · Enseignant** — cette semaine, groupe et leçon (mode édition), carte de preuve, ma classe (priorités, carte, élèves), fiche élève (diagnostic, compétences, famille), mes exercices, écrire un exercice, check-in projeté. — **Livré** : `week` (titre = première action, bouton check-in, liste d'actions rangées, rang 1 en navy, hachure si effectif estimé) ; `actions/[actionId]` (groupe par prénom avec mode édition, leçon en étapes, exercices de l'école repliés, barre du bas « Mark as taught ») ; carte de preuve (point + bande, avant/après/résultat, légende) ; `[classroomId]` en trois onglets (priorités, carte des compétences par domaine avec filtre « à travailler », élèves) ; fiche élève en trois onglets (diagnostic en boîtes, compétences en quatre groupes mesuré/estimé, famille) ; la carte « SAT » et le centile quittent la vue enseignant ; bibliothèque et builder (contrôles en ligne, aperçu élève) ; check-in projeté en plein écran (compteurs, tuiles anonymes Q{n}). Nouveaux utilitaires `lib/format.ts` (dates), `lib/domains.ts` (domaines d'affichage `[À CLARIFIER]` F4), `components/BackLink.tsx`.

**G3 · Élève et parent** — rejoindre (quatre cases), question (choisie, enregistrée), fin de session avec la question de sortie, page parent sur téléphone (voir plus, sélecteur d'enfant). Agrégats parent avec part estimée. — **Livré** : `/student/join` en quatre cases (avance automatique, collage, code toujours LTR, bouton gris tant que le code est incomplet) ; session : points (répondues pleines, suivante cerclée), grandes cibles, réponse choisie cochée, après validation « Answer saved » sans juste/faux (maquette v2) ; la question de sortie de l'école vient après la dernière question, même mise en page, « It does not change your results » ; écran de fin : débloqué (teal) puis prochaine étape (ambre), « Practise again » et « Sign out ». Parent (téléphone) : message du mois en une carte (débloqué, en cours, 5 minutes à la maison), titre au prénom de l'enfant, « See more » (compétences en cours avec « Show all », acquis mesurés, estimé à part hachuré, parti pris éthique), « Sign out » en bas, sélecteur d'enfant dans la barre ; la carte « préparation SAT » et le centile sont retirés (`RestitutionCard`, `EthicsStance` supprimés). API : `GET /students/{id}/trajectory` expose `n_mastered_estimated` et `measured` (invariant 3). Au passage, la fiche élève (G2) classe enfin l'estimé au-dessus du seuil en « maîtrisé, estimé » (`isEstimatedMastered`, `lib/mastery.ts`).

**G4 · Direction, coordinateur, groupe** — vue d'ensemble, preuves par niveau, classes et licences, revue de département, vue groupe. Agrégats avec part estimée (invariant 3), mois et trimestre ensemble. — **Livré** : vue d'ensemble (titre = compétence la plus faible du niveau enseigné, mesurée sur ≥ 3 élèves — décision du 2026-12-12, chiffres clés, « Skills to strengthen first » avec la part d'élèves mesurés et « de N mesurés » par ligne, 5 puis « Show all », classes avec total) ; preuves par niveau (MAU/QAU, boucles, déblocages, tableau par niveau « mois · trimestre », plus gros gains avant/après en part d'élèves mesurés, contenu du pack, ce que la direction ne voit pas, mention « auto-évaluation, pas un jugement d'inspection ») ; classes et licences (sièges, enseignants et élèves actifs mois · trimestre, statut en pastille, licence sur trois colonnes) ; revue de département (sélecteur de mois en haut, onglets de niveau, dernière décision avec « 29 → 0 », tableau « bloque les élèves sur » avec effectifs ambre, hachurés si estimés, 5 puis « Show all », leçons et effet, décision du mois) ; vue groupe (« ce que cela suggère » en tête, chiffres clés, tableau des écoles avec enseignants mois · trimestre). API : `GET /schools/{id}/overview` expose `label_ar`, `measured` et `n_estimated` par compétence (invariant 3). `SkillBarChart` supprimé.

**G5 · IT et équipe Atlas** — mise en place, connexion, rosters, notifications, données et conformité ; file de revue (action « faire entrer en mesure » dans « More actions »), relecture de l'arabe, mini-leçons, curriculums, écoles et pilotes ; connexion et choix du persona.

Chaque ticket : écrans vérifiés en anglais et en arabe, `make test` vert, passe navigateur (`e2e/beta_pass.js`) mise à jour.
