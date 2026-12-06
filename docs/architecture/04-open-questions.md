# 04 — Questions ouvertes (décisions fondateur)

Pour chaque question : constat vérifié dans le repo, options, recommandation, ce qui est bloqué tant qu'elle n'est pas tranchée.

---

## Q1 — Le schéma actuel permet-il un journal d'événements, ou faut-il migrer ? Quel coût ?

**Constat.** `response` est déjà append-only par convention et porte l'essentiel (élève, item, correct, temps, langue, session, horodatage). Il lui manque : un ordre total, la version d'item, les versions de paramètres (moteur, graphe), les événements de session, et une interdiction physique d'UPDATE/DELETE. L'état (`student_competency_ability`, `item.difficulty_elo`) est muté en place et aucun outil ne le reconstruit.

**Options.**
- A. Étendre `response` (colonnes `seq`, `item_version_id`, `engine_params_version`, `graph_version`) et en faire le journal.
- B. Nouvelle table `assessment_event` générique (types multiples, payload JSON), `response` alimentée en double puis retirée.

**Recommandation : B.** Même coût de migration, mais B accueille les événements de session, les ajustements manuels audités et de futurs types sans migration. Coût : **≈ 4 j** (étape 2), dont le backfill et le test de rejeu.

**Bloque.** Les étapes 2, 3, 7, 8.

---

## Q2 — Elo simple, ou évolution vers Glicko / IRT ? Impact sur calibration et tests.

**Constat.** D-C2 (2026-07-12) a tranché : **Elo en prod, IRT hors ligne**. Le Manuel Technique prouve l'identité exacte Elo ↔ Rasch (1 logit ≈ 173,72 Elo). Le couple (ability, confiance) joue déjà le rôle (rating, RD) de Glicko. Les constantes sont testées au chiffre (16 tests `test_elo`).

**Options.**
- A. Garder Elo tel quel ; IRT/Rasch hors ligne pour la calibration des ancres et l'equating (scripts `analysis/`).
- B. Passer à Glicko-2 (RD explicite, volatilité) : plus de paramètres, nouveaux tests, bénéfice marginal puisque la confiance existe.
- C. IRT 2PL en ligne : abandonne l'incrémental, exige des ré-estimations batch, casse la propriété « une réponse = une mise à jour déterministe ».

**Recommandation : A, maintenue.** Ajouter seulement `engine_params_version` dans chaque événement et une dataclass `EngineParams` figée. Changer un paramètre = nouvelle version, et le rejeu reste exact pour l'historique. Impact tests : nul sur l'existant ; le golden replay rend tout changement futur mesurable.

**Bloque.** Rien aujourd'hui. À rouvrir seulement si l'étude de calibration (C2) montre un défaut de fit que les K ne corrigent pas.

---

## Q3 — Représenter les correspondances entre curriculums (britannique, américain, CBSE, MoE EAU) dans le graphe

**Constat.** Le graphe est **neutre** (32 compétences Atlas) et chaque framework s'y projette par `competency_curriculum_map` (type EXACT/PARTIAL/BROADER/PREREQ/ENRICH + confiance). Les frameworks sont un enum : CBSE n'existe pas, et le MoE n'a pas de codes officiels (clé composée domaine+bande). Un framework par tenant (D-B3).

**Options.**
- A. Garder le graphe neutre, frameworks en table, correspondances par framework (modèle actuel rendu « données »).
- B. Un graphe par curriculum avec arêtes d'équivalence entre graphes : multiplie les nœuds, casse la comparabilité de la mesure entre écoles.
- C. Graphe neutre + « séquence de grade » par framework (l'ordre d'enseignement diffère entre CBSE et UK NC) stockée comme attribut de la correspondance (`grade_hint` existe déjà).

**Recommandation : A + C.** Le brief veut une interface pour « ajouter n'importe quel curriculum » : cela veut dire importer des standards et des correspondances, pas redessiner le graphe. Les correspondances CBSE sont un travail d'expert (comme le crosswalk existant), pas un travail de code.

**À trancher.** Garder « un framework par tenant » ou autoriser l'affichage de deux frameworks (écoles bi-curriculum, fréquentes aux EAU) ? Recommandation : un framework **d'affichage** par tenant, mais exports multi-framework dès l'étape 7.

---

## Q4 — Stack du serveur MCP

