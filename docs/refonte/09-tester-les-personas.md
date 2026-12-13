# 09 — Tester soi-même tous les personas

Pour parcourir Atlas comme chacun de ses utilisateurs, sur la base de démo (données fictives :
un groupe de deux écoles, Al Noor Academy et Riverside School, six semaines de boucle hebdomadaire).

## Lancer la démo (une commande)

Prérequis sur ton poste : Python 3.9 ou plus, Node.js 20 ou plus, Git.

```bash
git clone https://github.com/Atlas-Learning/atlas-learning.git
cd atlas-learning/04_code
make demo-up
```

La première fois, la commande installe les dépendances (quelques minutes). Ensuite :

- ouvre **http://localhost:3000/login** ;
- l'encadré **« Demo · sign in as a persona »** liste un compte par rôle : un clic suffit, sans mot
  de passe ;
- le bouton **« Switch persona »**, en haut à droite, ramène à cette liste ;
- le bouton **« العربية » / « English »** bascule la langue à tout moment ;
- les e-mails « envoyés » (liens magiques, message famille) sont écrits dans `04_code/.demo-outbox/`
  (fichiers `.eml`, à ouvrir avec un client mail ou un éditeur de texte) ;
- **Ctrl-C** arrête tout. Chaque `make demo-up` repart d'une démo neuve.

Ce mode démo n'existe jamais en production (le simulateur de connexion y est fermé).

## Les personas

