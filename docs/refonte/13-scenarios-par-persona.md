# Scénarios de test par persona (démo locale, 2026-12-13)

> Retours du premier passage et suites données : `14-retours-test-2.md`.

Pour tester l'UX à la main : toutes les interactions, toutes les intentions, tous les « jobs to be done », persona par persona. À cocher au fil de l'eau ; noter chaque écart dans `07-tests-beta.md` avec la persona, l'écran, la langue et une capture.

## Avant de commencer

```bash
cd ~/atlas-learning && git pull && cd 04_code && make demo-up
```

- Ouvrir http://localhost:3000/login : l'encadré « Demo · sign in as a persona » liste un compte par rôle, sans mot de passe. « Switch persona » (menu du compte) ramène à cette liste.
- Chaque `make demo-up` repart d'une démo neuve : on peut tout casser.
- **IA** : sans clé, l'import de photos, PDF et Word, l'assistant, la relecture IA et « Propose with AI » s'affichent comme indisponibles. Pour les tester : clé sur `/super/ai` (ops), puis activer l'IA de l'école sur `/it/data` (it). Les CSV et JSON s'importent sans IA, et les variantes n'utilisent pas l'IA.
- **E-mails** (liens magiques, plan prêt, message famille) : écrits dans le dossier `outbox` affiché par `make demo-up`, rien n'est envoyé.
- **Deux onglets** pour les boucles à plusieurs (enseignant + élève) : chaque onglet garde le compte avec lequel il a été ouvert (depuis le 2026-12-13). Ouvre un onglet, connecte-toi en enseignant ; ouvre un autre onglet, connecte-toi en élève : le premier reste enseignant.
- **Un check-in complet ne refait le plan que si assez d'élèves ont répondu** (3 au moins et 40 % de la classe, 3 questions chacun) ; sinon l'écran prévient et le plan en cours reste. Pour tester la boucle complète, fais répondre plusieurs élèves, ou ferme sans crainte : le plan ne s'efface plus.

### Comptes de la démo

