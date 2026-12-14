# 16 — Liste des écrans à redessiner

Inventaire du front `04_code/web/app/` au 2026-12-14 : 65 routes, dont 9 simples redirections, soit **56 écrans réels**, plus les éléments transverses (section 13). Sert de liste de travail pour préparer les maquettes avec le design system (`15-design-system.md`).

Chaque écran existe en anglais et en arabe (droite à gauche). Chaque page de données a trois états de base : chargement, erreur, contenu. La colonne « États à maquetter » liste ce qui demande un dessin en plus de l'état nominal. Les maquettes actuelles sont dans `maquettes/v2/` (41 images).

Ordre conseillé : d'abord les éléments transverses (coque, états génériques, composant de question), puis l'élève, l'enseignant, le parent, la direction, et enfin les écrans internes Atlas.

## 1. Connexion et onboarding (sans coque)

| # | Route | Qui | Écran | États à maquetter |
|---|---|---|---|---|
| 1 | `/login` | public | Connexion par SSO : panneau de marque sombre et carte de connexion (un bouton par fournisseur, liens parent et staff) | Fournisseurs en chargement ; aucun fournisseur ; erreur SSO ou lien expiré ; mode démo (choix du persona) ; mobile sans panneau de marque |
| 2 | `/login/confirm` | staff (lien magique) | Carte « confirmer l'ouverture du lien » | Envoi en cours |
| 3 | `/staff/login` | coordinateur, groupe, super admin | Demander un lien par e-mail | Formulaire ; « lien envoyé » |
| 4 | `/onboarding` | admin IT | Brancher une école par Google Workspace | Un seul état |
| 5 | 404 (`not-found.tsx`) | tous | Page introuvable | Un seul état |
| — | `/`, `/oauth/callback` | tous | Aiguillage et retour SSO | Chargement plein écran seulement |

## 2. Enseignant (coque « top »)

