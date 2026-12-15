# Scénarios de test UI/UX, de fond en comble (v3, 2026-12-14 — test 4)

Objectif : passer **tout** Atlas au peigne fin, persona par persona, écran par écran. Pour chaque écran : ce qu'on voit, ce qu'on peut faire, ce qui est actif ou grisé et pourquoi, ce qu'on ne doit **pas** pouvoir faire, et le comportement quand c'est vide, long, faux ou refusé. Coche au fil de l'eau ; chaque écart va dans `07-tests-beta.md`.

Version 3 : refonte visuelle v3 (design system, maquettes `docs/refonte/maquettes/v3/`, univers élève par âge, son, Dalil) et corrections du test 3 (`15-retours-test-3.md`). Le parcours navigateur automatique (`e2e/beta_pass.js`) passe déjà 961 contrôles : ce test-ci cherche ce qu'un script ne voit pas — compréhension, hiérarchie, confort, ton, cohérence d'un écran à l'autre.

---

## 0. Préparer la séance

```bash
cd ~/atlas-learning && git pull && cd 04_code && make demo-up
```

- [ ] Le terminal affiche « Démo prête » ; http://localhost:3000/login montre la carte de connexion et le choix d'un persona (« Show all N students » pour la liste complète des élèves).
- Chaque `make demo-up` repart d'une démo neuve : on peut tout casser, tout supprimer.
- **Deux onglets = deux comptes** (chaque onglet garde son compte). Onglet A enseignant, onglet B élève.
- **IA** : sans clé, l'import de photo / PDF / Word, l'assistant, la relecture IA des banques et « Propose with AI » sont absents ou disent pourquoi. Pour les tester : `ops@atlas.io` → `/super/ai` (clé), puis `it@demo.atlas` → `/it/data` (activer l'IA de l'école).
- **E-mails** : écrits dans `04_code/.demo-outbox`, jamais envoyés.
- **Tailles** : mode appareil du navigateur (iPhone 14, iPad, 1280 px, 1920 px) ; zoom 200 %.
- **Son** : côté élève, activé avec un bouton muet visible ; côté adulte et en projection, coupé par défaut.
- **Âges élève** : `?age=young` ou `?age=senior` dans l'adresse force une variante pour la relire.

### Comptes

| Persona | Compte | Contenu de la démo |
|---|---|---|
| Super admin | `ops@atlas.io` | tout ; console des comptes ; banques ; clé IA |
| Admin pédagogique Atlas | `relecteur@atlas.io` | file de revue, banques, questions, leçons |
| Admin linguistique | `linguiste@atlas.io` | arabe à valider, glossaire |
| Admin école (direction) | `admin@demo.atlas` | Al Noor |
| Admin IT | `it@demo.atlas` | organisation Al Noor Education (Al Noor + Riverside) |
| Admin pédagogique école | `coord@demo.atlas` | revue de département, 4e et 10e |
| Groupe scolaire | `group@demo.atlas` | Al Noor + Riverside |
| Enseignant maths | `prof@demo.atlas` | 4B maths (6 semaines) + 4B Science |
| Autres enseignants | `prof2@` (Riverside 4A), `prof3@` (4C), `prof10@` (10A, lycée) | |
| Enseignant toutes matières | `matieres@demo.atlas` | 12 classes, une par matière, KG à 12e |
| Élèves | `eleve01…26` (4B, G3–G8), `lycee01…18` (10A, lycée), `art01…` (KG2, jeunes), `eng01…` (2A, jeunes), `isl01…`, `pe01…`, `ara01…`, `soc01…`, `ict01…`, `bio01…`, `bus01…`, `che01…`, `phy01…`, `hsc01…` | |
| Parent | `parent1@demo.atlas` | Adam (4B), maths et sciences |

