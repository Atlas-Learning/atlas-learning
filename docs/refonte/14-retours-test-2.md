# Retours du test 2 (Claude in Chrome, 2026-12-13)

Passage sur les 11 rôles avec `docs/refonte/13-scenarios-par-persona.md`. Chaque retour : corrigé, expliqué (comportement voulu) ou reporté.

## Bloquants

| # | Retour | Suite |
|---|---|---|
| T1 | Fermer un check-in presque vide efface le plan, et ses conséquences (priorités « on track », décision « 26 → 0 ») | **Corrigé.** Cause : le nouveau plan ne portait que sur les compétences vues pendant le check-in. Un check-in complet ne refait le plan que si au moins 3 élèves et 40 % de la classe ont répondu à 3 questions ou plus ; sinon le plan en cours reste (`checkin_service.needed_for_plan`, `plan_kept`). L'écran prévient avant de fermer (« Only 1 of 26 students… Close anyway / Keep it open »). |
| T2 | Chiffres du code invisibles chez l'élève | **Corrigé.** Plus de sélection de texte (rendue en gris par certains navigateurs) : un chiffre tapé remplace celui de la case ; le message d'erreur a sa place réservée. |
| T3 | La reprise d'un check-in repart à « Question 1 » | **Corrigé.** La position vient du serveur (`position`), plus d'un compteur local. |
| T4 | « Pause » bloque la page et ne permet pas de reprendre | **Corrigé.** Confirmation intégrée à la page (plus de boîte native) ; la session reste ouverte et l'accueil propose « Continue where I stopped ». |
| T5 | Refus d'accès bruts en français, 404 noire de Next.js, `/admin` en 404 | **Corrigé.** 401/403/404/409/5xx deviennent une phrase claire dans la langue de l'utilisateur, avec « Back to my home page » ; 404 habillée Atlas ; `/admin`, `/teacher`, `/department`, `/group` renvoient à l'accueil du compte. Le sélecteur de classe ne montre plus une classe à tort. |
| T6 | Éducation islamique : la validation en lot sans IA reste possible | **Corrigé.** Refusée par le serveur (409) ; l'écran remplace les étapes 3 et 4 par l'explication de la relecture qualifiée. Testé. |
| T7 | Motifs des signalements sans rapport avec la question | **Corrigé (démo).** Les deux signalements de démo portent sur des questions qui contiennent ce dont parle le commentaire. |
| T8 | IA annoncée désactivée, mais l'enseignant voit l'assistant | **Corrigé.** L'assistant n'apparaît que si l'IA est utilisable (IT + clé) ; sinon « Import from a file (CSV, JSON) ». |
| T9 | Linguiste : options arabes absentes, « Answer: » en anglais et à l'envers, formulaire qui déborde, page de 4 700 questions | **Corrigé.** Colonne arabe en arabe (options comprises), option anglaise au-dessus de chaque champ, file par pages de 30. |
| T10 | Deux personas en parallèle impossibles (onglets partagés) | **Corrigé.** Une session par onglet (sessionStorage) ; un onglet neuf reprend le dernier compte connecté. |
| T11 | Confirmations natives du navigateur partout | **Corrigé.** `components/ConfirmDialog.tsx` (EN/AR, Échap, focus) remplace les 17 `window.confirm`. |

## Contradictions et chiffres

| # | Retour | Suite |
|---|---|---|
| T12 | Famille : « travaillé en classe cette semaine » avec un plan vide | **Corrigé.** Seul le plan en cours d'une classe de l'élève compte. |
| T13 | Vue d'ensemble : titre « PPCM 64 % » mais « dénominateur commun 0 % » dessous | **Corrigé.** La liste par défaut suit la règle du titre (compétences mesurées sur 3 élèves au moins) ; « Show all grades » montre tout. |
| T14 | Compétence mise en avant différente selon l'écran | **Expliqué.** Trois questions différentes : la moins maîtrisée (direction), la cause commune signalée dans les plans (rapport), l'étape manquante commune aux classes (coordinateur). Les libellés le disent. |
| T15 | « Latest proof: 0 of 0 unlocked » | **Corrigé.** Une preuve sans élève re-mesuré n'est plus affichée. |
| T16 | Rapport : périodes mélangées | **Corrigé.** Chaque bloc dit sa période (« in the last 90 days », « last 30 days compared with the 30 days before ») ; l'usage reste en mois / trimestre (Q18). |
| T17 | Fiche d'Aisha : « 0 measured » | **Expliqué + démo.** Fiche ouverte depuis 4B Science, sans aucun check-in de sciences dans la démo ; 4B Science a maintenant deux semaines d'historique. Voir aussi Q32 (seuil de maîtrise). |
| T18 | File de revue : « 500 items » pour 4 709, « 1 items » | **Corrigé.** Le titre donne le vrai total, « The first 500 are listed », singulier. |
| T19 | `/super` : élèves de l'école entière sous « 1 class » | **Corrigé.** Élèves des classes de la matière choisie. |
| T20 | « Atlas (neutral) » côté IT, « UAE curriculum » côté enseignant | **Expliqué à l'écran.** La vue de standards (CCSS, UK…) et les repères du programme national sont deux choses ; la page IT le dit. |
| T21 | Licence « 209 of 80 », offre « Grade 4 · fractions » ; prof2 « Created 13 December » ; critère arabe du pilote « Not started » | **Corrigé (démo).** 300 places, « Pilot · all subjects K-12 », comptes créés avant le pilote, critère arabe atteint. |
| T22 | Leçons : « Students unlocked », leçon « Draft » proposée aux enseignants | **Corrigé.** « Students it could unlock » ; statut « Not reviewed yet · shown to teachers ». |
| T23 | 10B Chemistry : compétences de Grade 11 dans le plan | **Corrigé.** L'étape manquante d'un plan et des priorités n'est jamais au-dessus du niveau de la classe. |

