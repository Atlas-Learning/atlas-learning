# 11 — Retours du test des 11 rôles (2026-12-12) : diagnostic et plan

Test manuel de la démo (`make demo-up`), 15 comptes, 11 rôles. Le cœur du produit tient (plan de la
semaine, check-in en direct, preuve avant/après, arabe RTL). Le problème principal : **les chiffres ne
concordent pas d'un écran à l'autre**, et des textes promettent ce que l'interface ne fait pas.

Chaque retour reçoit un identifiant (`H…`), un lot et une priorité. P0 = faux ou bloquant, P1 = confus,
P2 = fonction absente. Les décisions produit sont marquées `[À CLARIFIER]` et listées en fin de fichier.

## Diagnostic des chiffres (vérifié dans le code)

| Constat | Cause |
| --- | --- |
| Carte de 4B « 0 maîtrisé » ; fiche de Mariam 20 ; parent 31 ; direction 60 % | Trois règles « maîtrisé » différentes. Carte (`class_matrix`) : mesuré **et** confiance ≥ 0,5 **et** au-dessus du seuil. Fiche (`_is_mastered`) : mesuré et au-dessus du seuil, **sans** condition de confiance. Direction (`school_overview`) : taux par compétence sur les élèves mesurés. Parent : compte aussi l'estimé. |
| Priorités 8 / 7, carte 10 / 11, plan 3 au lieu de 5 | Trois comptages différents. Priorités (`class_gaps`) : élèves dont la **cause racine** est la compétence. Carte : élèves **en cours** sur la compétence elle-même. Plan (`plan_service`) : groupes construits avec ses propres règles (nombre de groupes, taille minimale, élèves déjà pris par un autre groupe). |
| Compétence à 5 élèves exclue du plan sans explication | Le plan garde au plus 4 groupes ; le départage n'est pas affiché. |
| « 47 of 80 seats used » pour une école de 39 élèves | Places de l'**organisation** (groupe de deux écoles) affichées sur la page d'une école. |
| Rapport de direction : cause commune de novembre | Fenêtre du rapport fixe, pas le mois en cours. |
| Check-in « 10 minutes » qui ne finit pas | Arrêt du moteur à 25 questions ou 20 minutes (`StopConfig`) ; l'interface annonce 10 minutes et n'affiche aucun maximum. |

## Lot A — Chiffres cohérents (P0)

- **H1** Une seule règle « maîtrisé », dans un module partagé, utilisée par la carte, la fiche élève, l'espace parent, la direction et le groupe. L'estimé reste compté à part, hachuré (invariant 3). Règle à trancher `[À CLARIFIER]` (D1).
- **H2** Une seule source pour la taille des groupes : la cause racine par élève. Le plan, les priorités et la carte affichent le même nombre ; la carte distingue « en cours sur cette compétence » et « bloqué par une étape manquante ».
- **H3** Le plan dit pourquoi une priorité n'y est pas (au plus 4 groupes, déjà enseignée, groupe trop petit) et propose « Add to this week ».
- **H4** Places de licence : la page d'une école montre ses élèves sur les places du contrat, en précisant si le contrat couvre le groupe.
- **H5** Rapport de direction : mois en cours par défaut, période affichée, cause commune recalculée sur cette période.
- **H6** Titres qui affirment trop : « Most students are blocked by one missing step » (8 sur 39) ; « weakest Grade 4 skill » au-dessus d'une liste qui mélange les niveaux (filtrer la liste au même niveau).
- **H7** Après « Mark as taught », « My class » suit le plan (prochaine action), comme « This week ».
- **H8** Fiche élève : l'onglet Famille et « Why this exercise? » reprennent le diagnostic (même étape manquante, même chaîne de compétences).
- **H9** Check-in : arrêt aligné sur ce qui est annoncé, maximum affiché à l'élève (« Question 6 of 15 at most »), bouton « Pause ». Règle à trancher `[À CLARIFIER]` (D2).
- **H10** Devoir : la question de sortie de l'école n'est plus comptée dans les points du devoir (5 questions = 5 points) ; fin de devoir au nombre demandé, avec « Back to home ».

## Lot B — Bugs d'interaction (P0)