Classes de `matieres@` (l'éducation islamique est masquée aux écoles depuis le 2026-12-15 : plus de classe 4B Islamic Education) : KG2 Arts · 2A English · 5A Physical Education · 6A Arabic · 7A Social Studies · 8A Computing and AI · 9A Biology · 9B Business · 10B Chemistry · 11A Physics · 12A Health Sciences.

---

## 1. Grille commune — à appliquer sur CHAQUE écran

**Design system (refonte v3)**
- [ ] Titres en Rubik gras, texte en IBM Plex ; cartes blanches à coins arrondis ; boutons « à tranche » qui s'enfoncent à l'appui.
- [ ] Un seul bouton principal (plein) par écran ; les autres sont secondaires (contour) ou des liens.
- [ ] Dalil (le guide) : une fois par écran adulte, à côté du titre ; aucun personnage au lycée pendant une séance.
- [ ] La couleur d'une matière vit dans sa pastille (`SubjectBadge`) et ne dit jamais un état.
- [ ] Illustrations et icônes : bon sens en arabe (pas d'image retournée deux fois), nettes en zoom 200 %.
- [ ] Animations discrètes ; avec « réduire les animations » activé dans le système, plus de mouvement ni de vibration.

**Langue et sens de lecture**
- [ ] Bascule « العربية / English » : tout l'écran change, sans perdre la saisie ni la réponse choisie.
- [ ] En arabe, tout est de droite à gauche : menus, chevrons, onglets, tableaux, barres de progression (remplissage depuis la droite), pastilles, champs.
- [ ] Aucun texte anglais oublié dans la page arabe (hors contenu écrit par une personne), aucune clé brute (`xxx.yyy`), aucun « {n} ».
- [ ] Chiffres 0-9 ; formules de gauche à droite dans un énoncé arabe (« 598 ÷ 23 », « g = 9.8 », « -8 », « H₂O → … ») ; prénom latin bien placé dans une phrase arabe.
- [ ] Ponctuation arabe (، ؟) ; pas de « ? » latin en début de ligne.
- [ ] Pluriels : anglais (« 1 student », « 2 students ») et **arabe** (« طالب واحد », « طالبان », « 5 طلاب », « 26 طالبًا », « 16 مهارة »).
- [ ] Un nombre et son unité ne se séparent pas en fin de ligne (« 0.2 s ») ; « 272° » collé.

**Hiérarchie et texte**
- [ ] Le titre dit l'essentiel en une phrase ; rien de répété.
- [ ] Aucune phrase contredite par l'écran ; mêmes chiffres d'une zone à l'autre et d'un écran à l'autre.
- [ ] Aucune promesse de gain chiffré, aucune note, aucun classement d'élève ou d'enseignant.
- [ ] Vocabulaire constant : « missing step », « check-in », « re-check », « estimated / measured », « To teach / Taught ».

**Couleurs et mesure**
- [ ] Teal = maîtrisé, ambre = prochaine étape, sable = non mesuré, hachure = estimé. **Jamais de rouge pour une lacune.**
- [ ] **Rouge seulement pour une erreur du système** (message d'erreur, clé IA invalide). **Une suppression est en gris foncé** (« Remove », « Cancel this homework », « Discard this import », « Delete the assessment », effacer un élève) — décision du 2026-12-14.
- [ ] Partout où une maîtrise s'affiche, on sait si elle est mesurée ou estimée.

**États** (modèles de `maquettes/v3/etats.md`)
- [ ] Chargement : la forme de la page en gris, dans la langue choisie ; pas de « No lesson yet » ou autre état vide qui clignote avant le contenu.
- [ ] Vide : illustration, titre, une phrase, une action au plus.
- [ ] Erreur et refus : phrase claire dans la langue de l'utilisateur, retour à l'accueil, jamais de message technique.
- [ ] Listes longues : coupées (« Show all », « Show 30 more ») avec le vrai total.

**Interaction**
- [ ] Action destructive ou engageante : confirmation **dans la page** (titre, annuler, action), fermée par Échap et par un clic à côté ; quand l'action est risquée, l'option sans risque est le bouton principal (« Keep it open »).
- [ ] Après une action : retour visible (bandeau « Homework set… », « Saved », « Link copied », message de la file de revue) puis écran à jour sans recharger.
- [ ] Menus (compte, « … ») : se ferment par Échap et clic à côté, ne cachent pas le bouton principal, la page ne saute pas.
- [ ] Double clic : une seule action. Bouton grisé : on comprend pourquoi.

**Navigation**
- [ ] Lien retour ou fil d'Ariane sur chaque écran de détail ; menu surligné.
- [ ] Précédent du navigateur, F5 : même écran, même état (onglet de « My class » compris : `?tab=`).
- [ ] URL d'un autre rôle ou d'une autre école : refus propre (§2).

**Accessibilité et formats**
- [ ] Tab atteint tout dans l'ordre visuel (droite → gauche en arabe), focus visible ; Entrée et Espace activent.
- [ ] Chaque bouton, case et sélecteur a un nom lisible (pas de case « on », pas de sélecteur sans libellé).
- [ ] Zoom 200 % : rien ne se chevauche. Téléphone (élève, parent) : aucun défilement horizontal, cibles de 44 px. Tablette 730 px (enseignant) : en-tête et menus tiennent.

---

## 2. Carte des écrans et des accès

| Écran | URL | Doit y accéder | Doit être refusé ou redirigé |
|---|---|---|---|
| Connexion | `/login` | tous | — |
| Accueil | `/` | tous (redirige selon le rôle) | — |
| Cette semaine | `/teacher/<classe>/week` | enseignant de la classe, super admin ; coordinateur et direction en lecture seule | autre enseignant, élève, parent, IT |
| Ma classe | `/teacher/<classe>` | enseignant ; coordinateur et direction en lecture seule ; super admin | autre école, élève, parent |
| Groupe et leçon | `/teacher/<classe>/actions/<action>` | enseignant, super admin | autres |
| Carte de preuve | `…/actions/<action>/proof` | enseignant, coordinateur, direction | autre école |
| Check-in projeté | `/teacher/<classe>/checkin/<id>` | enseignant, super admin | élève, autre enseignant |
| Fiche élève | `/teacher/<classe>/s/<élève>` | enseignant, coordinateur, direction, super admin | autre école, parent, élève |
| Devoirs | `/teacher/<classe>/homework…` | enseignant, super admin | autres |
| Évaluations | `/teacher/<classe>/assessments…` | enseignant | autres |
| Exercices, écrire | `/teacher/lessons`, `/teacher/lessons/new` | enseignant, coordinateur | élève, parent, IT |
| Import, assistant | `/teacher/imports…`, `/teacher/assistant` | enseignant (assistant si l'IA est utilisable) | autres |
| Élève | `/student`, `/student/join`, `/student/assessment/<id>` | élève | enseignant, parent |
| Parent | `/parent/<élève>` | parent de cet élève | autre parent, enseignant |
| Département | `/department/<école>` | coordinateur de cette école | enseignant, `prof2@` sur Al Noor |
| Direction | `/admin/<école>`, `…/classes`, `…/report`, `…/arabic` | direction | enseignant, autre école |
| Groupe | `/group/<organisation>` | groupe | direction d'une école |
| IT | `/it`, `/it/sign-in`, `/it/rosters`, `/it/people`, `/it/notifications`, `/it/data` | IT | enseignant, direction |
| Linguiste | `/linguist` | linguiste, super admin | autres |
| Contenu Atlas | `/ops/review`, `/ops/banks`, `/ops/questions`, `/ops/lessons` | relecteur, super admin | clients |
| Super admin seul | `/super`, `/super/ai`, `/super/imports…`, `/console…`, `/ops/curricula…`, `/ops/tenants` | super admin | relecteur, clients |
| Adresses incomplètes | `/admin`, `/teacher`, `/department`, `/group` | — | accueil du compte |
| Adresse inconnue | `/nimporte-quoi`, `/parent/<id inconnu>` | — | page « introuvable » Atlas, EN/AR avec bascule de langue, retour à l'accueil (jamais « [object Object] ») |

---

## 3. Enseignant — `prof@`, puis `prof3@`, `prof10@`, `matieres@`

**Ce qu'il vient faire** : savoir quoi enseigner cette semaine et à qui ; mesurer sa classe en 10 minutes ; prouver qu'une leçon a marché ; suivre un élève ; donner du travail à la maison ; évaluer à sa façon ; créer des exercices vite.

### 3.1 En-tête
- [ ] Logo, sélecteur de classe (libellé, classes triées par niveau : KG, 2A… 10B), « This week », « My class », « Homework », « My exercises », langue, menu du compte (« Switch persona », « Sign out »).
- [ ] À 730 px : rien ne sort de l'écran (navigation sur une seconde ligne).
- [ ] Changer de classe garde le même écran (semaine → semaine, ma classe → ma classe, fiche élève → ma classe).
- [ ] URL d'une classe qui n'est pas la sienne : refus clair, sélecteur sans classe choisie à tort.

### 3.2 Cette semaine
- [ ] Titre « Start with “<étape>”: N students are blocked on it » ; date de la semaine (« Plan from the week of … » si le plan date d'une semaine passée).
- [ ] Bouton principal « Launch a check-in » + « About 10 minutes · 4-digit code » ; check-in ouvert → « Resume ».
- [ ] Ligne : boucles du trimestre ; dernière preuve seulement si un élève a été re-mesuré ; « Open proof ».
- [ ] Re-check planifié : bandeau « Start the re-check ».
- [ ] 4 actions au plus : rang, « N students are missing “…” », repère « UAE curriculum · Grade · Term » (absent pour PPCM, PGCD, facteurs : normal), leçon ou « No lesson yet », **pastille « To teach » ou « Taught »**, lien vers le groupe.
- [ ] Légende de l'estimé (hachure) quand des groupes sont en partie estimés.
- [ ] Section Homework (3 au plus, « Show all », « Set homework ») ; ligne « Monthly message to families: on · next one on … · N of M families have a parent account to read it ».
- [ ] Après fermeture d'un check-in : bandeau qui dit si le plan est neuf ou inchangé.
- [ ] **Éducation islamique** : masquée aux écoles (décision du 2026-12-15) ; aucune classe de `matieres@` ne la prend ; côté `ops@`, « Subject banks » > Islamic Education affiche « Hidden from schools » et « Show to schools ».

### 3.3 Check-in (onglet A enseignant, onglet B élève)
- [ ] Écran : code en 4 grands chiffres, compteurs (Joined, In progress, Finished, Not started), une tuile anonyme par élève (aucun nom), légende.
- [ ] « Project » : plein écran sur fond sombre ; Échap et « Exit projection » en sortent ; son coupé.
- [ ] Onglet B (`eleve01`) : « Join a class check-in », 4 cases (chiffres visibles, case suivante automatique, retour arrière qui efface) ; mauvais code → message sous les cases sans faire bouger la page ; son « join » à l'entrée.
- [ ] Les tuiles avancent en direct (« Q3 »).
- [ ] Fermer avec peu d'élèves : « Few students have answered… », **« Keep it open » en bouton principal**, « Close anyway » ; ensuite le plan est inchangé et la semaine le dit.
- [ ] Fermer avec assez d'élèves (3 au moins et 40 % de la classe, 3 questions chacun) : plan refait, bandeau.
- [ ] Check-in fermé : « This check-in is closed: the code no longer works » ; l'élève encore en séance est prévenu.

### 3.4 Groupe et leçon
- [ ] Prénoms, ce qui bloque chacun ; légende claire entre erreur observée et élève placé par estimation.
- [ ] « Edit group » : ajouter, retirer, **« Cancel » rétablit le groupe d'avant**, « Done ».
- [ ] Leçon : étapes et minutes ; « Project lesson » (plein écran, étape par étape, Échap) ; leçon « Generic demo lesson · Not reviewed yet » signalée.
- [ ] « No lesson yet » → « Ask Atlas for a lesson » → « Lesson requested on … » (double clic : une seule demande).
- [ ] Exercices de l'école (repliés, chevron qui tourne, aussi en arabe) ; pratique ciblée ; « Report a problem with this question ».
- [ ] « Set as homework » : compétence et élèves déjà cochés.
- [ ] « Mark as taught » : confirmation, re-check programmé ; « Undo » tant que le re-check n'a pas commencé, puis bandeau « Undone… ».

### 3.5 Re-check et preuve
- [ ] Re-check ciblé : seuls les élèves du groupe sont attendus.
- [ ] Avant le re-check : « Waiting for the re-check », sans conseil prématuré.
- [ ] Après : une ligne avant / après par élève, résultat, légende du point et de la bande ; « Copy link for the coordinator » → « Link copied » (enseignant seulement).
- [ ] Ouverte par `coord@` : même preuve, sans bouton de partage, retour vers la classe.

### 3.6 Ma classe
- [ ] Titre = prochaine action ; onglets Priorities / Skills map / Students / Assessments, **gardés à l'actualisation**.
- [ ] Priorities : tailles identiques à la semaine, « In this week's plan » ou raison, « Add to this week » ; pluriels justes (« 1 student »).
- [ ] Skills map : domaines de la matière nommés (jamais « Other skills » seul), filtre, barres dans le sens de lecture, hachure, prénoms au clic ; KG écrit « Kindergarten ».
- [ ] Students, Assessments (« New assessment »).

### 3.7 Fiche élève
- [ ] Prénom, classe ; **pastilles vers les autres classes de l'élève** (4B ↔ 4B Science) ; « skills in this subject at this level ».
- [ ] Diagnosis, Skills (mesuré / estimé, « Show all »), Teacher assessments (hors mesure Atlas), Family (cohérent avec le parent).

### 3.8 Devoirs
- [ ] « Set homework » : compétences par domaine **du niveau de la classe seulement**, 5/8/10/15 questions, échéance (passé refusé, un an accepté), destinataires (cases nommées), consigne ; bandeau « Homework set… » après création.
- [ ] Détail : « done / in progress / not started », bonnes réponses ; prolonger, relancer ; **« Cancel this homework » en gris foncé**, confirmation, bandeau « Homework cancelled ».
- [ ] Onglet B (`eleve05`) : commencer, interrompre, reprendre à la même question, finir au nombre exact.

### 3.9 Évaluations de l'enseignant
- [ ] Composer : exercices de l'école et « From the Atlas bank », ordre, titre obligatoire (« Assign » grisé dit pourquoi).
- [ ] Onglet B : « From your teacher », passée dans l'ordre, **sans score**.
- [ ] Résultats élève × question ; « Close » ; **« Delete the assessment » en gris foncé** avec confirmation ; signalement d'une question de banque.
- [ ] La maîtrise Atlas de l'élève n'a pas bougé.

### 3.10 Mes exercices, écrire, importer, assistant, variantes
- [ ] Liste : auteur, partage, « N of M answers needed » puis « N answers: enough for Atlas to review it » ; **« Preview » sur la ligne** ; menu « … » : Edit, Make 5 variants (maths), Duplicate, Set as homework, Remove.
- [ ] Exercice suspect (hexagone, réponse 8) : bandeau ambre, « Fix in a copy », « The exercise is correct ».
- [ ] **Écrire** : QCM / nombre / réponse courte ; aperçu élève en direct (un mot très long passe à la ligne) ; contrôles en direct (« Write the question » ou « To save: write the correct answer », réponse recalculée, 1/2 et 2/4 refusées) ; menu « Skill » trié par niveau puis nom ; image + textes alternatifs ; formule `$\frac{3}{4}$` ; partage (moi, département, groupe scolaire) ; matière par défaut = celle de la dernière classe ouverte.
- [ ] Quitter avec un brouillon (« Cancel », lien retour) : confirmation.
- [ ] **Import sans IA** (CSV, JSON) : relecture ; contrôles visibles en échec ou en ouvrant l'exercice (« Edit ») ; publier (barre collante) ; **« Discard this import » en gris foncé** avec confirmation.
- [ ] **Avec IA** (clé + IT) : « Import from a document » (photo, PDF avec recadrage et pages, Word) ; « Ask the assistant » (écrit, dicté, manuscrit).
- [ ] **Sans IA** : pas de lien vers l'assistant ; `/teacher/assistant` tapé à la main explique que l'IA est désactivée, **sans zone de saisie**.
- [ ] **Variantes** : relecture, partage de l'original, note si moins de 5 (« Atlas made N of the 5… ») ; arabe seulement si l'original en a.

### 3.11 Toutes les matières (`matieres@`), EN puis AR
Pour chacune des 12 classes :
- [ ] Plan de la matière et du niveau (rien au-dessus du niveau, rien de maternelle en 11e).
- [ ] Carte : domaines de la matière dans les deux langues.
- [ ] Check-in avec `<code>01` : questions de la matière et du niveau ; chimie (H₂O, →), √, π lisibles et dans l'ordre en arabe ; questions longues lisibles sur tablette.
- [ ] Grandes banques (physique, chimie, anglais) surtout estimées (hachure, mot « estimated ») : normal après 4 semaines.

### 3.12 Ce que l'enseignant ne doit PAS pouvoir faire
- [ ] Voir la classe ou l'élève d'un autre enseignant ; ouvrir `/ops`, `/it`, `/admin`, `/console`, `/super`, `/linguist`.
- [ ] Modifier un exercice déjà répondu (passer par « Fix in a copy »).
- [ ] Lancer un check-in ou donner un devoir dans une matière sans question en mesure.

---

## 4. Élève — trois âges : `art01` ou `eng01` (jeunes), `eleve01` (G3–G8), `lycee01` (lycée) ; puis `ara01`, `phy01`, `isl01`

**Ce qu'il vient faire** : rejoindre l'activité de la classe sans friction, faire ses devoirs, voir sa progression, sans stress.

**Accueil**
- [ ] « Hello <prénom> » ; reprise si une séance est en pause (« Continue where I stopped », seul bouton principal alors) ; « From your teacher » ; devoirs (« Homework · Due … · N questions · k of N answered », « Start » / « Continue ») ; « Join a class check-in » ; « Free practice ».
- [ ] **Carte en tuiles** « Your <matière> map » : « Unlocked », « Next », « In the mist (estimated) » ; animation et son à l'ouverture ; compteur de tuiles ; carte vide expliquée avant le premier check-in.
- [ ] Rien à faire : état vide bienveillant (« All your homework is done »).

**Séance**
- [ ] Barre du haut : fermer (pause), barre de progression, « 1 of 15 at most » (check-in) ou « 1 of 5 » (devoir), son (muet possible), compte.
- [ ] Question : énoncé en grand, figure avec texte alternatif, réponses en grosses cartes (taille selon la longueur), choix visible, son « select » ; « Submit » grisé tant que rien n'est choisi ; « No timer. Questions get easier or harder to fit you. »
- [ ] Après l'envoi : « Answer saved » neutre (jamais juste / faux en mesure), « Next question ».
- [ ] Pause : fenêtre « Take a break? », la séance reste ouverte ; reprise à la même question.
- [ ] « Sign out » en séance : confirmation ; le menu du compte ne reste pas ouvert derrière.
- [ ] Fin : « Session complete », « Mastered today » seulement si c'est vrai, « Next step », retour à l'accueil ; son « done » ; pas de vibration avant un geste de l'élève.
- [ ] Question de sortie de l'école (au plus une), jamais en arabe si l'exercice n'a pas d'arabe.

**Par âge**
- [ ] Jeunes (KG–G2) : Dalil jeune, réponses très grandes, consignes courtes.
- [ ] G3–G8 : Dalil, tuiles, ton encourageant.
- [ ] Lycée (G9–G12) : **aucun personnage** en séance, ton sobre.

**Partout**
- [ ] Arabe : tout de droite à gauche, formules de gauche à droite, « ؟ », barre de progression depuis la droite ; la réponse choisie reste choisie au changement de langue.
- [ ] Téléphone ; tablette partagée (déconnexion, un autre élève se connecte, rien du premier ne reste).
- [ ] `isl01` : pas de séance libre de maths ; message clair.
- [ ] Ne doit PAS pouvoir : voir un autre élève, une page adulte, un score d'évaluation de l'enseignant.

---

## 5. Parent — `parent1@demo.atlas`

- [ ] En-tête : sélecteur d'enfant, langue, compte (déconnexion sans défiler).
- [ ] « <école> · <matière> · <mois> update » ; titre « Next step: Adam » (en arabe « الخطوة التالية: Adam »).
- [ ] Onglets de matière (Maths, Science) : en arabe « العلوم » quand on est en sciences.
- [ ] Débloqué ce mois (seulement si prouvé) ou message rassurant ; ce qu'il travaille ; « travaillé en classe cette semaine » seulement si vrai.
- [ ] Activité de 5 minutes : énoncé **et ses choix** ; réponse non donnée, note qui dit pourquoi.
- [ ] « See more » : acquis mesurés, estimés à part (hachure).
- [ ] Téléphone, EN et AR ; lien d'accès par e-mail (`.demo-outbox`).
- [ ] Ne doit PAS pouvoir : voir un autre enfant, une note, un classement, un écran enseignant.

---

## 6. Admin pédagogique école — `coord@demo.atlas`

- [ ] Revue de département : niveau (4e / 10e), matière, mois.
- [ ] Étapes manquantes communes par classe, sans nom d'enseignant ; noms de compétences lisibles.
- [ ] Décision du mois (étape liée vide par défaut), enregistrée, statut « Recorded on … » ; mois passé en lecture seule.
- [ ] Décision de novembre et son effet (« X → Y students blocked »), cohérent avec les priorités des classes.
- [ ] Ouvrir une classe : **lecture seule** (aucun « Add to this week », titre « … holds back the most students », « See this week's plan »), menu sur « Department review », retour au département.
- [ ] Ne doit PAS pouvoir : agir dans une classe, voir une autre école, un classement d'enseignants.

---

## 7. Admin école (direction) — `admin@demo.atlas`

- [ ] **Vue d'ensemble** : titre = compétence la moins maîtrisée du niveau enseigné ; liste cohérente ; « Skills measured with confidence » ; matière.
- [ ] **Rapport** : onglets de matière (+ liste pour les autres) → « Al Noor Academy · <matière> » ; périodes explicites ; « Skills with answers in the period » ; « Print » ; « Download evidence pack ».
- [ ] « What leadership does not see » vrai sur tout l'écran.
- [ ] **Classes et licences** : statuts (actif, inactif, « No measure yet » pour l'éducation islamique) ; places ; demande à Atlas (« Add a class », « Manage licence », « Contact Atlas ») → statut → réponse d'Atlas affichée.
- [ ] Ne doit PAS pouvoir : voir Riverside, un classement d'enseignants, les réglages IT.

---

## 8. Groupe scolaire — `group@demo.atlas`

- [ ] Tableau des écoles, usage « this month / this quarter », cause commune.
- [ ] Rapport de Riverside : nom de l'école, retour au groupe, menu surligné.
- [ ] Ne doit PAS pouvoir : voir des classes, des élèves, des enseignants nommés.

---

## 9. Admin IT — `it@demo.atlas`

- [ ] Mise en place (4 étapes) ; l'étape « parents » est faite dès qu'un parent est lié.
- [ ] Connexion, annuaire (« managed by hand », pas de « Sync now »), personnes (recherche ; « Export » et **« Delete » en gris foncé**, séparés, confirmation).
- [ ] Notifications : interrupteurs et listes enregistrés aussitôt, « Saved » visible.
- [ ] Données et conformité : hébergement aux Émirats, données collectées, 30 jours, journal en phrases (une ligne par action, vrai total, rôles justes).
- [ ] **IA de l'école** : texte clair de ce qu'elle active ; l'activer → chez `prof@` l'assistant et l'import de document apparaissent ; la désactiver → ils disparaissent.
- [ ] Ne doit PAS pouvoir : voir des résultats d'élèves, des plans, des fiches.

---

## 10. Admin linguistique — `linguiste@atlas.io`

- [ ] « N items to validate » au vrai total ; recherche dans les énoncés ; 30 à la fois, « Show 30 more ».
- [ ] Anglais (gauche à droite) et arabe (droite à gauche) côte à côte, options en arabe ; un seul « Validate » en bouton principal (première question).
- [ ] « Edit Arabic » / « Add a translation » : rien ne déborde ; enregistrer, valider, renvoyer.
- [ ] Contrôles automatiques justes (pas de faux « mots anglais » en anglais, ₂ → √ π acceptés).
- [ ] **Relire l'accord des noms après un nombre** (طالب واحد، طالبان، 5 طلاب، 16 مهارة) sur les écrans enseignant et direction.
- [ ] Aucun exercice « Only me » d'enseignant dans la file.

---

## 11. Admin pédagogique Atlas — `relecteur@atlas.io`

- [ ] File de revue : vrai total, filtres avec compteurs, **liste triée par urgence** (signalements d'abord), libellé de la compétence (pas de code brut) ; sur tablette, le clic descend au détail.
- [ ] Signalements : motif correspondant ; « Accept flag » / « Reject flag » ; **message qui dit ce qui s'est passé et où va la question**.
- [ ] Exercice d'école à 30 réponses (partagé au département ou au groupe) : « Bring into measurement » → « Starting difficulty from N class answers ».
- [ ] Banques : 14 matières ; éducation islamique en relecture qualifiée ; règle des quatre yeux.
- [ ] Questions hors maths, leçons.
- [ ] Ne doit PAS pouvoir : `/super`, `/console`, `/ops/tenants`, `/ops/curricula`.

---

## 12. Super admin — `ops@atlas.io`

- [ ] Barre latérale : toutes les entrées visibles, dont « Arabic review » ; libellé « Super admin » partout.
- [ ] **/super** : matière → école (classes et élèves de cette matière) → classe ou élève ; bandeau ; une ligne de journal par ouverture.
- [ ] **Console** : recherche (O-, S-, U-) ; fiches organisation, école, personne ; **« Remove » en gris foncé** ; demandes d'école : « Mark as done » ouvre un champ de réponse (« Send and mark as done »), réponse visible chez la direction.
- [ ] **Programmes** : « N of M <matière> skills mapped » ; tableau lisible sous 1280 px.
- [ ] **Clé IA** : vraie clé → « Valid » ; fausse → erreur lisible (pastille rouge : seul rouge permis, erreur du système) ; jamais affichée en entier.
- [ ] **Écoles et pilotes** : critères, enregistrement rapide (« Saved. »), indicateurs toutes matières, rapport mis en forme (pas de Markdown brut).

---

## 13. Parcours à plusieurs personas (deux onglets)

- [ ] **Boucle complète** : check-in (11 élèves de 4B, via « Show all 26 students ») → plan → « Mark as taught » → re-check → preuve → `coord@` → `admin@` (rapport).
- [ ] **Check-in presque vide** : 1 élève → « Keep it open » principal → « Close anyway » → plan inchangé partout.
- [ ] **Exercice d'école jusqu'à la mesure** : partagé → 30 réponses → « Bring into measurement » → linguiste → sort dans un check-in.
- [ ] **Signalement** : enseignant → relecteur accepte → question hors mesure.
- [ ] **IA** : clé → IT active → import d'une photo → question de sortie.
- [ ] **Demande d'école** : direction → console (réponse) → direction lit la réponse.
- [ ] **Famille** : IT active le message → `scripts/send_family_update.py --dry-run` → `.demo-outbox` → parent ouvre le lien.
- [ ] **Isolation** : `prof2@` ne voit rien d'Al Noor ; `group@` voit les deux.
- [ ] **Rôles croisés** : chaque persona tape les URL de §2 qui ne sont pas les siennes.

---

## 14. Cas limites

- [ ] Session expirée (supprimer `atlas.token`) : « Your session has ended », retour à la connexion.
- [ ] API arrêtée : message clair, pas d'écran blanc.
- [ ] Deux onglets sur le même check-in : fermer dans l'un met l'autre à jour.
- [ ] Textes très longs (énoncé de 500 caractères, nom de classe, e-mail) ; saisie arabe dans un champ anglais.
- [ ] Échéance aujourd'hui, passée (refusée), dans un an.
- [ ] Élève supprimé par l'IT : disparaît partout ; l'export avant suppression contient tout.
- [ ] Réduire les animations (réglage système) : plus de mouvement ni de vibration.

---

## 15. Pas testable en démo

Vrai SSO, vraie synchronisation d'annuaire, envoi réel des e-mails, IA sans clé, calendrier scolaire réel (« This term » suppose sept.–déc., janv.–mars, avril–juillet), charge réelle.

---

## Noter un écart

Une ligne par écart dans `07-tests-beta.md` : **persona · écran (URL) · langue · taille · ce qui se passe · ce qui était attendu · capture**. Classer : bloquant, incohérent, gênant, cosmétique.
