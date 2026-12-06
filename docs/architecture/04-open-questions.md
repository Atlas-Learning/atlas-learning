# 04 — Questions ouvertes (décisions fondateur)

Mise à jour 2026-12-06 après vos premières réponses. Les questions tranchées sont marquées ✅ et gardées pour trace. Les questions de `docs/refonte/05-questions-ouvertes.md` restent valables en parallèle ; celles-ci portent sur l'architecture du brief.

---

## ✅ Q12 — Où est l'état de démo décrit par le brief ?

**Réponse** : tout est dans le repo, sur la branche `claude/charming-hopper-vjphv7` (19 commits, jamais fusionnés dans `main`). L'audit a été refait sur cette branche et elle est fusionnée dans la branche de session.

**Reste à décider** : fusionner cette branche dans `main` maintenant (recommandé, étape 0). `main` est ce que `deploy/prod/docker-compose.yml` construit ; aujourd'hui il déploie un état sans la boucle hebdomadaire.

---

## ✅ Q10 — Correctif « item signalé toujours servi »

**Fait** dans cette session (5 tests, suite à 570 verts) :
- un item `active` signalé par le linguiste passe `quarantined` par la machine à états (réversible par `promote(ACTIVE)`) ;
- une session en arabe ne sert jamais un item dont l'arabe n'est pas validé.

Trouvé au passage (D16) : `validate_arabic` refuse un item `quarantined`, donc la revalidation après correction passe par `promote` direct, hors écran linguiste. Petit correctif proposé à l'étape 3.

---

## ✅ Q1 — Journal d'événements : table dédiée

**Décidé** : nouvelle table `assessment_event` (types multiples, séquence totale, payload JSON), `response` alimentée en double puis retirée. Étape 2, ≈ 4 j.

---

## ✅ Q11 — Que faire des réponses d'un élève effacé ?

**Décidé (2026-12-06) : option C.** Pseudonymisation par défaut, suppression physique sur demande expresse de l'école (clause de contrat).

Ce que cela veut dire : quand une école fait effacer un élève, on supprime son compte, son profil, ses plans et ses preuves, mais on garde ses réponses sous un code irréversible, pour que la calibration des items reste exacte et rejouable. Si l'école l'exige par écrit, on supprime aussi les réponses, et le journal note la perte.

Conséquences pour l'étape 2 (02 §3.1, 03 étape 2) :
- `assessment_event.student_id` devient nullable ; `assessment_event.pseudonym` (hash salé par tenant, non réversible) est posé à l'effacement ; le payload est purgé de tout champ libre.
- `erase_student` prend un paramètre `hard: bool` (défaut faux) ; `hard=True` supprime les événements et écrit un événement `student.erased_hard` dans le journal d'audit.
- L'avis juridique sur la rétention (PDPL EAU / KSA) reste à compléter d'une ligne : une réponse pseudonymisée sans possibilité de ré-identification n'est pas traitée comme donnée personnelle.

---

## Q2 — Elo simple, ou Glicko / IRT ?

**Constat.** D-C2 (2026-07-12) : Elo en prod, IRT hors ligne. Pont Elo ↔ Rasch exact dans le Manuel Technique. (ability, confiance) joue déjà le rôle (rating, RD) de Glicko.

**Recommandation : garder Elo.** Ajouter `engine_params_version` dans chaque événement et une dataclass `EngineParams` figée : changer un K = nouvelle version, l'historique reste rejouable à l'identique. Impact tests : nul ; le golden replay rend tout changement mesurable. À rouvrir seulement si l'étude de calibration montre un défaut de fit.

---

## Q3 — Correspondances entre curriculums (britannique, américain, CBSE, MoE EAU)

**Constat.** La refonte a tranché l'essentiel : graphe neutre, frameworks en table, correspondances type + confiance, import par le super admin, suggestion déterministe, publication gardée. CBSE = un import, pas du code.

**Reste à décider.**
- Un framework **d'affichage** par tenant (D-B3) est conservé. Les écoles bi-curriculum des EAU voudront deux étiquettes : recommandation = un framework à l'écran, tous les frameworks publiés dans les exports (étape 7).
- Le graphe lui-même n'est pas encore importable par l'API (seulement par script). Étape 4.

---

## Q4 — Stack du serveur MCP

