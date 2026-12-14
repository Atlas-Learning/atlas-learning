# 17 — Maquettes v3 : ce qui est fait, ce qui reste à trancher

Les maquettes v3 (`maquettes/v3/`, 121 écrans, livrées le 2026-12-14) sont appliquées aux 56 écrans de `16-ecrans.md` et aux sept e-mails. La règle suivie : **l'app fait foi pour le comportement**, les maquettes pour l'apparence. Un élément de maquette sans donnée dans l'app n'a pas été inventé : il est listé ici.

Ce document sert à décider, écart par écart : faire évoluer l'app (nouvelle donnée, nouvel endpoint), ou corriger la maquette.

## Ce qui est fait

| Espace | Écrans | Fichiers de textes |
|---|---|---|
| Socle : boutons à tranche, cartes, titres en Rubik, coques du haut et latérale, tiroir mobile, dialogues, états vides, erreur, chargement, sélecteur de matière, Dalil | transverses | `lib/i18n.ts` |
| Connexion, onboarding, 404, parent | 1 à 5, 27 à 30, 43, 44 | `i18n-screens/access.ts` |
| Enseignant : semaine, classe, groupe et leçon, preuve, check-in | 6 à 10 | `i18n-screens/teacher-loop.ts` |
| Enseignant : fiche élève, devoirs, évaluations, exercices, dépôts, assistant | 11 à 21 | `i18n-screens/teacher-tools.ts` |
| Élève : accueil et carte, question, fin, rejoindre, évaluation, trois âges | 22 à 26 | `i18n-screens/student.ts` |
| Direction, département, groupe, IT | 31 à 42 | `i18n-screens/school.ts` |
| Linguiste, contenu Atlas, super admin, console | 45 à 60 | `i18n-screens/atlas.ts` |
| E-mails (sept gabarits) | — | `src/notify/templates.py` |

Changements de comportement, au-delà de l'habillage :

- **Âge de l'élève** : `GET /me` renvoie `own_grade`, le niveau de la classe principale de l'élève. L'écran élève en tire sa variante : Dalil jeune et grandes réponses jusqu'au Grade 2, aucun personnage à partir du Grade 9.
- **Entraînement libre** : il se fait dans la matière affichée à l'accueil de l'élève (avant : toujours en maths).
- **Demandes de support** : annuler la note de clôture annule vraiment. Avant, annuler clôturait la demande sans note.
- **Dialogues** : « Why this exercise? », le signalement d'une question, le renvoi du linguiste, le rejet et la quarantaine en revue, le changement de domaine d'une organisation passent par un dialogue dans la page, avec les mêmes appels d'API.
- **Impression** : le rapport de preuves et la mini-leçon ont leur feuille A4, sans la coque et sans nom d'élève.

## Fusion avec les corrections du test 3

Les 56 retours du test 3 (`15-retours-test-3.md`) ont été corrigés sur `main` pendant le redesign. Chaque correction a été reportée dans les écrans redessinés. Là où les deux versions se contredisaient, le comportement de `main` a été gardé, dans le nouvel habillage :

- **Demandes de support** : la réponse se saisit dans la page (« Send and mark as done ») et reste affichée sous « Done ». Le dialogue de note de clôture ajouté par le redesign est retiré.
- **Assistant sans IA** : plus de zone de saisie du tout.
- **Fin de séance élève** : titre « Mastered today ».
- **Entraînement libre** : l'accueil passe la matière affichée, par défaut celle de la classe principale ; une matière sans question en mesure affiche une explication.
- **Navigation de l'enseignant** : en ligne à partir de 1024 px, sinon sur une seconde ligne qui défile.

Corrigé ensuite (2026-12-14) :

- **Un seul mot pour une action ouverte** : « To teach », en ambre, sur la liste de la semaine et sur la page du groupe.
- **Check-in planifié en projection** : il dit « Scheduled — start it to get a code », ni « entrez ce code » ni « fermé ».
- **Demandes de support** : une réponse qui ne part pas affiche l'erreur sous le champ, et le texte saisi reste.

## À trancher : la maquette montre, l'app n'a pas la donnée

### Élève