- **H11** Menus (compte, « … ») : fermeture par Échap et clic à côté ; le menu compte ne recouvre plus le bouton principal.
- **H12** Ouvrir un menu ou « Edit group » ne fait plus remonter la page.
- **H13** « Project lesson » : vraie projection plein écran de la leçon.
- **H14** « Mark as taught » : confirmation, annulation possible pendant quelques secondes, lien retour depuis le re-check.
- **H15** Code élève : chiffres visibles dans les 4 cases.
- **H16** Points de progression : sens de lecture en arabe.
- **H17** Fenêtre « Targeted practice » : réponses de l'aperçu non cliquables (aperçu), « Close » fiable.
- **H18** Formulaire d'exercice : options sous le sélecteur de format, raison affichée quand « Save » est grisé, confirmation avant d'abandonner un brouillon.
- **H19** IT : état de synchronisation cohérent (échec = avertissement visible, historique rempli) ; sources d'annuaire cliquables ou marquées « bientôt ».
- **H20** IT : interrupteurs et listes enregistrés de la même façon ; « Delete » d'un élève en style d'action destructive, séparé d'« Export ».
- **H21** Clé IA : « Not checked » et « Checked 12 December » ne s'affichent plus ensemble ; une erreur s'affiche comme une erreur.
- **H22** Un exercice d'école « Only me » n'entre pas dans la file de relecture Atlas ni chez la linguiste.
- **H23** File de relecture : un exercice d'école partagé peut être accepté dans la banque (ce que promet l'interface prof) ; le compteur « Arabic to validate » est le même que chez la linguiste.
- **H24** Linguiste : un vrai formulaire de traduction (énoncé, options, réponse) à la place du JSON brut ; texte « The machine translates » retiré tant qu'aucune proposition n'est faite.
- **H25** Accessibilité : nom accessible pour les cartes d'école (super admin) et les éléments de la file de relecture.
- **H26** Super admin : « Schools and pilots » ne passe plus sous la zone compte de la barre latérale ; « Choose a class » cliquable sur la page Questions.

## Lot C — Textes, vocabulaire, données de démo (P1)

- **H27** Glossaire unique dans `i18n.ts` : « missing step » partout (plus « root cause », « to reteach », « need to practise » pour la même idée) ; « Waiting » / « Absent » ; « Targeted practice » partout ; titre de la page « AI settings ».
- **H28** Promesses contredites : « never by class teacher » (la direction ouvre les plans de classe, décision Q19 : reformuler) ; « Off by default » au-dessus d'interrupteurs sur « On » ; « Teachers can sign in once step 2… » ; « no student data » sous « Why Mariam is blocked » ; note interne côté parent (« a deliberate choice… »).
- **H29** « Pilot · Pilot », « Type not set » contre « Pilot », « IT warnings open: 0 » malgré l'échec, « 1 of 1 items wrong », « 18 of 30 answers » (expliquer le seuil de 30), « MAU · QAU » expliqués.
- **H30** Démo : leçons sans « [DEMO] » et avec un vrai contenu, exercice « TEST Nassim? » retiré, réponses pour Ali et Noor, leçons publiées (pas « Draft » si servies).
- **H31** Banque : questions de modèles visuels (« A bar is divided… shaded ») sans image retirées de la mesure (quarantaine du gabarit) ; distracteur « 8/10 » dans « 3/4 or 5/6 » corrigé au gabarit.
- **H32** Exercice à la maison côté parent : la réponse est donnée.

## Lot D — Navigation homogène (P1)

- **H33** En-tête commun : élève et parent ont le menu compte (nom, langue, déconnexion), comme l'enseignant ; « Sign out » en pleine session demande confirmation.
- **H34** Fils d'Ariane : rapport d'une école dans la vue groupe (nom, retour, menu surligné), Notifications (IT), classe ouverte depuis le département.
- **H35** Retours : écran de check-in, « Join a class check-in », page d'accès parent par lien.
- **H36** Devoirs atteignables depuis la navigation enseignant ; « New exercise » au même endroit pour le coordinateur et le prof.
- **H37** Coordinateur : décision d'un mois passé en lecture seule ; « Linked missing step » vide par défaut ; texte « then mark it as taught » masqué sans bouton.

## Lot E — Fonctions absentes (P2, à prioriser)

