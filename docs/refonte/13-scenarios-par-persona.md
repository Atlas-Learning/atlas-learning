# Scénarios de test UI/UX, de fond en comble (v2, 2026-12-13)

Objectif : passer **tout** Atlas au peigne fin, persona par persona, écran par écran. Pour chaque écran, on vérifie ce qu'on voit, ce qu'on peut faire, ce qui est actif ou grisé et pourquoi, ce qu'on ne doit **pas** pouvoir faire, et comment l'écran se comporte quand c'est vide, long, faux ou refusé. Coche au fil de l'eau ; chaque écart va dans `07-tests-beta.md` (persona, écran, langue, capture, ce qui était attendu).

Version 2 : intègre les corrections du test 2 (`14-retours-test-2.md`) et la décision Q32 (le seuil de maîtrise suit la difficulté de chaque compétence : les chiffres de maîtrise ont changé par rapport au premier passage, c'est normal).

---

## 0. Préparer la séance

```bash
cd ~/atlas-learning && git pull && cd 04_code && make demo-up
```

- [ ] Le terminal affiche « Démo prête » et l'adresse ; http://localhost:3000/login affiche l'encadré « Demo · sign in as a persona ».
- [ ] Après un `git pull` qui ajoute une bibliothèque, `make demo-up` réinstalle seul les dépendances (pas de « Module not found »).
- Chaque `make demo-up` repart d'une démo neuve : on peut tout casser, tout supprimer.
- **Deux onglets = deux comptes** : chaque onglet garde le compte avec lequel il a été ouvert. Onglet A en enseignant, onglet B en élève.
- **IA** : sans clé, l'import de photos / PDF / Word, l'assistant, la relecture IA des banques et « Propose with AI » sont indisponibles (et doivent le dire, ou ne pas apparaître). Pour les tester : `ops@atlas.io` → `/super/ai` (clé), puis `it@demo.atlas` → `/it/data` (activer l'IA de l'école).
- **E-mails** : écrits dans `04_code/.demo-outbox`, jamais envoyés.
- **Tailles** : outils de développement du navigateur → mode appareil (iPhone 14, iPad, 1280 px, 1920 px). Zoom navigateur à 200 % pour l'accessibilité.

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
| Enseignant maths | `prof@demo.atlas` | 4B maths (6 semaines d'historique) + 4B Science (2 semaines) |
| Autres enseignants | `prof2@` (Riverside 4A), `prof3@` (4C), `prof10@` (10A, lycée) | |
| Enseignant toutes matières | `matieres@demo.atlas` | 12 classes, une par matière, KG à 12e |
| Élèves | `eleve01…26` (4B), `lycee01…18` (10A), `art01…`, `eng01…`, `isl01…`, `pe01…`, `ara01…`, `soc01…`, `ict01…`, `bio01…`, `bus01…`, `che01…`, `phy01…`, `hsc01…` (12 chacun) | |
| Parent | `parent1@demo.atlas` | un enfant de 4B |

Classes de `matieres@` : KG2 Arts · 2A English · 4B Islamic Education (**aucune question en mesure : écran vide attendu**) · 5A Physical Education · 6A Arabic · 7A Social Studies · 8A Computing and AI · 9A Biology · 9B Business · 10B Chemistry · 11A Physics · 12A Health Sciences.

---

## 1. Grille commune — à appliquer sur CHAQUE écran

**Langue et sens de lecture**
- [ ] Bascule « العربية / English » : tout l'écran change, sans recharger ni perdre ce qu'on a saisi.
- [ ] En arabe, la page entière est de droite à gauche : menus, flèches et chevrons (retournés), onglets, tableaux (première colonne à droite), barres de progression (remplissage depuis la droite), pastilles, champs de saisie.
- [ ] Aucun texte anglais oublié dans la page arabe (hors contenu écrit par une personne : titre d'évaluation, consigne de devoir), aucune clé brute (`xxx.yyy`), aucun « {n} » visible.
- [ ] Chiffres occidentaux 0-9 partout ; formules mathématiques de gauche à droite, même dans un énoncé arabe ; un prénom latin dans une phrase arabe reste lisible (pas de lettre arabe collée au mauvais endroit).
- [ ] Ponctuation arabe dans les phrases arabes (، ؟) ; pas de « ? » latin en début de ligne.
- [ ] Pluriels justes en anglais : « 1 student », « 2 students », « 1 class ».

**Hiérarchie et texte**
- [ ] Un seul bouton principal (plein) par écran ; les autres sont secondaires ou des liens.
- [ ] Le titre dit l'essentiel en une phrase ; le sous-titre précise ; rien de répété deux fois.
- [ ] Aucune phrase contredite par ce que montre l'écran (« plan done » avec un plan vide, « this week » sans plan, chiffres différents d'une zone à l'autre).
- [ ] Aucune promesse de gain chiffré, aucune note, aucun classement d'élève ou d'enseignant.
- [ ] Vocabulaire constant : « missing step », « check-in », « re-check », « estimated / measured ».

**Couleurs et mesure**
- [ ] Teal = maîtrisé, ambre = prochaine étape, sable = non mesuré, hachure = estimé. **Jamais de rouge** pour une lacune (une erreur technique peut avoir un ton d'alerte, sans rouge).
- [ ] Partout où une maîtrise s'affiche, on sait si elle est mesurée ou estimée.

**États**
- [ ] Chargement : indicateur discret, dans la langue choisie (jamais « Loading… » en anglais sur une page arabe).
- [ ] Vide : explique pourquoi et propose l'action suivante (ou dit qu'il n'y en a pas).
- [ ] Erreur et refus : phrase claire dans la langue de l'utilisateur, ton neutre, bouton « Back to my home page » ; jamais de message technique en français.
- [ ] Listes longues : coupées (« Show all », « Show 30 more ») et le total réel est annoncé.

**Interaction**
- [ ] Toute action destructive ou engageante demande une confirmation **dans la page** (fenêtre avec titre, « Cancel » et le bouton d'action), qui se ferme avec Échap et par un clic à côté. Aucune boîte native du navigateur.
- [ ] Les menus (compte, « … ») se ferment avec Échap et par un clic à côté ; ils ne cachent pas le bouton principal ; la page ne saute pas en haut à leur ouverture.
- [ ] Double clic rapide sur un bouton d'action : une seule action.
- [ ] Bouton grisé : on comprend pourquoi (texte à côté ou infobulle).
- [ ] Après une action : retour visible (« Saved », « Link copied », bandeau) puis écran à jour sans recharger.

**Navigation**
- [ ] Lien retour ou fil d'Ariane sur chaque écran de détail ; le menu surligne la bonne entrée.
- [ ] Bouton « précédent » du navigateur : revient à l'écran d'avant sans erreur.
- [ ] Actualiser la page (F5) : on reste au même endroit, même état.
- [ ] URL tapée à la main vers un écran d'un autre rôle ou d'une autre école : refus propre (voir §3).

**Accessibilité et formats**
- [ ] Tab atteint tout, dans l'ordre visuel (droite → gauche en arabe), focus visible ; Entrée et Espace activent.
- [ ] Chaque bouton et champ a un nom lisible par un lecteur d'écran (pas de bouton sans nom, pas de sélecteur sans libellé).
- [ ] Zoom 200 % : rien ne se chevauche ni ne disparaît.
- [ ] Téléphone (élève, parent) : rien ne déborde horizontalement, boutons de 44 px au moins. Tablette (enseignant) : projection lisible.

---

## 2. Carte des écrans et des accès

À vérifier : chaque persona atteint ses écrans par le menu, et chaque URL d'un autre rôle est refusée proprement (message clair + retour à l'accueil) ou renvoie à son propre accueil.

| Écran | URL | Doit y accéder | Doit être refusé ou redirigé |
|---|---|---|---|
| Connexion, sélecteur de persona | `/login` | tous | — |
| Accueil (redirige selon le rôle) | `/` | tous | — |
| Cette semaine | `/teacher/<classe>/week` | enseignant de la classe, super admin | enseignant d'une autre classe, élève, parent, IT |
| Ma classe | `/teacher/<classe>` | enseignant, coordinateur et direction (lecture seule), super admin | autre école, élève, parent |
| Groupe et leçon | `/teacher/<classe>/actions/<action>` | enseignant, super admin | autres |
| Carte de preuve | `…/actions/<action>/proof` | enseignant, coordinateur (lien partagé), direction | autre école |
| Check-in projeté | `/teacher/<classe>/checkin/<check-in>` | enseignant, super admin | élève, autre enseignant |
| Fiche élève | `/teacher/<classe>/s/<élève>` | enseignant, coordinateur, direction, super admin | autre école, parent, élève |
| Devoirs | `/teacher/<classe>/homework`, `…/new`, `…/<devoir>` | enseignant, super admin | autres |
| Évaluations | `/teacher/<classe>/assessments/new`, `…/<évaluation>` | enseignant | autres |
| Mes exercices, écrire | `/teacher/lessons`, `/teacher/lessons/new` | enseignant, coordinateur | élève, parent, IT |
| Import, assistant | `/teacher/imports…`, `/teacher/assistant` | enseignant (assistant seulement si l'IA est utilisable) | autres |
| Élève | `/student`, `/student/join`, `/student/assessment/<id>` | élève | enseignant, parent |
| Parent | `/parent/<élève>` | parent de cet élève | autre parent, enseignant |
| Revue de département | `/department/<école>` | coordinateur | enseignant seul, autre école |
| Direction | `/admin/<école>`, `…/classes`, `…/report`, `…/arabic` | direction | enseignant, autre école |
| Groupe | `/group/<organisation>` | groupe | direction d'une seule école |
| IT | `/it`, `/it/sign-in`, `/it/rosters`, `/it/people`, `/it/notifications`, `/it/data` | IT | enseignant, direction |
| Linguiste | `/linguist` | linguiste, super admin | autres |
| Équipe Atlas | `/ops/review`, `/ops/banks`, `/ops/questions`, `/ops/lessons` | relecteur, super admin | clients |
| Super admin seul | `/super`, `/super/ai`, `/super/imports…`, `/console…`, `/ops/curricula…`, `/ops/tenants` | super admin | relecteur, clients |
| Adresses incomplètes | `/admin`, `/teacher`, `/department`, `/group` | — | renvoient à l'accueil du compte |
| Adresse inconnue | `/nimporte-quoi` | — | page 404 Atlas, EN/AR, retour à l'accueil |

---

## 3. Enseignant — `prof@demo.atlas`, puis `prof3@`, `prof10@`, `matieres@`

**Ce qu'il vient faire** : savoir quoi enseigner cette semaine et à qui ; mesurer sa classe en 10 minutes ; prouver qu'une leçon a marché ; suivre un élève ; donner du travail à la maison ; évaluer à sa façon ; créer des exercices vite.

### 3.1 En-tête et navigation
- [ ] Logo, sélecteur de classe (libellé lisible, classes triées par niveau : KG avant 2A avant 10B), « This week », « My class », « Homework », « My exercises », langue, menu du compte (e-mail, « Switch persona », « Sign out » avec confirmation).
- [ ] Changer de classe garde le même type d'écran (semaine → semaine, ma classe → ma classe).
- [ ] Sur l'URL d'une classe qui n'est pas la sienne : message clair, et le sélecteur ne montre aucune classe à tort.

### 3.2 Cette semaine
- [ ] Titre : « Start with “<étape>”: N students are blocked on it » ; date de la semaine.
- [ ] Bouton principal « Launch a check-in » (+ « About 10 minutes · 4-digit code ») ; si un check-in est ouvert : « Resume · Full check-in » à la place.
- [ ] Ligne : boucles bouclées du trimestre ; dernière preuve (« X of Y unlocked ») seulement si au moins un élève a été re-mesuré ; « Open the proof ».
- [ ] Re-check planifié : bandeau « Start the re-check » avec le nombre d'élèves.
- [ ] Liste des 4 actions au plus : rang, « N students are missing “…” », repère « UAE curriculum · Grade · Term » (absent pour PPCM, PGCD, facteurs : normal), leçon ou « No lesson yet », statut (« Taught », « Re-check ready »…), « Open the group ».
- [ ] Légende de l'estimé (hachure) quand des groupes sont en partie estimés.
- [ ] Section Homework : 3 devoirs au plus, « Show all », « Set homework » (absent si la matière n'a pas de question en mesure).
- [ ] Ligne du message mensuel aux familles : « on · next one on … » ou « off ».
- [ ] Classe sans plan : « No plan yet » + lancer un check-in.
- [ ] **4B Islamic Education** (`matieres@`) : « No Atlas check-in for this subject yet », explication, bouton grisé, pas de « Set homework », pas de carte « No plan yet » contradictoire.

### 3.3 Check-in complet (onglet A enseignant, onglet B élève)
- [ ] « Launch a check-in » ouvre l'écran : code à 4 chiffres, compteurs (Joined, In progress, Finished, Not started), une tuile anonyme par élève (aucun nom, aucun identifiant), légende.
- [ ] « Project » : plein écran, code géant ; Échap et « Exit projection » en sortent.
- [ ] Onglet B (`eleve01`) : « Join a class check-in », taper le code (chiffres visibles, case suivante automatiquement, retour arrière qui efface), un mauvais code → message sous les cases sans faire bouger la page.
- [ ] Les tuiles avancent en direct (« Q3 ») sans recharger.
- [ ] Fermer avec très peu d'élèves : fenêtre « Few students have answered… your current plan will stay as it is », « Keep it open » / « Close anyway » ; après « Close anyway », le plan n'a pas changé.
- [ ] Fermer avec assez d'élèves (au moins 3 et 40 % de la classe, 3 questions chacun) : retour à « This week », plan refait.
- [ ] Actualiser pendant la projection, revenir par « This week » : on retrouve le check-in.

### 3.4 Groupe et leçon
- [ ] Prénoms du groupe, ce qui bloque chacun (étape manquante, ce qu'elle bloque), erreur observée quand elle existe.
- [ ] « Edit group » : ajouter, retirer, enregistrer ; la page ne saute pas ; annuler sans enregistrer.
- [ ] Leçon : étapes et minutes ; « Project lesson » (plein écran, étape par étape, Échap pour sortir) ; leçon « Not reviewed yet » signalée comme telle.
- [ ] « No lesson yet » : « Ask Atlas for a lesson » → « Lesson requested on … ».
- [ ] Exercices de l'école sur cette compétence (repliés) ; aperçu de pratique ciblée pour un élève ; « Report a problem with this question » (motif, commentaire, envoi, confirmation).
- [ ] « Set as homework » : la compétence et les élèves du groupe arrivent cochés.
- [ ] « Mark as taught » : confirmation dans la page, puis re-check programmé ; « Undo » possible tant que le re-check n'a pas commencé ; lien « Back to the group ».

### 3.5 Re-check et preuve
- [ ] Re-check ciblé : seuls les élèves du groupe sont attendus (« Waiting » pour les autres).
- [ ] Fermer : carte de preuve, une ligne avant / après par élève, résultat (« Unlocked », « Unchanged », « Not re-checked »), légende du point et de la bande.
- [ ] « Copy link for coordinator » → « Link copied » ; le lien ouvert par `coord@` montre la même preuve.
- [ ] Élève « Unchanged » : action proposée (pratiquer encore, ajouter au prochain re-check) qui fonctionne vraiment.

### 3.6 Ma classe
- [ ] Titre = prochaine action du plan (ou première priorité) ; lien vers la semaine.
- [ ] **Priorités** : lignes cliquables vers le groupe ; « In this week's plan » ou raison de l'absence (« plan full », « new since the plan ») ; « Add to this week » ajoute vraiment ; tailles de groupe identiques à « This week ». Aucune étape au-dessus du niveau de la classe.
- [ ] **Skills map** : domaines (noms lisibles dans les deux langues), filtre « to work on », barres alignées, hachure pour l'estimé, repères de programme ; cliquer une compétence → prénoms concernés ; KG écrit « Kindergarten ».
- [ ] **Students** : prénoms, nombre mesuré, ouverture de la fiche.
- [ ] **Assessments** : évaluations de l'enseignant, « New assessment ».
- [ ] Classe toute neuve ou de lycée avec peu de réponses : les priorités s'affichent dès qu'il y en a (pas de « No data » contradictoire).

### 3.7 Fiche élève
- [ ] Prénom, classe, matière (choix de la matière si l'élève a plusieurs classes).
- [ ] **Diagnosis** : étape manquante, ce qu'elle bloque, pourquoi ; cohérent avec la carte de la classe.
- [ ] **Skills** : mesuré / estimé, maîtrisé / en cours ; « Show all » au-delà de 5 ; une compétence de 12e ou de maternelle est jugée par rapport à sa propre difficulté (Q32).
- [ ] **Teacher assessments** : résultats aux évaluations de l'enseignant, avec la mention « hors mesure Atlas ».
- [ ] **Family** : ce que la famille voit ; « travaillé en classe cette semaine » seulement si l'élève est dans un groupe du plan en cours.
- [ ] Ouverte depuis 4B Science : la fiche de sciences (avec historique), pas celle de maths.

### 3.8 Devoirs
- [ ] « Set homework » : compétences par domaine, 5 / 8 / 10 / 15 questions, échéance (pas dans le passé), toute la classe ou quelques élèves, consigne ; « Assign » grisé tant qu'aucune compétence n'est choisie.
- [ ] Liste des devoirs : avancement, « 32 % correct ».
- [ ] Détail : par élève « done / in progress / not started » et « 3 correct of 5 answered » ; prolonger l'échéance ; relancer les élèves ; annuler (confirmation, ton de danger).
- [ ] Onglet B (`eleve05`) : commencer, interrompre, reprendre (même question), finir au nombre exact.

### 3.9 Évaluations de l'enseignant
- [ ] Composer : exercices de l'école et « From the Atlas bank » (compétence de la matière), ordre avec les flèches, retrait, assignation, échéance, consigne ; titre obligatoire.
- [ ] Onglet B : l'élève la voit dans « From your teacher », la passe dans l'ordre, **sans score à la fin**.
- [ ] Résultats : élève × question, taux par exercice ; « Close » et « Delete » avec confirmation ; signaler une question de banque à Atlas.
- [ ] La maîtrise Atlas de l'élève n'a pas bougé après l'évaluation.

### 3.10 Mes exercices, écrire, importer, assistant, variantes
- [ ] Liste : auteur (« written by you » ou e-mail du collègue), partage, avancement vers 30 réponses, menu « … » (modifier, dupliquer, variantes, aperçu, retirer avec confirmation).
- [ ] Exercice suspect (« hexagone », réponse attendue 8) : bandeau ambre, « Fix in a copy », « The exercise is right ».
- [ ] **Écrire** : QCM / nombre / réponse courte ; aperçu élève en direct ; contrôles pendant la saisie (réponse recalculée, deux bonnes réponses refusées comme 1/2 et 2/4) ; « Save » grisé dit ce qui manque ; image + textes alternatifs EN/AR ; formule `$\frac{3}{4}$` ; partage (moi, département, groupe scolaire) ; matière (chez `matieres@` : 12 matières, compétences de la matière choisie, pas de recalcul hors maths).
- [ ] « Cancel » et le lien retour demandent confirmation si un brouillon existe.
- [ ] **Import sans IA** : « Import from a file (CSV, JSON) » ; écran de relecture (compétence proposée et comment, doublons décochés, contrôles) ; corriger ; publier ; abandonner (confirmation).
- [ ] **Avec IA** (clé + IT) : « Import from a document » (photo, PDF avec recadrage et changement de page, Word) ; **« Ask the assistant »** apparaît : demande écrite, dictée (micro), manuscrite (tablette), page jointe, réponse écrite, « Review and publish ».
- [ ] **Sans IA** : « Ask the assistant » n'apparaît pas ; `/teacher/assistant` tapé à la main explique que l'IA est désactivée.
- [ ] **Variantes** (maths) : « Make 5 variants » → relecture ; mêmes relations entre les nombres ; arabe cohérent ; action absente hors maths.

### 3.11 Toutes les matières (`matieres@`), en anglais puis en arabe
Pour chacune des 12 classes :
- [ ] Plan : la matière et le niveau de la classe (aucune étape au-dessus du niveau, rien de maternelle en 11e).
- [ ] Carte des compétences : domaines de la matière nommés dans les deux langues.
- [ ] Check-in avec `<code>01` (onglet B) : questions de la matière et du niveau ; formules de chimie (H₂O, →), √, π lisibles ; questions longues lisibles sur tablette.
- [ ] Classes de maternelle et de 12e : niveau des questions adapté.
- [ ] Après 4 semaines simulées, les classes à peu de compétences (santé, commerce, arts) ont des compétences « mesurées » ; les grandes banques (physique, chimie, anglais…) sont encore surtout « estimées », hachurées : une compétence devient « mesurée » après 6 réponses directes, et un check-in de 15 questions se répartit sur toutes les compétences de la classe. Vérifier que l'écran le rend compréhensible (légende, hachure, mot « estimated »).

### 3.12 Ce que l'enseignant ne doit PAS pouvoir faire
- [ ] Voir une classe ou un élève d'un autre enseignant (sauf rôle coordinateur).
- [ ] Ouvrir `/ops/…`, `/it/…`, `/admin/…`, `/console`, `/super`, `/linguist`.
- [ ] Modifier un exercice déjà répondu (il doit passer par « Fix in a copy »).
- [ ] Lancer un check-in ou donner un devoir dans une matière sans question en mesure.

---

## 4. Élève — `eleve01`, puis `lycee01`, `eng01`, `ara01`, `phy01`, `isl01`

**Ce qu'il vient faire** : rejoindre l'activité de la classe sans friction, faire ses devoirs, savoir ce qui l'attend, sans stress.

- [ ] Accueil : « Hello <prénom> » ; « From your teacher » ; « My homework » ; un seul bouton principal (« Join a class check-in ») ; les « Start » des listes sont secondaires.
- [ ] Session interrompue : bandeau « You paused in the middle of a session » + « Continue where I stopped » (reprend à la même question).
- [ ] Rejoindre : retour possible ; code (voir 3.3) ; check-in fermé ou d'une autre classe → message clair.
- [ ] Question : énoncé, figure (texte alternatif lisible par lecteur d'écran), options ; la sélection se voit ; « Submit » grisé tant que rien n'est choisi ; « Answer saved » (jamais juste / faux) ; « Next question ».
- [ ] Progression : « Question n of 15 at most » (check-in) ou « n of 5 » (devoir), points dans le sens de lecture.
- [ ] Pause : fenêtre « Take a break? », la session reste ouverte ; retour à l'accueil avec le bandeau de reprise.
- [ ] « Sign out » en pleine session : confirmation.
- [ ] Fin : « You unlocked… » seulement si c'est vrai, « Next step », bouton vers l'accueil.
- [ ] Question de sortie de l'école (au plus une, hors mesure), jamais en arabe si l'exercice n'a pas d'arabe.
- [ ] Devoir : nombre exact de questions ; état vide « All your homework is done ».
- [ ] Évaluation de l'enseignant : dans l'ordre, sans score.
- [ ] Arabe : tout de droite à gauche, formules de gauche à droite, « ؟ » arabe, cases vides « □ » dans les égalités.
- [ ] Téléphone et tablette partagée (déconnexion, un autre élève se connecte, rien du premier ne reste).
- [ ] `isl01` : rien à faire en check-in d'éducation islamique (le check-in ne peut pas être lancé).
- [ ] Ne doit PAS pouvoir : voir un autre élève, une page enseignant ou parent, ses scores aux évaluations de l'enseignant.

---

## 5. Parent — `parent1@demo.atlas`

**Ce qu'il vient faire** : comprendre où en est son enfant, l'aider 5 minutes, sans jargon ni comparaison.

- [ ] Arrivée directe sur la page de l'enfant ; en-tête « <école> · <matière> · <mois> update ».
- [ ] Ce que l'enfant vient de débloquer (seulement si prouvé après une leçon) ; mois sans déblocage : message rassurant.
- [ ] Ce qu'il travaille en ce moment ; « travaillé en classe cette semaine » seulement si c'est vrai.
- [ ] Activité de 5 minutes à faire ensemble ; la réponse n'est pas donnée, une note dit pourquoi.
- [ ] « See more » : acquis mesurés, estimés à part, en cours.
- [ ] Choix de la matière (maths, sciences) : en-tête et contenu suivent ; en arabe « العلوم » et non « الرياضيات ».
- [ ] Prénom latin dans les phrases arabes bien placé (« الخطوة التالية: Adam »).
- [ ] Menu du compte : sélecteur d'enfant, déconnexion accessible sans faire défiler.
- [ ] Téléphone, EN et AR.
- [ ] Lien d'accès reçu par e-mail (`.demo-outbox`) : page de confirmation, lien vers la connexion.
- [ ] Ne doit PAS pouvoir : voir un autre enfant, une note, un classement, un écran enseignant.

---

## 6. Admin pédagogique école — `coord@demo.atlas`

**Ce qu'il vient faire** : voir les blocages communs par classe, décider d'une action de département, vérifier l'effet de la décision précédente.

- [ ] Revue de département : niveau (4e / 10e), matière (liste déroulante au-delà de 5), mois.
- [ ] Tableau des étapes manquantes communes par classe, colonne de lecture, sans nom d'enseignant.
- [ ] Décision du mois : étape liée vide par défaut, texte, enregistrer, retour visible ; mois passé en lecture seule.
- [ ] Décision de novembre et son effet (« X → Y students blocked »), cohérent avec les preuves.
- [ ] Ouvrir une classe : vue en lecture seule (aucun bouton d'action, aucun texte qui invite à agir), retour au département.
- [ ] « My exercises » : exercices partagés au département.
- [ ] Ne doit PAS pouvoir : agir dans une classe, voir une autre école, un classement d'enseignants.

---

## 7. Admin école (direction) — `admin@demo.atlas`

**Ce qu'il vient faire** : voir l'usage, montrer des preuves par niveau, gérer classes et licences, contacter Atlas.

- [ ] **Vue d'ensemble** : titre = compétence la moins maîtrisée du niveau enseigné (mesurée sur 3 élèves au moins) ; la liste dessous suit la même règle ; « Show all grades » ; mesuré / estimé ; matière.
- [ ] **Rapport** : matière (liste déroulante) → sous-titre « <école> · <matière> », gains et compétences de cette matière ; chaque bloc dit sa période (« in the last 90 days », « last 30 days compared with the 30 days before ») ; « teachers active this month, all subjects » ; « Print » ; « Download evidence pack » (fichier lisible).
- [ ] « What leadership does not see » : vrai sur tout l'écran (aucun résultat par enseignant).
- [ ] **Classes et licences** : classes actives ce mois / trimestre / inactives ; places de l'école (300) ; offre « Pilot · all subjects K-12 » ; nom de classe → son plan.
- [ ] « Add a class », « Manage licence », « Contact Atlas » : formulaire, envoi, statut, puis réponse d'Atlas visible (voir §12).
- [ ] Relecture de l'arabe de l'école (`/admin/<école>/arabic`) : barre de progression dans le sens de lecture.
- [ ] Ne doit PAS pouvoir : voir Riverside, un classement d'enseignants, les réglages IT.

---

## 8. Groupe scolaire — `group@demo.atlas`

- [ ] Tableau des écoles : usage « this month / this quarter », conclusion du groupe, matière, sous-titre « <matière> · last N days ».
- [ ] Ouvrir le rapport de Riverside : nom de l'école, lien retour au groupe, menu surligné ; pas de sélecteur de matière (une seule matière à Riverside).
- [ ] Ne doit PAS pouvoir : voir des classes, des élèves, des enseignants nommés.

---

## 9. Admin IT — `it@demo.atlas`

**Ce qu'il vient faire** : brancher la connexion et l'annuaire, gérer les personnes, régler les notifications, répondre à la conformité, décider de l'IA.

- [ ] Mise en place (4 étapes) : état de chaque étape, liens vers les écrans.
- [ ] Connexion : fournisseurs, domaines, accès parents.
- [ ] Annuaire : « No directory connected… managed by hand » ; pas de « Sync now » (normal en saisie manuelle) ; vue de programme « Atlas (neutral) » + phrase qui explique les repères « UAE curriculum » vus par les enseignants.
- [ ] Personnes : recherche, classes, dernière activité ; « Export » et « Delete » séparés, suppression avec confirmation (ton de danger) et effet visible.
- [ ] Notifications : message famille par école (interrupteur), jour et heure du plan (listes) ; « Each change is saved as soon as you make it » ; « Saved » après chaque changement.
- [ ] Données et conformité : hébergement aux Émirats, données collectées / non collectées (prénom fourni par l'école), droit applicable, 30 jours, journal en phrases (une ligne par action), « Request from Atlas ».
- [ ] **IA de l'école** : l'activer → chez `prof@`, « Ask the assistant » et « Import from a document » apparaissent ; la désactiver → ils disparaissent.
- [ ] Voit les deux écoles de l'organisation (normal : IT de l'organisation).
- [ ] Ne doit PAS pouvoir : voir des résultats d'élèves, des plans, des fiches.

---

## 10. Admin linguistique — `linguiste@atlas.io`

- [ ] Titre « N items to validate » ; même total que la file de revue ; 30 questions à la fois, « Show 30 more », « k of n shown ».
- [ ] Colonne anglaise (de gauche à droite) et colonne arabe (de droite à gauche), **libellés et options en arabe** dans la colonne arabe, figure et textes alternatifs.
- [ ] Contrôles automatiques : chiffres, structure du QCM, mots anglais (non appliqué aux questions d'anglais, d'informatique et de sciences), caractères suspects (₂, →, √, π, □ acceptés).
- [ ] « Edit Arabic » / « Add a translation » : énoncé, options (l'option anglaise au-dessus de chaque champ), bonne réponse ; rien ne déborde ; enregistrer, valider, renvoyer.
- [ ] Banques à arabe provisoire : corriger une question d'arabe et une de chimie.
- [ ] Glossaire (aujourd'hui seulement les maths, connu).
- [ ] Aucun exercice « Only me » d'enseignant dans la file.

---

## 11. Admin pédagogique Atlas — `relecteur@atlas.io`

- [ ] **File de revue** : titre au vrai total (« 1 item » au singulier ; « The first 500 are listed » si plus), filtres par source avec compteurs ; détail anglais / arabe côte à côte.
- [ ] Signalements d'enseignants : le motif correspond à la question ; « Accept flag » / « Reject flag » avec confirmation.
- [ ] Exercice d'école à 30 réponses : « More actions » → « Bring into measurement ».
- [ ] Règle des quatre yeux : impossible d'approuver sa propre question.
- [ ] **Banques** : 14 matières ; étape 1 indique que le chargement est réservé au super admin ; « Check with AI » (avec clé) ; approbation en lot ; mise en mesure ; **éducation islamique** : étapes 3 et 4 remplacées par l'explication de la relecture qualifiée, l'API refuse le lot.
- [ ] **Questions hors maths** : choisir matière et compétence, « Write a question », « Propose 3 with AI » ; maths refusées.
- [ ] **Leçons** : « Students it could unlock », statut « Not reviewed yet · shown to teachers », demandes des enseignants (« Requested by 1 class »).
- [ ] Ne doit PAS pouvoir : `/super`, `/console`, `/ops/tenants`, `/ops/curricula`.

---

## 12. Super admin — `ops@atlas.io`

- [ ] **/super** : matière → école (nombre de classes et d'élèves **de cette matière**) → classe ou élève, bandeau « as super admin » ; agir dans 6A Arabic (lancer un check-in) ; le journal compte **une** ouverture par visite.
- [ ] **Console** : recherche (nom, e-mail, O-, S-, U-) ; fiche organisation (type, écoles, notes, demandes à traiter quand il y en a) ; fiche école (sièges, admins, domaines, rôles à donner) ; fiche personne (rôles, verrouillage avec confirmation) ; « New organisation ».
- [ ] **Demandes d'école** : depuis `admin@`, « Add a class » → ici, « Mark as done » + réponse → visible chez la direction.
- [ ] **Programmes** (`/ops/curricula`) et **imports** (`/super/imports`, fichier `data/imports/example_science_g4.json`) : relire, publier, abandonner.
- [ ] **Clé IA** (`/super/ai`) : vraie clé → « Valid » ; fausse clé → erreur lisible ; jamais affichée en entier.
- [ ] **Écoles et pilotes** : étapes, critères (changer un statut), usage, brouillon de rapport.
- [ ] Barre latérale : toutes les entrées visibles (défilement si besoin), entrée active surlignée.

---

## 13. Parcours à plusieurs personas (deux onglets)

- [ ] **Boucle complète** : check-in → réponses (au moins 11 élèves de 4B, 3 questions chacun) → plan → leçon « Mark as taught » → re-check → preuve → `coord@` voit la preuve → `admin@` la retrouve agrégée dans le rapport.
- [ ] **Check-in presque vide** : 1 élève répond → avertissement → « Close anyway » → plan inchangé partout (semaine, priorités, famille, coordinateur).
- [ ] **Exercice d'école jusqu'à la mesure** : exercice partagé → 30 réponses (sortie + évaluations) → « Bring into measurement » → linguiste valide l'arabe → l'exercice sort dans un check-in.
- [ ] **Signalement** : enseignant signale une question → relecteur l'accepte → la question sort de la mesure.
- [ ] **IA** : `ops@` colle la clé → `it@` active l'IA → `prof@` importe une photo, publie → un élève la voit en question de sortie.
- [ ] **Demande d'école** : direction → console → réponse visible.
- [ ] **Famille** : `it@` active le message famille → `.venv/bin/python scripts/send_family_update.py --dry-run` → e-mail dans `.demo-outbox` → `parent1@` ouvre le lien.
- [ ] **Isolation** : `prof2@` (Riverside) ne voit rien d'Al Noor, et inversement ; `group@` voit les deux.
- [ ] **Rôles croisés** : chaque persona tape les URL de la carte §2 qui ne sont pas les siennes.

---

## 14. Cas limites à provoquer

- [ ] Session expirée (supprimer `atlas.token` dans le stockage du navigateur) : message « Your session has ended » et retour à la connexion.
- [ ] API arrêtée (Ctrl-C côté API seulement) : message « Atlas couldn't complete this request », pas d'écran blanc.
- [ ] Deux onglets sur le même check-in, fermer dans l'un : l'autre se met à jour.
- [ ] Texte très long (énoncé de 500 caractères, nom de classe long, e-mail long) : pas de débordement.
- [ ] Saisie arabe dans un champ anglais et inversement : affichage correct.
- [ ] Échéance de devoir aujourd'hui, dans le passé (refusée), dans un an.
- [ ] Élève supprimé par l'IT : disparaît des classes, de la carte, des groupes ; l'export avant suppression contient tout.

---

## 15. Pas testable en démo

Le vrai SSO de l'école, la vraie synchronisation d'annuaire, l'envoi réel des e-mails, l'IA sans clé, le calendrier scolaire réel (la pastille « This term » suppose septembre–décembre, janvier–mars, avril–juillet), la charge réelle (centaines de classes en parallèle).

---

## Noter un écart

Une ligne par écart dans `07-tests-beta.md` : **persona · écran (URL) · langue · taille · ce qui se passe · ce qui était attendu · capture**. Classer : bloquant (empêche la tâche), incohérent (deux écrans se contredisent), gênant (on comprend mais c'est confus), cosmétique.