**Recommandation : SDK Python officiel `mcp` (FastMCP)**, processus séparé sur la même image Docker, appels directs aux services Python, OAuth 2.1 via le realm Keycloak existant, Streamable HTTP derrière Caddy sur `/mcp`.

**À trancher.** Enregistrement OAuth côté ChatGPT / Claude : un compte Atlas unique ou un par école ? Le MCP est-il un canal vendu ou un argument de distribution gratuit ? Cela conditionne le lien avec `subscription` (étape 9).

---

## Q5 — Exports alignés KHDA / ADEK sans remplacer GL, NWEA MAP, ACER

**Constat.** Le repo ne contient aucune spécification vérifiée des exigences KHDA 2026-27 ou ADEK ; la refonte note la même chose (Q10, Q11 de `docs/refonte/05`). La `Politique-Claims-Mesure.md` interdit tout claim de mesure au-delà de l'étage 0.

**Recommandation.** Étape 7 : exports « preuve de suivi interne » (CSV élève × compétence × date, PDF de progression, dictionnaire de données, mention « mesure interne, non agréée »), aucun mapping vers les échelles externes. Le wording « conforme à » attend la lecture des textes officiels, hors code.

**Décision attendue.** Obtenir le cadre d'inspection et les exigences d'évaluation officiels avant d'écrire un libellé réglementaire.

---

## ✅ Q6 — Que garder de la démo ?

**Tout**, figé par les tests de contrat de l'étape 0 : `make demo-reset`, les 31 écrans, le parcours E1 → E4 et S1 → S3, les comptes par persona, `/dev/login`. Aucune route ne disparaît avant que le front consomme `/v1`.

**Décidé (2026-12-06)** : la taille actuelle du seed (2 classes / 36 élèves) suffit. Pas de troisième classe.

---

## Q7 — Items d'école (exercise builder) : banque globale ou tenant-scopée ?

**Constat.** La refonte a déjà posé `item.origin = school`, `owner_school_id`, et prévoit un statut `CLASS_USE` : servi en leçon, jamais par la sélection de mesure, passage en mesure après un seuil de réponses et une revue (phase E, Q7 de la refonte).

**Recommandation : suivre la refonte** (c'était l'option C de la première version de ce document). Décision restante : le seuil de réponses avant passage en mesure (à fixer après le pilote), et si une nouvelle version d'un item hérite de l'Elo de l'ancienne quand la correction est purement linguistique (recommandation : non, burn-in de 20 réponses, règle existante).

---

## Q8 — Version de Python

CI figée en 3.9. FastMCP et WeasyPrint récents demandent 3.10+. Le venv de cet audit tourne en 3.13 et la suite passe. **Recommandation** : CI en 3.12 à l'étape 0 ; syntaxe 3.9 tolérée jusqu'à l'étape 5.

---

## ✅ Q9 — Rôles : 5 (brief) ou 10 (repo) ?

Les 10 rôles de la refonte sont codés, testés, et ont une matrice d'accès écrite (`docs/refonte/02`). Garder les 10. Correspondance : « direction » = `ped_admin`.

---

## Q13 — Chaînage cryptographique du journal

**Options.** A. `REVOKE UPDATE/DELETE` seulement. B. Hash chaîné par événement, vérifiable par script, exportable avec les CSV.

**Recommandation : B** (≈ 0,5 j dans l'étape 2). Argument concret face à l'ADEK sur l'inflation des notes : mesures horodatées, chaînées, rejouables.

---

## Q14 — Sort de `restitution/remediation.py`

Génération LLM de remédiation, testée, jamais appelée (le plan utilise les mini-leçons humaines). **Recommandation** : déplacer dans `workshop/` comme source de brouillons soumis à la file de revue, ou supprimer. Aucune remédiation générée n'atteint un élève sans publication humaine.

---

## Q15 — Données synthétiques et tenant pilote

`demo/seed_demo_school.py` et `PROVISION_ON_BOOT` peuvent peupler un tenant. Avec un journal source de vérité, une réponse synthétique en prod est une falsification de preuve.

**Recommandation.** Dès l'étape 2 : `payload.synthetic = true` sur tout événement issu d'un seed ; `rebuild_projection`, exports et preuves les excluent ; un test refuse `synthetic` quand `ATLAS_ENV=prod`.

---

## ✅ Q16 — Fusion dans `main`

**Décidé et fait (2026-12-06)** : la branche de session (refonte + livrables + correctif Q10) est fusionnée dans `main`. L'étape 0 repart de `main`.