Le coordinateur et la direction ouvrent certaines de ces pages en lecture seule (sans boutons d'action). Le super admin les ouvre avec un bandeau « vous consultez … en super admin ».

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 6 | `/teacher/[classroomId]/week` | **Cette semaine** : conclusion du plan en titre, bouton « Launch a check-in », 4 actions au plus, devoirs, message aux familles | Aucun plan ; plan terminé ; matière sans mesure ; check-in ouvert (« Resume ») ; re-check planifié ; action faite, écartée ; lecture seule |
| 7 | `/teacher/[classroomId]` | **Ma classe**, 4 onglets : Priorités, Carte des compétences, Élèves, Évaluations | Chaque onglet ; aucune donnée ; ligne de compétence dépliée avec les prénoms ; filtres de la carte |
| 8 | `/teacher/[classroomId]/actions/[actionId]` | **Groupe et mini-leçon** : carte Groupe, carte Leçon, exercices de l'école, barre d'action | Édition du groupe ; groupe estimé ; pas de leçon (demande à Atlas) ; **projection plein écran de la leçon** ; **version imprimable** ; barre du bas selon le statut (proposée, faite, écartée) |
| 9 | `/teacher/[classroomId]/actions/[actionId]/proof` | **Carte de preuve** : avant et après par élève, piste avec point et bande d'incertitude | En attente ; calculée ; re-check planifié, ouvert, fermé ; « lien copié » ; mobile en lignes empilées |
| 10 | `/teacher/[classroomId]/checkin/[checkinId]` | **Check-in projeté** : code à 4 chiffres, compteurs, tuiles anonymes | Planifié, ouvert, fermé ; complet ou ciblé ; **plein écran sur fond sombre** ; dialogue « trop peu d'élèves » |
| 11 | `/teacher/[classroomId]/s/[studentId]` | **Fiche élève**, 4 onglets : Diagnostic, Compétences, Famille, Évaluations de l'enseignant | Chaque onglet ; aucune lacune ; diagnostic en chaîne ; **modale de pratique ciblée** ; explication du tuteur ; parents liés (ajout, retrait) |
| 12 | `/teacher/[classroomId]/homework` | Liste des devoirs | Vide |
| 13 | `/teacher/[classroomId]/homework/new` | Donner un devoir (compétences, nombre, échéance, destinataires) | Pré-rempli depuis un groupe ; erreur |
| 14 | `/teacher/[classroomId]/homework/[homeworkId]` | Suivre un devoir : chiffres clés, tableau par élève | Édition en ligne ; relance envoyée ; annulation (confirmation danger) |
| 15 | `/teacher/[classroomId]/assessments/new` | Composer une évaluation de l'enseignant (hors mesure) : mes exercices, banque Atlas, ordre | Aucun exercice ; banque vide ; ce qui manque |
| 16 | `/teacher/[classroomId]/assessments/[sequenceId]` | Résultats : matrice élève × question | Ouverte, fermée ; exercice suspect ; suppression |
| 17 | `/teacher/lessons` | **Mes exercices** : bibliothèque de l'école | Vide ; avec ou sans IA ; menu « … » ; modale d'aperçu élève ; bandeau « exercices suspects » |
| 18 | `/teacher/lessons/new` | Écrire ou modifier un exercice, avec aperçu élève en direct | Création, modification ; contrôles bloquants ; dépôt de figure ; abandon du brouillon |
| 19 | `/teacher/imports` | Déposer un document pour en tirer des exercices | Avec ou sans IA ; lecture en cours ; historique vide |
| 20 | `/teacher/imports/[importId]` | Relire le brouillon d'un dépôt avant publication, barre d'action collante | Ouvert, fermé ; publication réussie ; **dialogue de recadrage de figure** ; rien de publiable |
| 21 | `/teacher/assistant` | Conversation avec l'assistant d'exercices | IA désactivée ; fil vide ; « Atlas réfléchit » ; limite atteinte ; dictée en cours ; **modale d'écriture à la main** |

## 3. Élève (coque « top » sans menu, largeur étroite)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 22 | `/student` | **Accueil** : bonjour, reprise, évaluations de l'enseignant, mes devoirs, rejoindre un check-in, entraînement libre | Séance en pause ; devoirs à faire, en cours, relancés, tous faits ; rien à faire |
| 23 | `/student` (séance) | **Question** : progression, énoncé, figure, réponse, « Submit » | QCM (2 colonnes, figures possibles), nombre, réponse courte ; réponse choisie ; **réponse enregistrée** (jamais juste ou faux en mesure) ; question de sortie de l'enseignant ; dialogue de pause |
| 24 | `/student` (fin) | **Fin de séance** : « Session complete », « You unlocked … », « Next step » | Avec ou sans déblocage ; jamais de score |
| 25 | `/student/join` | Rejoindre un check-in : 4 cases de code | Code incomplet ; code inconnu ou fermé ; pas dans la classe |
| 26 | `/student/assessment/[sequenceId]` | Passer l'évaluation de son enseignant, sans note | Question ; terminé ; évaluation fermée |

Aujourd'hui l'interface élève est la même de la maternelle à la 12e. Le kit prévoit trois âges (maternelle à G2, G3 à G8, G9 à G12 avec fond `night` en option), une carte en tuiles à l'accueil et un retour immédiat en entraînement : ce sont des écrans nouveaux, à décider avant de les dessiner (`15-design-system.md`, « Ce qui n'est pas encore branché »).

## 4. Parent (coque « top », pensé pour le téléphone)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 27 | `/parent` | Demander un lien par e-mail | Formulaire ; « lien envoyé » ; lien expiré |
| 28 | `/parent/confirm` | Confirmer le lien | Un seul état |
| 29 | `/parent/[studentId]` | **Mon enfant** : débloqué ce mois, travaille en ce moment, activité de 5 minutes | Rien de débloqué ; rien en cours ; pas d'activité ; plusieurs matières ; fratrie (sélecteur d'enfant) |
| 30 | `/parent/[studentId]` (voir plus) | En cours et maîtrisé jusqu'ici, part estimée hachurée à part | « Show all » |