**Constat.** Stack Python/FastAPI, Keycloak déjà en place avec un realm versionné, validation JWKS déjà codée (`rbac/oidc.py`).

**Options.**
- A. SDK Python officiel `mcp` (FastMCP), processus séparé sur la même image, appels directs aux services Python, OAuth 2.1 via Keycloak.
- B. Serveur MCP en TypeScript à côté du front : second langage, duplication des règles d'accès via HTTP.
- C. Monter MCP dans le processus FastAPI : simple, mais couple la disponibilité de l'API à celle du MCP.

**Recommandation : A.** Lecture seule, six outils, Streamable HTTP derrière Caddy sur `/mcp`.

**À trancher.** Qui héberge l'enregistrement OAuth côté ChatGPT / Claude (compte Atlas unique, ou par école) ? Et : le MCP est-il un canal vendu à l'école ou un argument de distribution gratuit ? Cela conditionne la présence de `subscription` dans les contrôles d'accès MCP.

---

## Q5 — Exports alignés KHDA/ADEK sans prétendre remplacer GL, NWEA MAP, ACER

**Constat.** Le repo ne contient **aucune spécification vérifiée** des exigences KHDA 2026-27 ou ADEK. La seule source citée par le brief est un billet de blog d'un prestataire (Tutopiya) et un article de presse. La `Politique-Claims-Mesure.md` interdit déjà tout claim de mesure au-delà de l'étage 0.

**Options.**
- A. Exports « preuve de suivi interne » : CSV par élève × compétence × date, PDF de progression par classe, dictionnaire de données, mention explicite « mesure interne, non agréée ». Aucun mapping vers les échelles GL/MAP/ACER.
- B. Chercher un alignement formel avec les cadres d'inspection (UAE School Inspection Framework) : exige d'obtenir et lire les textes officiels, hors repo.

**Recommandation : A maintenant, B comme chantier documentaire séparé.** Le code livre des exports honnêtes et traçables ; le wording réglementaire se décide quand les textes officiels sont en main.

**Décision attendue.** Obtenir les documents officiels KHDA/ADEK (cadre d'inspection, exigences d'évaluation 2026-27) avant d'écrire le moindre libellé « conforme à ». Je ne peux pas le vérifier depuis le repo.

---

## Q6 — Que garder de la démo actuelle tel quel ?

**Constat.** 10 écrans, parcours P0 (classe → élève → diagnostic → remédiation), payloads consommés par `web/lib/types.ts`, `seed_demo_movements.py` pour les 4 « mouvements », `provision_demo.py` pour un tenant à 12 élèves, `/dev/login`.

**Recommandation : tout garder, figé par des tests de contrat (étape 0).** Aucune route actuelle ne disparaît avant que le front consomme `/v1`. Aucune réécriture d'écran, sauf l'écran super admin additif (étape 6).

**À trancher.** Voir Q12 : le brief décrit une démo (3 classes, 75 élèves, historique, maîtrise en direct) qui n'est pas dans ce dépôt.

---

## Q7 — Items d'école (exercise builder) : banque globale ou tenant-scopée ?

**Constat.** Les items sont globaux (pas de `tenant_id`), calibrés par tout le trafic. Un item créé par une école et servi à ses seuls élèves n'atteindra jamais le burn-in de 20 réponses dans une petite classe.

**Options.**
- A. Items école tenant-scopés, Elo isolé, jamais mélangés à la banque globale sauf promotion super admin.
- B. Tout item école entre dans la banque globale après revue super admin (une seule calibration, mais l'école perd la main).
- C. Items école **hors mesure** : servis en remédiation ou entraînement, jamais pour mettre à jour l'Elo (ils n'ont pas de version calibrée).

**Recommandation : C pour la v1 de l'exercise builder, A ensuite.** C protège la mesure défendable. Décision nécessaire avant l'étape 10 ; elle fixe aussi si une nouvelle version d'item hérite de l'Elo de l'ancienne (correction linguistique) ou repart en burn-in.

---

## Q8 — Version de Python

**Constat.** CI figée en 3.9 (`Optional[X]` partout). Les libs visées (FastMCP, WeasyPrint récentes) demandent 3.10+. Le venv de cet audit tournait en 3.13 et la suite passe.

**Recommandation.** Passer la CI en 3.12 à l'étape 0 ; garder la syntaxe compatible 3.9 jusqu'à l'étape 5, puis moderniser.

---

## Q9 — Rôles : 5 (brief) ou 7 (repo) ?