- **H38** Demander ou écrire une leçon quand « No lesson yet ».
- **H39** Exercice : modifier, dupliquer, assigner, prévisualiser ; auteur visible pour les exercices du département.
- **H40** Devoir : modifier, prolonger, relancer les élèves ; « Cancel this homework » en bouton avec confirmation.
- **H41** Enseignant : signaler une question (alimente « Teacher flags »).
- **H42** Lignes de priorités et de la carte cliquables (vers le groupe ou la compétence).
- **H43** Direction : ajouter une classe, gérer la licence, contacter Atlas.
- **H44** IT : liste des élèves et enseignants ; documents de conformité (aujourd'hui « Coming soon »).
- **H45** Enseignant : voir si le message mensuel aux familles est activé.

## Lot F — Confidentialité (décisions)

- **H46** Vue groupe : une école avec un seul enseignant expose ses résultats. Seuil minimal à fixer `[À CLARIFIER]` (D3).
- **H47** Revue de département : une colonne par classe = une colonne par enseignant. À trancher avec D3.

## Décisions (tranchées le 2026-12-13)

- **D1** « Maîtrisé » = mesuré (réponses directes ET confiance ≥ 0,5) ET au-dessus du seuil, partout. Le reste au-dessus du seuil est « probablement maîtrisé », hachuré et compté à part. Module unique : `src/restitution/mastery.py`.
- **D2** Check-in : arrêt dès que le moteur est assez sûr, au plus tard à 15 questions ou 12 minutes ; l'élève voit « Question k sur 15 au plus » et peut faire pause.
- **D3** Pas de seuil d'anonymat : on garde l'affichage, on corrige les textes qui promettent le contraire (H28).
- **D4** Ordre : lots A et B, puis C et D, E en dernier.

## Avancement

- **Lot A — fait (2026-12-13)** : H1 (règle unique, `mastery.py`, carte / fiche / parent / direction / cohorte / preuves) ; H2 (priorités calculées avec la règle du plan, `plan_service.live_groups`) ; H3 (raison de l'absence du plan, « Add to this week », `POST /classrooms/{id}/plan/actions`) ; H4 (places : contrat de l'organisation, nombre d'écoles, élèves de l'école) ; H5 (cause commune sur les 30 derniers jours, période affichée) ; H6 (titre du département factuel, liste de la direction limitée aux niveaux enseignés) ; H7 (« My class » suit le plan) ; H8 (une seule étape manquante principale : fiche, Famille, parents) ; H9 (check-in 15 questions / 12 minutes, position et maximum affichés, « Pause ») ; H10 (devoir sans question de sortie, points = nombre de questions, « Back to home ») ; H16 traité au passage (points dans le sens de lecture). Tests : `tests/test_feedback_lot_a.py`.
- **Lot B — fait (2026-12-13)** : H11 (menus fermés par Échap ou clic à côté, `useDismiss`) ; H12 (vérifié en navigateur : la page ne remonte plus) ; H13 (vraie projection plein écran de la leçon, étape par étape, Échap pour sortir) ; H14 (confirmation avant « Mark as taught », « Undo » tant que le re-check n'a pas commencé, `POST /plan-actions/{id}/undo-done`, lien retour au groupe) ; H15 (chiffres du code visibles) ; H16 (points dans le sens de lecture) ; H17 (« Assign to student » crée un vrai devoir de 5 questions — avant, rien n'était envoyé —, aperçu non cliquable, Échap) ; H18 (options sous le format, raison quand « Save » est grisé, confirmation avant d'abandonner) ; H19 (source d'annuaire affichée, pas de « Sync now » sans source, échec visible) ; H20 (réglages IT enregistrés aussitôt partout, « Delete » distinct d'« Export ») ; H21 (statut de la clé IA cohérent, erreur visible) ; H22 (« Only me » jamais dans les files Atlas) ; H23 (exercice d'école prêt : « Bring into measurement » en action principale ; une seule définition de l'arabe à valider) ; H24 (formulaire de traduction pour la linguiste) ; H25 (noms accessibles) ; H26 (barre latérale qui défile, liens depuis « Questions »). Tests : `tests/test_feedback_lot_b.py` ; passe navigateur : étape « H » de `e2e/beta_pass.js` (579 contrôles, 0 échec).
- **Lot C — fait (2026-12-13)** : H27 (glossaire « missing step » / « الخطوة الناقصة » partout ; « Not started » au lieu de « Waiting » / « Absent ») ; H28 (promesses réécrites : direction, réglage IA « pour plus tard, sans effet aujourd'hui », étape 2 IT, gouvernance du tuteur, note parent ; phrases du tuteur à la voix de l'enseignant) ; H29 (« Pilot · Pilot » dédoublonné, type d'organisation repris de l'étape du pilote, échec de synchro compté dans les alertes IT, erreur observée « réponse choisie · erreurs/questions », seuil de 30 réponses expliqué, sigles MAU/QAU remplacés par « ce mois / ce trimestre ») ; H30 (leçons de démo sans « [DEMO] », étapes propres à la compétence, « Not reviewed yet » au lieu de « Draft », message explicite quand un élève n'a pas d'erreur observée — cas d'Ali et Noor). L'exercice « TEST Nassim? » est une donnée saisie localement par le testeur : il n'existe pas dans une démo neuve. H31 : l'énoncé visuel décrit maintenant le modèle en mots (« A bar is split into 4 equal parts and 3 of them are shaded… »), gabarit arabe correspondant ; les comparaisons n'offrent plus que les deux fractions et « They are equal ». **En production, lancer `scripts/regenerate_template.py` pour les clés EQUIVALENCE_VISUAL et COMPARE_*** (nouvelles versions des items, les anciennes sortent de la banque par la machine à états). H32 : la réponse n'est volontairement **pas** donnée au parent (l'item peut revenir en classe et fausser la mesure) ; une note l'explique. [À CLARIFIER] proposer à la place un exercice parallèle, hors mesure, avec sa réponse.
- **Lot D — fait (2026-12-13)** : H33 (menu compte avec prénom pour l'élève et le parent, confirmation avant « Sign out » en session) ; H34 (rapport d'école dans la vue groupe : nom, retour, menu surligné ; fil d'Ariane des Notifications IT ; retour à la revue de département depuis une classe) ; H35 (retour vers la connexion sur la page d'accès parent ; check-in et « Join » faits au lot B) ; H36 (« Homework » dans la navigation enseignant ; bouton d'action des en-têtes toujours à droite) ; H37 (mois passé avec décision en lecture seule, « Linked missing step » vide par défaut, « then mark it as taught » masqué sans bouton, colonnes élargies). `/me` renvoie le prénom. Tests : `tests/test_feedback_lot_cd.py` ; passe navigateur : étape « H-CD » de `e2e/beta_pass.js` (606 contrôles, 0 échec).
- **Lot E — fait (2026-12-13)** : H38 (« Ask Atlas for a lesson » sur un groupe sans mini-leçon, `lesson_request`, `POST /classrooms/{id}/lesson-requests` ; l'équipe Atlas voit les demandes par compétence sur `/ops/lessons`, y compris les étapes qui n'ont encore aucune leçon ; lien « Write one » vers le formulaire d'exercice) ; H39 (menu d'un exercice : aperçu élève, modifier tant qu'aucun élève n'a répondu, dupliquer — « dupliquer pour modifier » sinon —, donner en devoir, retirer avec confirmation ; auteur visible des collègues ; `POST /school-items/{id}/duplicate`) ; H40 (devoir : modifier l'échéance et la consigne, « Extend by one week », relance des élèves pas finis — tag « Reminder from your teacher » sur leur accueil —, annulation en bouton avec confirmation ; `PATCH /homework/{id}`, `POST /homework/{id}/remind`, `homework.reminded_at`) ; H41 (« Report a problem with this question » dans l'aperçu de la pratique ciblée, alimente « Teacher flags ») ; H42 (ligne de priorité → groupe de la semaine ; une compétence de la carte s'ouvre sur les prénoms concernés) ; H43 (direction : « Add a class », « Manage licence », « Contact Atlas » → `support_request`, suivi sur la page ; le super admin les traite dans la console, accueil et fiche organisation) ; H44 (IT : page « Students and teachers », `GET /it/schools/{id}/people` ; documents de conformité : « Request from Atlas » au lieu de « Coming soon ») ; H45 (statut du message mensuel aux familles en bas de « This week », `GET /classrooms/{id}/family-status`). Corrigé au passage : « Pilot · Pilot · … » quand l'offre commence par le nom de l'étape (classes et licences, console). Migration `0046_lot_e_requests`. Tests : `tests/test_feedback_lot_e.py` (accès croisé entre écoles pour chaque nouvel endpoint) ; passe navigateur : étape « H-E » de `e2e/beta_pass.js` (652 contrôles, 0 échec).
  - « Add a class » passe par une demande à Atlas plutôt que par une création directe : les classes viennent de l'annuaire de l'école (roster). [À CLARIFIER] création directe par l'admin IT quand l'école est en roster manuel.
  - Les documents de conformité (DPA, etc.) restent à rédiger par le juridique : l'écran permet seulement de les demander.
  - Relance d'un devoir : visible dans l'application, sans e-mail ni notification (les élèves n'ont pas forcément d'adresse). [À CLARIFIER] notification push ou e-mail aux parents.
- **Reste** : rien sur les retours du test des 11 rôles ; nouvelle passe de test humaine à prévoir (voir « Ce que le testeur n'a pas fait »).

## Ce que le testeur n'a pas fait (à couvrir)

Fermer un check-in, télécharger l'« evidence pack » et le rapport de groupe, imprimer, supprimer un élève,
enregistrer une décision de département, sauvegarder un exercice, accepter un signalement, supprimer la
clé IA, créer une organisation. À reprendre au prochain passage, sur une démo neuve (`make demo-up`).