| Persona | Compte | Arrive sur | À regarder, à essayer |
| --- | --- | --- | --- |
| **Enseignant** | `prof@demo.atlas` (4B, Al Noor) | Cette semaine | Le plan (2 à 4 groupes, phrase « parce que », badge mesuré / estimé) ; ouvrir un groupe : élèves, erreur observée, mini-leçon (projeter, imprimer), exercices de l'école ; « Marquer comme enseignée » ; la carte de preuve ; « Ma classe » (matrice) ; une fiche élève (fil causal, aperçu du message famille) ; « Mes exercices » → nouvel exercice : essayer l'énoncé des bus (« every 4 minutes … every 6 minutes … together ») avec 24 puis 12, ou un QCM avec 1/2 et 2/4 ; section « Homework » en bas de la semaine : suivre le devoir de démo, en assigner un depuis un groupe (« Set as homework ») |
| **Élève** | `eleve01@demo.atlas` … | Ma session | Rejoindre un check-in avec le code projeté par l'enseignant (voir la boucle ci-dessous) ; la session : pas de minuteur, progression en points, maths de gauche à droite en arabe ; l'écran de fin, puis la question de sortie de l'enseignant (hors mesure) ; « My homework » sur l'accueil : commencer le devoir sans code |
| **Parent** | `parent1@demo.atlas` | Mon enfant | Sur téléphone de préférence (ou fenêtre étroite) : débloqué ce mois, en cours, 5 minutes à la maison ; « See more » (compétences en cours, acquis mesurés et estimé à part), sans centile ni comparaison |
| **Coordinateur maths** | `coord@demo.atlas` | Revue de département | Causes racines communes × classes 4B / 4C, la lecture de chaque ligne, les actions du mois et leur effet (sans nom d'enseignant), la décision du mois précédent et son effet ; consigner une décision ; changer de mois |
| **Direction** | `admin@demo.atlas` | Vue d'ensemble de l'école | « Reports » : preuves par niveau, enseignants actifs (MAU / QAU), pack de preuves (télécharger, imprimer), « ce que la direction ne voit pas » ; « Classes & licences » : sièges, pilote, statut d'usage par classe, ouvrir le plan d'une classe |
| **Groupe scolaire** | `group@demo.atlas` | Vue multi-écoles | Les deux écoles comparées sur le même graphe, la cause commune, « ce que cela suggère », l'export ; ouvrir les preuves d'une école |
| **IT de l'école** | `it@demo.atlas` | Set-up | Cinq pages : mise en place (les quatre étapes et leur état), connexion (SSO, domaines, accès parents), rosters (source, synchronisation, historique, vue curriculaire en lecture), notifications (message famille par école, jour et heure du plan) ; « Data and compliance » : rétention 30 jours, hébergement UAE (Oracle Cloud), réglage « import IA » par école (désactivé par défaut), chercher un élève, l'exporter, l'effacer, journal d'audit en phrases |
| **Super admin (toi)** | `ops@atlas.io` | Choose a class | « Accounts » : chercher une organisation, une école ou une personne (nom, e-mail, O-/S-/U-), modifier sièges, domaine, admins, notes, verrouiller un compte ; « Choose a class » : matière → école → classe, puis les vues enseignant avec le bandeau « as super admin » (semaine, classe, fiche élève, check-in) ; « Schools and pilots » : étape, dates et critères du pilote, brouillon de rapport ; « Curriculums » : importer un CSV d'attendus, mapper, publier ; « Review queue » et « Lessons » |
| **Relecteur de contenu** | `relecteur@atlas.io` | File de revue | Filtrer par source (signalements, validation, écoles, arabe) ; vérifier qu'aucune action réservée au super admin n'apparaît ; l'éditeur de leçons |
| **Linguiste** | `linguiste@atlas.io` | Validation de l'arabe | La file (vide dans la démo : tout est validé), le glossaire |

Les autres comptes de la liste (`prof2@`, `prof3@`, autres élèves) servent à comparer : `prof2@`
enseigne à Riverside (autre école du groupe), `prof3@` en 4C (même niveau que 4B).

**Toutes les matières (2026-12-13)** : `matieres@demo.atlas` a une classe par matière, de la
maternelle à la 12e (KG2 Arts, 2A English, 4B Islamic Education, 5A Physical Education, 6A Arabic,
7A Social Studies, 8A Computing and AI, 9A Biology, 9B Business, 10B Chemistry, 11A Physics,
12A Health Sciences), avec 12 élèves chacune (`art01…`, `eng01…`, `isl01…`, `pe01…`, `ara01…`,
`soc01…`, `ict01…`, `bio01…`, `bus01…`, `che01…`, `phy01…`, `hsc01…`). L'éducation islamique n'a
aucune question en mesure (relecture qualifiée obligatoire) : l'écran le dit, sans check-in.
Scénarios complets, persona par persona : `13-scenarios-par-persona.md`.

## La boucle complète, à deux fenêtres

C'est le cœur du produit : un check-in, un plan, une leçon, une re-mesure, une preuve.

1. **Fenêtre 1** : `prof@demo.atlas` → « Launch a check-in ». Un code à 4 chiffres s'affiche
   (« Project » : mode plein écran, sans aucun nom d'élève).
2. **Fenêtre 2, en navigation privée** (pour garder deux sessions) : `eleve01@demo.atlas` → saisir le
   code → répondre jusqu'à la fin. Recommencer avec `eleve02@`, `eleve03@` si tu veux.
3. Fenêtre 1 : « Close check-in » → le plan de la semaine se met à jour.
4. Ouvrir un groupe → « Mark as taught » → retour à « This week » → « Start re-check » : un nouveau
   code.
5. Fenêtre 2 : un élève du groupe (son identifiant `4B-07` correspond au compte
   `eleve07@demo.atlas`) rejoint et répond.
6. Fenêtre 1 : clore le re-check → « See proof » : « X sur Y ont débloqué », élève par élève.

## Ce qu'on vérifie partout

- Aucun rouge pour une lacune : teal = maîtrisé, ambre = prochaine étape, sable = non mesuré,
  hachures = estimé.
- Aucun nom d'élève sur un écran projeté.
- La direction et le groupe ne voient jamais un résultat par enseignant.
- Chaque écran existe en anglais et en arabe, de droite à gauche, chiffres occidentaux.

## Noter ce qu'on trouve

Une ligne par constat dans la section « Observations à trancher » de `07-tests-beta.md` (écran,
persona, langue, ce qui est attendu, ce qui se passe), ou directement dans la conversation avec
Claude : chaque constat reproductible devient un correctif.
