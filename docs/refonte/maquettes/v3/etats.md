# États restants

Les états secondaires de la liste des écrans (`16-ecrans.md`) qui n'ont pas de maquette dédiée. Chacun s'obtient en appliquant un modèle déjà dessiné sur la page « 0 · Éléments transverses » du canevas : état vide, erreur, chargement, dialogue (normal ou danger), bandeau, pastille de statut. Aucun ne demande une mise en page nouvelle.

Règles communes :

- **État vide** : l'illustration du lot C4 indiquée, un titre, une phrase, une action au plus.
- **Erreur** : jamais de rouge sur toute la page ; le texte dit ce qui s'est passé et quoi faire.
- **Chargement** : la forme de la page en gris, jamais une roue seule.
- **Dialogue danger** : le bouton d'action est en gris foncé (décision du 2026-12-14 : le rouge `danger` est réservé aux erreurs du système), le bouton d'annulation reste le plus proche du pouce.
- **Bandeau** : fond pastel, texte en `ink`, une action au plus.

| Écran | État | Modèle | Illustration | Texte affiché | Action |
| --- | --- | --- | --- | --- | --- |
| 1 · Connexion | Fournisseurs en chargement | Chargement | — | Two button outlines in place of the providers | — |
| 1 · Connexion | Aucun fournisseur | Vide | noResults | No sign-in method is set up for this school | Contact your school |
| 1 · Connexion | Erreur SSO ou lien expiré | Erreur | expired | This link has expired | Ask for a new link |
| 1 · Connexion | Mode démo | Mise en page | — | Choose a role to explore: one line per persona | — |
| 1 · Connexion | Téléphone | Mise en page | — | The card alone, logo above, no brand panel | — |
| 2 · Confirmer le lien | Envoi en cours | Statut | — | The button reads “Opening…” and cannot be pressed twice | — |
| 8 · Groupe et leçon | Édition du groupe | Dialogue | — | Edit the group: add or remove names | Save the group |
| 8 · Groupe et leçon | Groupe estimé | Bandeau | tuile mist | This group is partly estimated until the next check-in | — |
| 8 · Groupe et leçon | Pas de leçon | Vide | noLesson | No lesson for this skill yet | Ask Atlas for a lesson |
| 8 · Groupe et leçon | Barre du bas : faite, écartée | Statut | — | Done on [date] · Dismissed | Open the proof · Restore |
| 10 · Check-in | Planifié | Statut | — | Opens on [day] at [time] | Open now |
| 10 · Check-in | Complet ou ciblé | Statut | — | Sub-title: “Whole class” or “Group of 9” | — |
| 10 · Check-in | Trop peu d’élèves | Dialogue | — | Only [n] students have joined | Wait · Close anyway |
| 12 · Devoirs | Vide | Vide | noExercise | No homework yet | Give homework |
| 13 · Donner un devoir | Erreur | Erreur | — | Message under the field: “Choose at least one skill” | — |
| 14 · Suivre un devoir | Relance envoyée | Statut | — | Chip “Reminder sent” on the student’s line | — |
| 14 · Suivre un devoir | Annulation | Dialogue danger | — | Cancel this homework? | Cancel homework |
| 15 · Composer | Aucun exercice | Vide | noExercise | You have no exercise yet | Write an exercise |
| 15 · Composer | Banque vide | Vide | noResults | No question in the Atlas bank for this skill | — |
| 16 · Résultats | Ouverte | Statut | — | Chip “Open”, results fill in as students answer | Close the assessment |
| 16 · Résultats | Suppression | Dialogue danger | — | Delete this assessment? | Delete |
| 17 · Mes exercices | Vide | Vide | noExercise | Your school has no exercise yet | Write an exercise |
| 17 · Mes exercices | Sans IA | Mise en page | — | The assistant entry is hidden | — |
| 17 · Mes exercices | Menu « … » | Menu | — | Edit · Duplicate · Archive | — |
| 18 · Écrire un exercice | Contrôles bloquants | Erreur | — | “Before you save” lists what is missing; Save is disabled | — |
| 18 · Écrire un exercice | Abandon du brouillon | Dialogue danger | — | Discard this draft? | Discard |
| 19 · Déposer | Lecture en cours | Statut | — | Chip “Reading…” on the document’s line | — |
| 19 · Déposer | Historique vide | Vide | noResults | No document yet | Choose a file |
| 20 · Relire un dépôt | Publication réussie | Bandeau | — | 3 exercises published to your school | See my exercises |
| 20 · Relire un dépôt | Rien de publiable | Vide | noExercise | Nothing can be published yet | Edit the drafts |
| 20 · Relire un dépôt | Fermé | Mise en page | — | Read only, no action bar | — |
| 21 · Assistant | IA désactivée | Vide | denied | The assistant is turned off for your school | — |
| 21 · Assistant | Fil vide | Vide | — | Three example requests to start from | — |
| 21 · Assistant | Limite atteinte | Bandeau | — | You have reached today’s limit | — |
| 27 · Parent | Lien expiré | Erreur | expired | This link has expired | Send me a new link |
| 29 · Parent | Fratrie | Mise en page | — | Child selector open, as on the Menus board | — |
| 31 · Vue d’ensemble | Aucune compétence mesurée | Vide | noCheckIn | No skill has been measured yet | — |
| 32 · Classes et licences | Dépassement de places | Bandeau | — | You are using [n] more places than planned | Ask Atlas for more places |
| 32 · Classes et licences | Aucune classe | Vide | noStudents | No class yet | — |
| 32 · Classes et licences | Demande traitée | Statut | — | Chip “Answered” with the date | — |
| 33 · Preuves | Aucun niveau, aucun gain | Vide | noResults | No proof yet: the re-checks are still to come | — |
| 35 · Département | Aucun niveau attribué | Vide | denied | No grade is assigned to you yet | — |
| 35 · Département | Mois passé | Mise en page | — | Read only; the decision cannot be changed | — |
| 35 · Département | Décision enregistrée | Statut | — | Recorded on [date] | — |
| 36 · Groupe | Aucune cause commune | Mise en page | — | Title: “No step is shared by several schools this month” | — |
| 36 · Groupe | Aucune école | Vide | noStudents | No school in this group yet | — |
| 38 · Connexion IT | Aucun SSO, aucun domaine | Vide | — | Empty card: “No sign-in provider connected” | Connect · Add a domain |
| 39 · Annuaire | Aucun historique | Vide | — | Empty table: “No sync yet” | Sync now |
| 40 · Personnes | Aucun résultat | Vide | noResults | No one matches this name | — |
| 41 · Messages | Erreur | Bandeau | — | Not saved. Try again. | Save |
| 42 · Données | Effacement | Dialogue danger | — | Erase this student’s data? | Erase data |
| 42 · Données | Conservation légale | Bandeau | — | This data must be kept until [date] | — |
| 42 · Données | Journal vide | Vide | — | Empty table: “No event yet” | — |
| 45 · Linguiste | File vide | Vide | upToDate | Nothing to validate | — |
| 45 · Linguiste | Pas encore d’arabe | Vide | — | Arabic panel: “No Arabic yet” | Write the Arabic |
| 45 · Linguiste | Renvoi | Dialogue | — | Send back with a note | Send back |
| 46 · File de revue | Aucune sélection, file vide | Vide | upToDate | Choose an item · Nothing to review | — |
| 46 · File de revue | Action à motif | Dialogue | — | Reject this question? A reason is required | Reject |
| 47 · Banques | IA indisponible | Bandeau | — | The assistant is not available: generation is paused | — |
| 48 · Questions | Aucune compétence | Vide | noResults | Choose a subject to see its skills | — |
| 49 · Mini-leçons | Vide | Vide | noLesson | No lesson yet | Write a lesson |
| 50 · Programmes | Vide | Vide | noResults | No curriculum yet | Import a curriculum |
| 51 · Correspondance | Publié | Mise en page | — | Read only, chip “Published” | — |
| 52 · Écoles | Aucune sélection | Vide | — | Choose a school to see its pilot report | — |
| 53 · Choisir une classe | Aucune école | Vide | noStudents | No school for this subject yet | — |
| 54 · Clé de l’IA | Aucune clé, clé invalide | Statut | — | “No key yet” · chip “Invalid” in the danger colour | Save |
| 55 et 56 · Imports | Lecture en cours, publié, abandonné | Statut | — | Chips “Reading…”, “Published”, “Abandoned”; read only once published | — |
| 57 · Console | Aucun résultat | Vide | noResults | No account matches | — |
| 58 · Organisation | Domaine, retrait de rôle | Dialogue danger | — | Change the domain? Everyone is signed out · Remove this role? | Change · Remove |
| 59 · École | Aucune classe | Vide | noStudents | No class yet | — |