## 5. Direction (coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 31 | `/admin/[schoolId]` | **Vue d'ensemble** : compétence la moins maîtrisée, chiffres clés, tableau des classes | Aucune compétence mesurée ; part estimée |
| 32 | `/admin/[schoolId]/classes` | **Classes et licences** (usage seulement), demande à Atlas | Dépassement de places ; aucune classe ; variante admin IT ; demande envoyée, traitée |
| 33 | `/admin/[schoolId]/report` | **Preuves par niveau**, à imprimer ou exporter | **Version imprimable** ; aucun niveau ; aucun gain ; ouvert depuis le groupe |
| 34 | `/admin/[schoolId]/arabic` | Ancienne relecture de l'arabe, absente du menu | `[À CLARIFIER]` à garder ou à retirer au profit de `/linguist` |

## 6. Coordinateur de département (coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 35 | `/department/[schoolId]` | **Revue de département** : décision précédente et son effet, étapes manquantes × classes, actions menées, décision du mois | Aucun niveau attribué ; aucune classe ; mois passé en lecture seule ; décision enregistrée |

## 7. Groupe scolaire (coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 36 | `/group/[organizationId]` | **Vue multi-écoles** : cause commune, chiffres clés, tableau des écoles | Aucune cause commune ; aucune école |

## 8. Admin IT (coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 37 | `/it` | **Mise en place** en 4 étapes | Étape à faire, en attente, faite ; erreur de synchro |
| 38 | `/it/sign-in` | Connexion : SSO, domaines, accès parents | Aucun SSO ; aucun domaine |
| 39 | `/it/rosters` | Annuaire et synchronisation | Gestion à la main ; synchro en cours ; **synchro bloquée** ; aucun historique |
| 40 | `/it/people` | Élèves et enseignants (2 onglets, recherche) | Aucun résultat ; « pas de compte » |
| 41 | `/it/notifications` | Messages aux familles et e-mail « plan prêt » | Enregistré ; erreur |
| 42 | `/it/data` | Données et conformité, réglage de l'IA, export et effacement d'un élève, journal d'audit | Effacement (confirmation danger) ; conservation légale ; journal vide |

## 9. Linguiste

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 43 | `/linguist/login` | Demander un lien | « Envoyé » ; lien expiré |
| 44 | `/linguist/confirm` | Confirmer le lien | Un seul état |
| 45 | `/linguist` | **File de validation de l'arabe** : anglais et arabe côte à côte, contrôles automatiques, glossaire | File vide ; mode édition ; pas encore d'arabe ; formulaire de renvoi |

## 10. Contenu Atlas (relecteur et super admin, coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 46 | `/ops/review` | **File de revue** : filtres par source, liste et panneau de détail | Aucune sélection ; file vide ; signalement ouvert ; action à motif ; menu « More actions » |
| 47 | `/ops/banks` | **Banques de matières** en 4 étapes, par matière | IA indisponible ; éducation islamique (relecture qualifiée) ; confirmations |
| 48 | `/ops/questions` | Écrire des questions hors gabarit | Aucune compétence ; formulaire ouvert ; proposition IA en cours |
| 49 | `/ops/lessons` | Mini-leçons : liste et éditeur | Liste ; éditeur ; vide |
| 50 | `/ops/curricula` | Programmes officiels et import (super admin) | Formulaire d'import ; vide |
| 51 | `/ops/curricula/[frameworkId]` | Correspondance programme ↔ compétences, 3 colonnes | Brouillon, publié ; aucune ligne choisie |
| 52 | `/ops/tenants` | Écoles clientes et pilotes | Aucune sélection ; rapport de pilote affiché |