| Persona | Compte | Ce qu'il a |
|---|---|---|
| Super admin (Atlas) | `ops@atlas.io` | tout, console des comptes, banques, clé IA |
| Admin pédagogique Atlas | `relecteur@atlas.io` | file de revue, banques, questions, leçons |
| Admin linguistique Atlas | `linguiste@atlas.io` | file de l'arabe, glossaire |
| Admin école (direction) | `admin@demo.atlas` | Al Noor : vue d'ensemble, classes et licences, rapports |
| Admin IT | `it@demo.atlas` | connexion, annuaire, personnes, notifications, données et IA |
| Admin pédagogique école (coordinateur) | `coord@demo.atlas` | revue de département, décisions |
| Groupe scolaire | `group@demo.atlas` | Al Noor + Riverside, vue par école |
| Enseignant maths 4e (principal) | `prof@demo.atlas` | 4B maths (6 semaines d'historique) + 4B Science |
| Autres enseignants maths | `prof2@` (Riverside 4A), `prof3@` (4C), `prof10@` (10A, lycée) | |
| Enseignant toutes matières | `matieres@demo.atlas` | 12 classes, une par matière (tableau ci-dessous) |
| Élèves | `eleve01…26` (4B), `lycee01…18` (10A), `art01…`, `eng01…`, `isl01…`, `pe01…`, `ara01…`, `soc01…`, `ict01…`, `bio01…`, `bus01…`, `che01…`, `phy01…`, `hsc01…` (12 par classe) | |
| Parent | `parent1@demo.atlas` | un enfant de 4B |

Classes de `matieres@demo.atlas` (toutes à Al Noor, deux semaines d'historique simulé chacune) :

| Classe | Matière | Niveau | Élèves |
|---|---|---|---|
| KG2 Arts | Arts et musique | maternelle | `art01…12` |
| 2A English | Anglais | 2e | `eng01…12` |
| 4B Islamic Education | Éducation islamique | 4e | `isl01…12` — **aucune question en mesure** (relecture qualifiée obligatoire) : écran vide attendu |
| 5A Physical Education | Éducation physique et santé | 5e | `pe01…12` |
| 6A Arabic | Arabe | 6e | `ara01…12` |
| 7A Social Studies | Études sociales et éducation morale | 7e | `soc01…12` |
| 8A Computing and AI | Informatique et IA | 8e | `ict01…12` |
| 9A Biology | Biologie | 9e | `bio01…12` |
| 9B Business | Études commerciales | 9e | `bus01…12` |
| 10B Chemistry | Chimie | 10e | `che01…12` |
| 11A Physics | Physique | 11e | `phy01…12` |
| 12A Health Sciences | Sciences de la santé | 12e | `hsc01…12` |

Plus : 4B maths, 4A, 4C (fractions), 10A (maths lycée), 4B Science (sciences 4e, sans historique).

### À vérifier sur CHAQUE écran (grille commune)

- [ ] **EN et AR** : bascule « العربية / English » ; en arabe toute la page passe de droite à gauche (menus, flèches, tableaux, barres de progression, onglets) ; aucun texte anglais oublié, aucune clé brute (`banks.domain.xxx`) ; chiffres 0-9.
- [ ] **Hiérarchie** : un seul bouton principal par écran ; le titre dit l'essentiel en une phrase.
- [ ] **Couleurs** : teal = maîtrisé, ambre = prochaine étape, sable = non mesuré, hachure = estimé ; **jamais de rouge pour une lacune**.
- [ ] **Mesuré / estimé** : partout où une maîtrise s'affiche, on sait si elle est mesurée ou estimée.
- [ ] **États** : chargement, vide (« pas encore de… » avec l'action suivante), erreur lisible.
- [ ] **Navigation** : lien retour ou fil d'Ariane ; le menu du compte et les menus « … » se ferment avec Échap et par un clic à côté ; pas de saut de page à l'ouverture d'un menu.
- [ ] **Clavier et lecteur d'écran** : Tab atteint tout, focus visible, boutons nommés.
- [ ] **Tablette** (enseignant) et **téléphone** (élève, parent) : outils de dev du navigateur, iPad et iPhone.
- [ ] **Promesses** : aucun texte ne promet un gain mesuré ; aucune phrase n'est contredite par ce que fait l'écran.

---

## 1. Enseignant — `prof@demo.atlas` (puis `matieres@`, `prof10@`)

**Jobs to be done** : savoir quoi enseigner cette semaine et à qui ; mesurer sa classe en 10 minutes ; prouver qu'une leçon a marché ; suivre un élève ; donner du travail à la maison ; évaluer à sa façon avec ses propres exercices ; créer des exercices vite à partir de ses documents.

### 1.1 Cette semaine (plan)
- [ ] Se connecter : on arrive sur « This week » de 4B. Le titre dit par quoi commencer et combien d'élèves sont concernés.
- [ ] Lire les 4 actions : rang, compétence manquante, nombre d'élèves, repère de programme (« UAE curriculum · Grade 4 · Term 1 »), leçon ou « No lesson yet ».
- [ ] Le sélecteur de classe (en haut) : passer de 4B à 4B Science et revenir. L'URL et le contenu changent, le menu montre la classe active.
- [ ] La ligne « monthly message to families » en bas dit si l'envoi est activé et sa prochaine date.
- [ ] Section « Homework » : devoirs en cours avec avancement.

### 1.2 Check-in complet (boucle à deux fenêtres)
- [ ] « Launch a check-in » → écran de projection : code à 4 chiffres, compteurs, tuiles anonymes (aucun nom, aucun identifiant).
- [ ] Fenêtre 2 : `eleve01@demo.atlas` → « Join a class check-in » → saisir le code (chiffres visibles dans les cases, focus automatique). Un mauvais code donne un message clair.
- [ ] Répondre à 5 questions : progression « Question n of 15 at most », « Answer saved », pas de minuteur, bouton pause.
- [ ] Côté enseignant : la tuile de l'élève avance en direct.
- [ ] Passer l'élève en arabe en cours de session : la question suivante est en arabe, de droite à gauche, formules de gauche à droite.
- [ ] Terminer côté élève (ou attendre la fin) : écran de fin bienveillant, sans note.
- [ ] Fermer le check-in : le plan de la semaine se met à jour.
- [ ] Essayer de quitter la projection (« Back ») puis d'y revenir.

### 1.3 Groupe et leçon
- [ ] Ouvrir l'action 1 : prénoms des élèves du groupe, pourquoi ils sont bloqués (étape manquante et ce qu'elle bloque).
- [ ] « Edit group » : ajouter un élève, en retirer un, enregistrer ; la page ne saute pas en haut.
- [ ] Leçon : étapes minutées ; « Project lesson » ouvre une vraie projection plein écran, étape par étape ; « Exit projection ».
- [ ] Exercices de l'école sur cette compétence (section repliée) ; aperçu d'une pratique ciblée pour un élève ; « Report a problem with this question ».
- [ ] « Set as homework » depuis le groupe : la compétence et les élèves sont déjà cochés.
- [ ] « Mark as taught » : confirmation, puis re-check programmé ; « Undo » possible tant que le re-check n'a pas commencé.

### 1.4 Re-check et preuve
- [ ] Lancer le re-check ciblé : seuls les élèves du groupe sont attendus ; « Waiting » pour ceux qui ne sont pas encore là.
- [ ] Faire répondre 2 élèves (fenêtre 2), fermer.
- [ ] Carte de preuve : une ligne avant / après par élève avec le résultat, légende du point et de la bande ; « Copy link for coordinator » → « Link copied ».
- [ ] Un élève sans progrès : message adapté (« Unchanged »), action proposée.

### 1.5 Ma classe
- [ ] Onglet **Priorités** : lignes cliquables vers le groupe de la semaine ; une priorité hors plan peut être ajoutée au plan.
- [ ] Onglet **Skills map** : compétences groupées par domaine, filtre « to work on », hachure pour l'estimé ; cliquer une compétence affiche les prénoms concernés ; repères de programme.
- [ ] Onglet **Students** : prénoms, ouverture d'une fiche élève.
- [ ] Onglet **Assessments** : évaluations de l'enseignant.

### 1.6 Fiche élève
- [ ] Onglet **Diagnosis** : l'étape manquante et ce qu'elle bloque, sans contradiction avec la carte de la classe.
- [ ] Onglet **Skills** : mesuré / estimé, « Show all » au-delà de 5.
- [ ] Onglet **Teacher assessments** : résultats de l'élève aux évaluations de l'enseignant (hors mesure Atlas).
- [ ] Onglet **Family** : ce que la famille reçoit.
- [ ] Pratique ciblée pour cet élève : aperçu, fermeture.

### 1.7 Devoirs maison
- [ ] « Set homework » : compétences groupées par domaine, 5 / 8 / 10 / 15 questions, échéance, toute la classe ou quelques élèves, consigne.
- [ ] Fenêtre 2 (`eleve05`) : « My homework » → « Start », s'arrêter au milieu, « Continue » plus tard, terminer au nombre exact de questions.
- [ ] Page du devoir : fait / en cours / pas commencé par élève, « 3 of 5 », taux de réussite ; prolonger l'échéance, relancer les élèves, annuler (bouton avec confirmation).

### 1.8 Évaluations de l'enseignant (séquences)
- [ ] « New assessment » : choisir des exercices de l'école **et** « From the Atlas bank » (compétence de la matière de la classe), ordonner avec les flèches, assigner, échéance.
- [ ] Fenêtre 2 : l'élève la voit dans « From your teacher », la passe dans l'ordre ; **pas de score** à la fin.
- [ ] Résultats : tableau élève × question, taux par exercice ; clore, supprimer.
- [ ] Vérifier que la maîtrise Atlas de l'élève **n'a pas bougé** (fiche élève).

### 1.9 Mes exercices, builder, import, assistant, variantes
- [ ] « My exercises » : filtres, avancement vers 30 réponses, auteur des exercices partagés.
- [ ] Bandeau « exercise looks wrong » sur l'hexagone (réponse attendue 8) : « Fix in a copy » et « The exercise is right ».
- [ ] **Écrire un exercice** : QCM, nombre, réponse courte ; aperçu élève en direct ; Atlas recalcule la réponse (ex. « What is 1/3 + 1/6? » avec 2/4 et 1/2 dans les options → refus) ; « Save » grisé dit ce qui manque ; « Cancel » demande confirmation.
- [ ] Ajouter une image (PNG, JPG, SVG) avec texte alternatif EN et AR ; formule `$\frac{3}{4}$`.
- [ ] Partage : moi seul, mon département, mon groupe scolaire.
- [ ] Matière : chez `matieres@`, le sélecteur de matière propose les 12 matières et la liste des compétences suit ; hors maths, Atlas ne recalcule pas.
- [ ] **Import** (`/teacher/imports`) : déposer un CSV (sans IA) → écran de relecture : compétence proposée et comment, doublons décochés, contrôles ; corriger ; publier. Avec IA : photo de page, PDF (recadrer la figure, changer de page), Word.
- [ ] **Assistant** (`/teacher/assistant`, IA requise) : demande écrite, **dictée** (micro), **manuscrite** (tablette) ; joindre une page ; réponse écrite ; « Review and publish » ouvre l'écran d'import.
- [ ] **Variantes** : menu « … » d'un exercice de maths → « Make 5 variants » ; mêmes relations entre les nombres, même difficulté ; arabe cohérent.

### 1.10 Toutes les matières (`matieres@demo.atlas`)
Pour chacune des 12 classes, en EN puis en AR :
- [ ] « This week » : plan à 4 actions maximum, compétences de la bonne matière et du bon niveau (pas de compétence de maternelle en 11e).
- [ ] « My class » : carte des compétences avec les domaines de la matière, nommés dans les deux langues.
- [ ] Lancer un check-in et le passer avec l'élève `<code>01` : questions de la matière, au niveau de la classe ; les questions longues (chimie, physique) restent lisibles sur tablette.
- [ ] **4B Islamic Education** : aucune question en mesure → l'écran le dit clairement (pas d'écran cassé, pas de check-in qui tourne à vide).
- [ ] Classes de maternelle (KG2 Arts) et de 12e : niveau des questions adapté.

### 1.11 Lycée — `prof10@demo.atlas` (10A)
- [ ] Plan et questions dans la bande G8–G11 ; figures (Pythagore, repère, angles) lisibles ; notation mathématique correcte en arabe.

### Cas limites enseignant
- [ ] Ouvrir l'URL d'une classe d'un autre enseignant (copier l'URL depuis `prof3`) : refus propre.
- [ ] Rafraîchir en plein check-in projeté : on retombe sur la projection.
- [ ] Double clic rapide sur « Mark as taught » : une seule action.