- **Entraînement avec retour immédiat** (« juste », « pas encore ») : toutes les séances de l'app sont des mesures, sans correction affichée. Il faut un mode entraînement côté moteur et API. Non fait.
- **« My goal: 3 tiles this week »** : objectif fixé par l'élève. Aucune donnée. Non fait.
- **Fond de nuit** (accueil de nuit, lycée) : aucun réglage. Le lycée est en clair, sans personnage.
- **Tuiles « pas explorées »** : la trajectoire ne donne pas le nombre total de compétences de la matière. La carte montre les tuiles maîtrisées, la prochaine et la brume.
- **« Pick up where you stopped »** : la maquette cite la compétence et « Question 3 of 8 » ; l'app ne garde que la séance en pause.
- **Maternelle à G2** : « Play », « Listen again » supposent une voix, qui n'est pas produite (`Voix.md` du kit).
- **Matière d'une séance** : inconnue pour un check-in rejoint par code, une évaluation de l'enseignant et la question de sortie : fond de la famille « maths » par défaut.

### Parent

- **Onglets du bas** (Home, Progress, Messages, Settings) : Messages et Settings n'ont aucune donnée. « See more » est gardé.
- **Titres de confirmation personnalisés** (« Open Amira's page ») : ni prénom ni adresse ne sont connus avant l'ouverture du lien.

### Enseignant

- **Sélecteur de matière** au-dessus de « Cette semaine » : dans l'app, la matière passe par le sélecteur de classe.
- **Semaine** : « 18 students joined » sur un check-in ouvert ; « three proofs are ready, one is pending » sur un plan terminé.
- **Ma classe** : colonne « Detail » de la carte des compétences, filtres par domaine, colonnes « Next step » et « This week » de la liste d'élèves.
- **Groupe** : « Action 1 of 4 », « Restore » pour une action écartée, « Choose exercises ».
- **Check-in** : « Opens on [day] at [time] », compteur « in the class ».
- **Fiche élève** : cartes « This week » (groupe de l'élève) et « In plain words ».
- **Devoirs** : titre d'un devoir, pastilles Open / Done / Cancelled, nombre libre de questions (l'app propose 5, 8, 10, 15), rappel par élève (le rappel de l'app est global).
- **Évaluations** : « Save draft », titre-conclusion des résultats. À trancher au regard de « jamais de note » : l'app affiche « c of n correct » par élève et le pourcentage par exercice.
- **Exercices** : « Archive » au menu ; options en quatre champs avec bouton radio (l'app garde une option par ligne).
- **Dépôts** : pastille « Reading… » et date par document.
- **Assistant** : compteur « requests left today », actions par message.

### Direction, département, groupe, IT

- **Vue d'ensemble** : bouton « Export », colonnes par classe. L'absence de résultat par classe est volontaire (invariant 4).
- **Classes et licences** : titre « n of n places are in use ».
- **Preuves** : lien « Open the proof » par niveau, date de la dernière preuve.
- **Groupe** : colonne « Least mastered skill » par école.
- **Mise en place IT** : les étapes de la maquette ne sont pas celles de l'app (SSO, annuaire, domaines, parents).
- **Connexion IT** : « Connect » Microsoft, « Add a domain », interrupteur d'accès parents : c'est Atlas qui règle ces points, aucun endpoint.
- **Annuaire** : « Change source », « See the n students », état « en cours » persistant.
- **Messages aux familles** : choix du jour et de l'heure du message mensuel, bouton « Save » (l'app enregistre chaque choix aussitôt).
- **Données** : colonne « Who » du journal (l'API ne renvoie que l'identifiant), date de fin de conservation légale.

### Équipe Atlas

- **Choisir une classe** : trois listes et « Open the class » ; l'app garde ses trois étapes.
- **Banques** : statut par étape, « Generate the next batch ».
- **Correspondance** : « Link / Unlink », « Save the draft » ; un programme publié reste modifiable dans l'app, `etats.md` le veut en lecture seule.
- **Imports** : une seule zone de dépôt, statut « Reading… ».
- **Organisation** : « Name → Edit ».

### Icônes manquantes dans le jeu

Micro (dictée), enveloppe, pause, lecture. Les écrans utilisent l'icône la plus proche.

## Textes à revoir

- L'arabe de toutes les clés de `lib/i18n-screens/` et des e-mails est une proposition : à relire par le linguiste (`relecture-arabe.csv` les exporte).
- Page parent : les lignes disent « skills mastered », la note de bas d'écran « tile ». À harmoniser.
- `parent.position` (« …vs. higher-education expectations »), affiché si le résumé famille ne charge pas : texte hérité.
- Charte : `01-produit.md` dit « pas de badges » ; les tuiles sont une collection. La règle est à réécrire en « une seule collection, les tuiles, liées à une mesure ».