## 11. Super admin (coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 53 | `/super` | Choisir matière → école → classe | Aucune école ; ajout de matière ouvert |
| 54 | `/super/ai` | Clé d'API de l'IA | Aucune clé ; clé valide, invalide |
| 55 | `/super/imports` | Importer un programme de matière | IA désactivée ; lecture en cours |
| 56 | `/super/imports/[id]` | Relire un brouillon d'import, 3 onglets, barre collante | Brouillon, publié, abandonné |

## 12. Console support (super admin, coque « side »)

| # | Route | Écran | États à maquetter |
|---|---|---|---|
| 57 | `/console` | Recherche de comptes, demandes des écoles, création d'organisation | Aucun résultat ; formulaire de création |
| 58 | `/console/o/[id]` | Fiche organisation, 6 cartes | Changement sensible du domaine ; retrait de rôle |
| 59 | `/console/s/[id]` | Fiche école | Aucune classe |
| 60 | `/console/u/[id]` | Fiche personne | Compte verrouillé |

Les numéros 23, 24 et 30 sont des étapes d'une même route, comptées à part parce qu'elles demandent leur propre maquette : la liste va donc jusqu'à 60. Redirections sans interface : `/teacher`, `/admin`, `/department`, `/group`, `/console/o`, `/console/s`, `/console/u`.

## 13. Éléments transverses

À dessiner en premier : ils reviennent sur tous les écrans.

- **Coque « top »** (enseignant, élève, parent) : barre blanche de 64 px, logo, sélecteur de classe ou d'enfant, 3 à 4 entrées, langue, bouton compte ; sur téléphone, une deuxième ligne d'onglets défilants.
- **Coque « side »** (direction, coordinateur, groupe, IT, linguiste, relecteur, super admin) : barre latérale de 256 px par sections, pied avec e-mail, langue, déconnexion ; version mobile compacte.
- **Menu compte**, **sélecteur de classe**, **sélecteur d'enfant**, **sélecteur de matière** (pastilles jusqu'à 5, liste au-delà), **bascule de langue**.
- **Bandeaux** : « vous consultez … en super admin », « retour au département », exercice suspect.
- **États génériques** : chargement, état vide (les 15 illustrations du lot C4 du kit sont faites pour cela), erreur de page.
- **Blocs communs** : en-tête de page (sur-titre, titre-conclusion, sous-titre, actions), chiffres clés, onglets avec compteur, « Show all », pastilles d'état et de statut, légende (maîtrisé, prochaine étape, non mesuré, estimé), repère de programme.
- **Dialogues** : confirmation (normale et danger), pratique ciblée, aperçu élève d'un exercice (feuille du bas sur mobile), recadrage de figure, écriture à la main, signaler une question, « Why this exercise? ». La note de clôture d'une demande de support utilise encore une fenêtre native du navigateur : à remplacer par un dialogue.
- **Composant de question élève** : progression, énoncé avec maths, figure, trois formats de réponse, barre du bas. Onze types de figures générées : barre et cercle de fraction, droite graduée, horloge, rectangle, cercle avec rayon, triangle rectangle, angles (trois variantes), points dans un repère.
- **Projection** : check-in (fond sombre) et leçon (fond blanc, très gros texte).
- **Impression** : rapport de preuves, mini-leçon.
- **E-mails** (gabarits serveur, `src/notify/templates.py`, bilingues) : lien parent, lien staff, lien linguiste, lien admin, résumé hebdomadaire, « plan prêt », message famille mensuel. Hors du front, mais à habiller avec le même système (lot F5 du kit).

## Format de livraison conseillé

Pour chaque écran : une version ordinateur et une version téléphone quand le rôle l'utilise sur téléphone (élève, parent, enseignant), en anglais, plus une version arabe pour au moins un écran par espace. Nommer les fichiers comme dans `maquettes/v2/` (`enseignant-cette-semaine`, `eleve-question`…), pour les relier à cette liste.