---

## 2. Élève — `eleve01@demo.atlas` (puis `lycee01`, `eng01`, `ara01`, `phy01`)

**Jobs to be done** : rejoindre l'activité de la classe sans friction ; faire ses devoirs ; savoir ce qui l'attend ; ne pas être stressé.

- [ ] Accueil : prénom visible, « My homework » en haut, « From your teacher », bouton « Join a class check-in ».
- [ ] Rejoindre un check-in (code donné par l'enseignant) ; retour possible depuis l'écran du code.
- [ ] Question : choisir une réponse (sélection visible), valider, « Answer saved » ; QCM, nombre, réponse courte ; figure avec texte alternatif.
- [ ] Pause, puis reprise ; « Sign out » en pleine session demande confirmation.
- [ ] Fin : « You unlocked… » seulement si c'est vrai, « Next step », bouton retour à l'accueil.
- [ ] Devoir : nombre exact de questions, reprise plus tard, état vide « All your homework is done ».
- [ ] Évaluation de l'enseignant : dans l'ordre, sans score à la fin.
- [ ] Question de sortie d'école en fin de session (au plus une) ; jamais en arabe si l'exercice n'a pas d'arabe.
- [ ] Arabe : tout de droite à gauche, points de progression dans le bon sens, formules lisibles.
- [ ] Téléphone (iPhone) et tablette partagée (se déconnecter, un autre élève se connecte).
- [ ] Élève d'une autre matière (`ara01` en arabe, `phy01` en physique) : questions de la bonne matière.

---

## 3. Parent — `parent1@demo.atlas`

**Jobs to be done** : comprendre où en est son enfant sans jargon ; savoir comment l'aider 5 minutes à la maison ; ne pas comparer.

- [ ] Page de l'enfant (prénom) : ce qui est maîtrisé, ce qui vient, « débloqué ce mois » seulement si prouvé après une leçon ; mois sans déblocage : message rassurant.
- [ ] Choix de la matière (maths / sciences) : contenu de la matière choisie.
- [ ] Activité de 5 minutes à faire ensemble ; la réponse n'est pas donnée (note qui explique pourquoi).
- [ ] Menu du compte : se déconnecter sans descendre en bas de page ; sélecteur d'enfant.
- [ ] Ton : pas de note, pas de classement, pas de phrase interne.
- [ ] Téléphone, EN et AR.
- [ ] Lien d'accès parent (e-mail dans `outbox`) : page de confirmation, retour vers la connexion.

---

## 4. Admin pédagogique école (coordinateur) — `coord@demo.atlas`

**Jobs to be done** : voir les étapes manquantes communes par classe ; décider d'une action de département pour le mois ; vérifier l'effet de la décision précédente.

- [ ] Revue de département : tableau des causes par classe, colonne de lecture, niveau et **matière** (liste déroulante quand plus de 5 matières).
- [ ] Changer de niveau (4e, 10e) et de matière (sciences, arabe…) : les classes affichées suivent.
- [ ] Décision du mois : choisir l'étape manquante liée (vide par défaut), écrire la décision, enregistrer ; un mois passé est en lecture seule.
- [ ] Décision de novembre et son effet mesuré.
- [ ] Ouvrir une classe (4B) : vue enseignant en lecture seule (pas de bouton d'action, pas de « then mark it as taught »), retour au département.
- [ ] « My exercises » : exercices partagés au département.

---

## 5. Admin école (direction) — `admin@demo.atlas`

**Jobs to be done** : savoir si Atlas est utilisé ; montrer des preuves par niveau à l'inspection ou au conseil ; gérer classes et licences ; contacter Atlas.

- [ ] Vue d'ensemble : titre limité au niveau enseigné, maîtrise mesurée vs estimée, matière (liste déroulante).
- [ ] Rapports : choisir une matière → sous-titre « <matière> · last 90 days », gains et compétences **de cette matière uniquement** ; « Download evidence pack » ; « Print ».
- [ ] Section « What leadership does not see » : aucune donnée par enseignant ailleurs sur l'écran.
- [ ] Classes et licences : classes actives ce mois / ce trimestre / inactives, places utilisées **de l'école** (pas du groupe), lien vers le plan de chaque classe.
- [ ] « Add a class », « Manage licence », « Contact Atlas » : la demande part, la réponse d'Atlas s'affiche ensuite (voir 9.6).
- [ ] Relecture de l'arabe de l'école (`/admin/<école>/arabic`) si proposée.

---

## 6. Groupe scolaire — `group@demo.atlas`

**Jobs to be done** : comparer l'usage des écoles du groupe ; ouvrir le rapport d'une école.

- [ ] Tableau des écoles : « this month / this quarter » (pas de sigles), conclusion du groupe, matière.
- [ ] Ouvrir le rapport de Riverside : nom de l'école, lien retour au groupe, menu surligné.
- [ ] Aucun résultat par enseignant, aucune liste de classes.

---

## 7. Admin IT — `it@demo.atlas`

**Jobs to be done** : brancher la connexion et l'annuaire ; gérer les personnes ; régler les notifications ; répondre aux questions de conformité ; décider de l'IA.

- [ ] Assistant de configuration (4 étapes) à la première visite.
- [ ] Connexion (`/it/sign-in`) : fournisseurs, domaines.
- [ ] Annuaire (`/it/rosters`) : source affichée, « Sync now », échec visible et cohérent avec l'historique.
- [ ] Personnes (`/it/people`) : recherche, classes, dernière activité ; « Export » et « Delete » d'un élève (séparés, confirmation, effet sur l'élève).
- [ ] Notifications : message famille (activer, désactiver), jour et heure du plan, un seul « Save changes ».
- [ ] Données et conformité (`/it/data`) : hébergement aux Émirats, données collectées et non collectées (prénom fourni par l'école), droit applicable, conservation 30 jours, journal d'audit en phrases, « Request from Atlas » pour les documents.
- [ ] **IA de l'école** : activer, puis vérifier chez `prof@` que l'import et l'assistant deviennent disponibles ; désactiver, vérifier qu'ils disparaissent.

---

## 8. Admin linguistique Atlas — `linguiste@atlas.io`

**Jobs to be done** : valider ou corriger l'arabe avant mesure ; tenir le glossaire.

- [ ] File « Arabic to validate » : compteur égal à celui de la file de revue.
- [ ] Ouvrir un item : anglais et arabe côte à côte, figure et texte alternatif.
- [ ] « Add a translation » : vrai formulaire (pas de JSON), saisie de droite à gauche.
- [ ] Valider, corriger, renvoyer ; l'item disparaît de la file.
- [ ] Banques avec arabe provisoire : corriger l'arabe d'une question d'arabe (`ARA`) et d'une question de chimie.
- [ ] Glossaire : chercher un terme, cohérence avec les questions.
- [ ] Aucun exercice « Only me » d'un enseignant dans la file.

---

## 9. Admin pédagogique Atlas — `relecteur@atlas.io`

**Jobs to be done** : décider ce qui entre dans la mesure ; relire les banques ; écrire ou faire proposer des questions hors maths ; gérer les leçons.

### 9.1 File de revue (`/ops/review`)
- [ ] Titre « N items need a human look », filtres par source (enseignants, IA, imports, nouvelles questions).
- [ ] Signalement enseignant : « Accept flag » / « Reject flag » ; le motif est en clair et correspond à la question.
- [ ] Exercice d'école prêt (30 réponses) : « More actions » → « Bring into measurement ».
- [ ] Règle des quatre yeux : impossible d'approuver sa propre question.

### 9.2 Banques (`/ops/banks`)
- [ ] Liste des 14 matières, chacune : compétences par niveau, domaine, trimestre, repères EAU, statuts.
- [ ] « Load or update », « Check with AI » (IA requise), approbation en lot, « Bring into measurement » avec arabe provisoire.
- [ ] **Islamic Education** : aucune voie rapide possible ; seules les actions de revue complète.

### 9.3 Questions hors maths (`/ops/questions`)
- [ ] Choisir une matière et une compétence, « Write a question », « Propose 3 with AI » (IA requise) ; les maths sont refusées.

### 9.4 Leçons (`/ops/lessons`)
- [ ] Tableau des étapes manquantes triées par élèves débloqués, statut des leçons.

---

## 10. Super admin — `ops@atlas.io`

**Jobs to be done** : choisir une matière, une école, une classe ou un élève et y travailler ; administrer les comptes clients ; charger des programmes ; brancher l'IA.

### 10.1 Espace super admin (`/super`)
- [ ] Matière → école → classe ou élève, pas à pas ; bandeau qui rappelle où l'on est.
- [ ] Ouvrir 6A Arabic et y agir comme l'enseignant (lancer un check-in) ; l'action est journalisée.
- [ ] Ouvrir une fiche élève.

### 10.2 Console des comptes (`/console`)
- [ ] Recherche globale par nom, e-mail ou identifiant (O-, S-, U-).
- [ ] Fiche organisation : type, écoles, demandes des écoles (« Mark as done » + réponse courte), notes.
- [ ] Fiche école : sièges, admins, domaines ; fiche personne : rôles (ajouter, retirer).
- [ ] Créer une organisation (puis vérifier qu'elle apparaît).

### 10.3 Programmes et imports
- [ ] `/ops/curricula` : programmes et correspondances.
- [ ] `/super/imports` : importer `data/imports/example_science_g4.json`, relire, publier ou abandonner.

### 10.4 Clé IA (`/super/ai`)
- [ ] Coller une clé, « Check » → « Valid » ; une fausse clé → erreur lisible (en couleur d'erreur), jamais affichée en entier.

### 10.5 Écoles et pilotes (`/ops/tenants`)
- [ ] Pilotes, critères de succès (changer un statut), usage du mois et du trimestre, brouillon de rapport.

---

## 11. Parcours transverses (plusieurs personas)

- [ ] **Boucle hebdomadaire complète** : enseignant lance un check-in → élèves répondent → plan → leçon marquée enseignée → re-check → preuve → coordinateur voit la preuve → direction la voit dans le rapport (agrégée).
- [ ] **Exercice d'école jusqu'à la mesure** : enseignant écrit un exercice partagé → 30 réponses (questions de sortie et évaluations) → relecteur « Bring into measurement » → linguiste valide l'arabe → l'exercice sort dans un check-in.
- [ ] **Signalement** : enseignant signale une question de banque → relecteur l'accepte → la question sort de la mesure.
- [ ] **IA de l'école** : IT active → enseignant importe une photo → publie → les élèves voient l'exercice en question de sortie.
- [ ] **Demande d'école** : direction « Add a class » → super admin répond dans la console → la direction voit la réponse.
- [ ] **Famille** : IT active le message famille → `send_family_update.py --dry-run` → e-mail dans `outbox` → parent ouvre le lien.
- [ ] **Isolation** : chaque persona d'Al Noor ne voit rien de Riverside (sauf groupe), et inversement (`prof2@`).
- [ ] **Rôles** : chaque persona tente une URL d'un autre rôle (`/ops/banks` en enseignant, `/it` en direction…) : refus propre, pas d'écran cassé.

## 12. Ce qui n'est pas testable en démo

- Vraie connexion SSO de l'école, vraie synchro d'annuaire (Google, OneRoster, Wonde), vrais e-mails.
- Lecture IA sans clé (voir « Avant de commencer »).
- Calendrier scolaire réel (la pastille « This term » suppose septembre–décembre, janvier–mars, avril–juillet).