**Constat.** Le repo a `it_admin` (SSO, rostering, gate d'achat) et `linguist` (staff Atlas, banque AR) en plus des 5 du brief.

**Recommandation.** Garder les 7. `it_admin` est la porte d'entrée commerciale (SSO) ; `linguist` est indispensable au pipeline AR. Documenter la correspondance « direction » = `ped_admin`.

---

## Q10 — Correctif immédiat : item signalé mais toujours servi

**Constat.** `POST /linguist/items/{id}/flag` met `ar_validated=False` sans changer le statut ; `active_pool` ne regarde que le statut. Un item signalé comme faux en arabe continue d'être servi, y compris en session AR.

**Recommandation.** Autoriser ce correctif dès l'étape 0 (≈ 0,25 j, 2 tests). Il ne dépend d'aucune décision d'architecture.

---

## Q11 — Suppression d'un élève et intégrité du journal

**Constat.** `erase_student` supprime physiquement ses réponses (cascade). C'est conforme au droit à l'effacement, mais : le rejeu global de la difficulté des items n'est plus reproductible, et un journal « immuable » qui perd des lignes n'en est plus un.

**Options.**
- A. Suppression physique (actuel) : simple, mais rejeu partiel ; documenter que les difficultés d'items sont des projections « au mieux » après effacement.
- B. Pseudonymisation : l'événement reste, `student_id` remplacé par un identifiant irréversible, payload purgé de tout champ libre, profil et compte supprimés. La calibration des items reste rejouable.
- C. Hybride : B par défaut, A sur demande expresse de l'école (contrat).

**Recommandation : B**, à valider avec l'avis juridique déjà obtenu pour la rétention (PDPL EAU, PDPL KSA mineurs). Décision à prendre avant l'étape 2 (elle fixe le schéma de l'événement).

---

## Q12 — Où est l'état de démo décrit par le brief ?

**Constat.** Absents de `main` : Makefile et `make demo-reset`, seed 3 classes / 75 élèves / 6-8 semaines, écran de maîtrise évoluant en direct, gabarits AR déterministes (37) avec couverture 300/300. Le dépôt a 1 classe / 12 élèves, un seed de 4 mouvements, une traduction AR par LLM + linguiste.

**À trancher.**
- Ce travail existe-t-il sur une autre branche ou machine ? Si oui, le pousser avant l'étape 0 : il change l'audit (notamment l'AR déterministe, qui modifie la cible du pipeline items).
- Sinon, le reconstruire fait partie de l'étape 0 (≈ 1,5 j : seed étendu, Makefile, `mastery_delta` dans la réponse de soumission pour l'écran « en direct »).

---

## Q13 — Chaînage cryptographique du journal (preuve d'intégrité pour inspection)

**Constat.** Aucune preuve d'intégrité aujourd'hui au-delà de l'append-only applicatif.

**Options.** A. Rien de plus que `REVOKE UPDATE/DELETE`. B. Hash chaîné par événement (`prev_hash`, `hash`), vérifiable par un script, exportable avec les CSV.

**Recommandation : B**, coût marginal (≈ 0,5 j dans l'étape 2), argument concret face à ADEK sur l'inflation des notes : « nos mesures sont horodatées, chaînées, rejouables ». À décider avec l'étape 2.

---

## Q14 — Sort de `restitution/remediation.py`

**Constat.** Génération LLM de remédiation, testée, jamais appelée par l'API (la remédiation servie vient de la banque).

**Options.** Supprimer ; ou déplacer dans `workshop/` comme source de brouillons « remédiation » soumis à la même revue que les autres items.

**Recommandation.** Déplacer dans `workshop/` à l'étape 6. Aucune remédiation générée n'atteint un élève sans publication humaine.

---

## Q15 — Données synthétiques et tenant pilote (MAJ-3, toujours ouvert)

**Constat.** `seed_demo_movements.py` et `PROVISION_ON_BOOT` peuvent peupler un tenant de réponses synthétiques. Avec un journal d'événements source de vérité, une réponse synthétique en prod est une falsification de preuve.

**Recommandation.** Dès l'étape 2 : tout événement porte `payload.synthetic = true` quand il vient d'un seed ; `rebuild_projection` et les exports les excluent ; un test refuse `synthetic` quand `ATLAS_ENV=prod`. Décision : accepter cette règle, ou interdire tout seed hors base de démo dédiée.