## Arabe et sens de lecture

| # | Retour | Suite |
|---|---|---|
| T24 | Barre des devoirs de gauche à droite en arabe | **Corrigé** (et barres de la direction). |
| T25 | Chevron retour non inversé | **Non reproduit** : le chevron se retourne bien en arabe (capture à l'appui). |
| T26 | « 25, 30, 35, 40، … » | **Corrigé.** Virgule arabe dans les listes des énoncés arabes ; « □ » pour une case vide (au lieu de « ? »). |
| T27 | « لـAdam » affiché « Adamل » | **Corrigé** (« الخطوة التالية: Adam »). |
| T28 | Parent en sciences : « الرياضيات » | **Corrigé.** L'en-tête suit la matière. |
| T29 | « Loading... » en anglais sur une page arabe | **Corrigé.** Rien n'est rendu avant de connaître la langue choisie. |
| T30 | « Quick quiz » en anglais | **Expliqué.** Titre écrit par l'enseignant (contenu, non traduit). |
| T31 | Contrôles arabes : mots anglais (questions d'anglais), ₂ → √ « broken characters » | **Corrigé.** Notation scientifique admise ; contrôle des mots latins non appliqué aux matières où ils sont le contenu (anglais, informatique, sciences). |

## Mineurs et manques

| # | Retour | Suite |
|---|---|---|
| T32 | « 1 students », « 1 classes » | **Corrigé.** `fill` gère `{n|singulier|pluriel}` ; 59 textes anglais mis à jour. |
| T33 | Accueil élève : pas de prénom, quatre boutons principaux | **Corrigé.** « Hello Adam », un seul bouton principal (rejoindre la classe). |
| T34 | « My exercises » sans auteur | **Corrigé** (« written by you »). |
| T35 | Suivi des devoirs « 0 of 2 » ambigu | **Corrigé** (« 0 correct of 2 answered »). |
| T36 | Lien retour du builder qui abandonne le brouillon | **Corrigé.** |
| T37 | Classes triées 10B avant 2A | **Corrigé.** Par niveau, puis par nom. |
| T38 | Coordinateur sans sélecteur 4e / 10e | **Corrigé (démo).** Le coordinateur couvre la 4e et la 10e. |
| T39 | Échap ne quitte pas la projection | **Corrigé.** |
| T40 | « Grade 0 » | **Corrigé** (« Kindergarten »). |
| T41 | Journal : deux « opened a class » pour une ouverture | **Corrigé.** Une ligne par ouverture (2 minutes). |
| T42 | Notifications sans « Save » | **Expliqué à l'écran.** Chaque changement s'enregistre aussitôt, la page le dit. |
| T43 | Rosters sans « Sync now » ni historique d'échec | **Expliqué.** Al Noor tient son annuaire à la main : rien à synchroniser. |
| T44 | Fiche personne sans ajout / retrait de rôle | **Expliqué.** Les rôles se donnent depuis la fiche école ou organisation ; à rapprocher sur la fiche personne `[À CLARIFIER]`. |
| T45 | Fiche organisation sans demandes | **Expliqué.** La boîte n'apparaît que s'il y a des demandes. |
| T46 | Banques : étape 1 sans bouton (relecteur) | **Corrigé à l'écran.** Charger une banque est réservé au super admin, l'étape le dit. |
| T47 | Rapport de Riverside sans sélecteur de matière | **Expliqué.** Riverside n'a qu'une matière. |
| T48 | it@ voit Riverside ; rapport de Riverside = un seul enseignant | **Expliqué.** L'admin IT est celui de l'organisation (deux écoles) ; pas de seuil minimum de classes (décision D3). |
| T49 | Glossaire limité aux maths | **Reporté** : à compléter matière par matière avec le linguiste. |
| T50 | « Next step : » | **Non reproduit** dans le code ni les textes. |
| T51 | Parent ne voit pas les acquis | **Expliqué.** Dans « See more » (acquis mesurés, estimés à part). |
| T52 | Identifiants bruts, titres identiques dans la file, barre latérale coupée, e-mail sur le badge, critères tronqués | **Reporté** (écrans staff), à reprendre avec la passe UI. |
