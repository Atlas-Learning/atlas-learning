# Guide de test en production — parcours école de bout en bout

Version du 2026-12-16. Instance : `https://app.atlaslearning.ae` (Oracle, Abou Dhabi).
Le parcours de l'enseignant individuel (inscription libre, cartes d'élèves) est déjà testé : ce guide
couvre une **école cliente**, du super admin jusqu'au parent.

Chaque étape dit **qui** agit, **où**, **quoi faire** et **ce qu'on doit voir**. Une case cochée = vu tel
quel. Tout écart se note dans le tableau de retours en fin de document.

---

## 0. Préparation (10 minutes)

### Comptes

Chaque rôle a besoin de sa propre adresse, avec un compte Google pour se connecter (« Continue with
Google »). Une adresse Gmail convient, ou n'importe quelle adresse transformée en compte Google
(inscription Google, « utiliser mon adresse e-mail actuelle »).

| Repère | Rôle | Exemple | Connexion |
|---|---|---|---|
| **SA** | Super admin (toi) | `nassim@atlaslearning.ae` | `/staff/login` (lien par e-mail) |
| **IT** | Admin IT de l'école de test | Gmail n° 1 | Google |
| **DIR** | Direction (facultatif) | Gmail n° 2 | Google |
| **PROF** | Enseignant | Gmail n° 3 | Google |
| **EL1**, **EL2** | Élèves | Gmail n° 4 et 5 | Google, sur téléphone de préférence |
| **PAR** | Parent | n'importe quelle boîte que tu lis | lien par e-mail |

### Obtenir ces comptes : une « école de test » Google (recommandé)

Des comptes Google grand public (Gmail, ou alias transformés en comptes Google) se heurtent vite à
la vérification par téléphone, et ne ressemblent pas à une école : le jeton de Google ne porte pas le
domaine (`hd`) et aucun administrateur ne gère les comptes. La bonne méthode : **Cloud Identity Free**,
gratuit jusqu'à 50 comptes, sur un **domaine de test séparé** qui joue l'école cliente.

1. Acheter un domaine de test chez IONOS (quelques euros par an), par exemple `atlas-demo-school.com`.
   Rien ne change sur `atlaslearning.ae` ni sur la messagerie Zoho.
2. S'inscrire à Cloud Identity Free (`workspace.google.com/gcpidentity/signup`, édition « Free ») avec
   le compte administrateur `admin@atlas-demo-school.com`.
3. Prouver le domaine à Google : un enregistrement **TXT** que Google affiche, à ajouter chez IONOS sur
   `atlas-demo-school.com`. Aucun enregistrement MX n'est nécessaire (pas de messagerie sur ce domaine).
4. Dans `admin.google.com` → Utilisateurs → Ajouter : `test-it@`, `test-dir@`, `test-prof@`, `test-el1@`,
   `test-el2@` (domaine de test), avec un mot de passe provisoire. Aucun téléphone n'est demandé.
   Facultatif : deux unités organisationnelles « Staff » et « Students », comme dans une vraie école.
5. Le parent n'a pas besoin de compte Google : un alias Zoho `test-parent@atlaslearning.ae` suffit
   (il reçoit un lien de connexion par e-mail).
6. Côté Atlas (étape 1 de ce guide) : l'organisation de test prend le domaine `atlas-demo-school.com`,
   prouvé par son TXT (Domains dans la console ou dans l'écran IT). Ce domaine prouvé permet ensuite de
   tester les réglages de connexion d'une vraie école : Google lié au domaine (`hd`), création des comptes
   du personnel à la première connexion, et plus tard le SSO SAML (application SAML personnalisée dans
   `admin.google.com`, branchée dans IT > Sign-in).

Les comptes du domaine de test n'ont pas de boîte de réception : ce n'est pas gênant, ils servent
seulement à se connecter avec « Continue with Google ».

### Navigateurs

Une session par navigateur : deux rôles dans le même navigateur se déconnectent l'un l'autre. Utilise
**un profil Chrome par rôle** (icône de profil → Ajouter → Continuer sans compte), et le téléphone pour
un élève. Les fenêtres privées de Chrome partagent toutes une même session : elles ne comptent que pour un rôle.

### Avant de commencer

- [ ] Le dernier `main` est déployé (copie vers la VM puis `deploy.sh`, voir `23-mise-en-production.md`).
- [ ] `https://app.atlaslearning.ae/api/health` répond `{"status":"ok", …}`.

---

## 1. Super admin — contenus et école de test

**Qui : SA** · **Où : `/ops/banks`, `/super/ai`, `/console`**

1. [ ] `/ops/banks` : chaque matière (sauf l'éducation islamique, en attente) affiche des questions **en mesure**. Les maths au moins doivent l'être pour le check-in.
2. [ ] `/super/ai` : la clé Anthropic est enregistrée et **validée** (nécessaire seulement pour l'assistant et l'import par IA, étape 5).
3. [ ] `/console` → créer une **organisation** « École Test Atlas » (type : pilote).
4. [ ] Dans l'organisation, créer une **école** « Test Academy », pays AE.
5. [ ] Dans l'organisation, attribuer le rôle **it_admin** à l'adresse **IT**.
6. [ ] Dans la fiche de l'école, attribuer **ped_admin** à **DIR** (facultatif).
7. [ ] Fiche de l'école → section « Classes, teachers and students (without a roster) » : elle s'affiche, vide.

Attendu : chaque action affiche une confirmation ; l'historique de la fiche les liste.

---

## 2. Admin IT — classes, enseignant, élèves

**Qui : IT** · **Où : `/login` puis `/it`**

1. [ ] `/login` → « Continue with Google » avec **IT** : arrivée sur l'espace IT (`/it`), menu à gauche avec « Classes ».
2. [ ] `/it/classes` → « New class » : nom `4B`, Grade 4, Maths → « Create the class ». La classe apparaît, pastille « Added by hand ».
3. [ ] « Manage » sur 4B → ajouter l'enseignant **PROF** par son e-mail. Message « Teacher added ».
4. [ ] Ajouter les élèves, une ligne chacun : `adresse-EL1, Prénom1` puis `adresse-EL2, Prénom2` → « Add students ». Les deux prénoms apparaissent.
5. [ ] Import CSV : enregistrer le fichier ci-dessous en `classes.csv`, « Choose a CSV file » → « Check the file » → le résumé annonce 1 classe, 1 enseignant, 1 élève, « Nothing is saved yet » → « Import » → « Import done », la classe `5A` apparaît.

   ```
   class,grade,subject,role,email,first_name
   5A,5,MATH,teacher,ADRESSE-PROF,Prof
   5A,5,MATH,student,ADRESSE-EL1,Prenom1
   ```
6. [ ] Relancer le même fichier : « Check the file » annonce **0 nouvelle classe** (aucun doublon).
7. [ ] Fichier volontairement faux (une ligne avec `role` = `pupil`) : la ligne en erreur est citée, **rien n'est importé**.
8. [ ] `/it/sign-in` : Google et Microsoft apparaissent comme fournisseurs disponibles.
9. [ ] `/it/data` : le journal montre les créations de classes, l'ajout de l'enseignant et des élèves, l'import.
10. [ ] Passer en arabe (menu compte → العربية) : la page « Classes » est entièrement en arabe et de droite à gauche, les adresses restent lisibles.

---

## 3. Enseignant — première séance

**Qui : PROF** · **Où : `/login`**

1. [ ] « Continue with Google » avec **PROF** : arrivée dans l'espace enseignant, sur la classe 4B (sélecteur de classe : 4B et 5A).
2. [ ] « This week » : écran d'accueil sans données encore (premier check-in à lancer), sans erreur.
3. [ ] Lancer un **check-in** de maths : un code à 4 chiffres s'affiche ; « Project » l'affiche en grand.
4. [ ] « My class » → onglet élèves : Prénom1 et Prénom2 sont listés.

---

## 4. Élèves — check-in

**Qui : EL1 (téléphone), EL2 (autre navigateur)** · **Où : `/login`**

1. [ ] « Continue with Google » avec **EL1** : accueil élève avec son prénom.
2. [ ] « Join a class check-in » → saisir le code : les chiffres sont visibles, la première question s'affiche.
3. [ ] Répondre à 5 ou 6 questions : « Answer saved » à chaque réponse, pas de minuteur, progression « Question n of 15 at most ».
4. [ ] Côté **PROF** (écran projeté) : la tuile de l'élève avance en direct, **sans nom** (projection anonyme).
5. [ ] **EL2** rejoint aussi et répond à quelques questions.
6. [ ] **PROF** ferme le check-in : les élèves encore en séance sont prévenus.
7. [ ] Les deux élèves répètent avec l'interface en arabe : questions en arabe, sens de lecture correct, formules lisibles de gauche à droite.

---

## 5. Enseignant — boucle de la semaine

**Qui : PROF**

1. [ ] « This week » : un plan apparaît (groupes et mini-leçons) ou un message clair si deux élèves ne suffisent pas à former un groupe.
2. [ ] « My class » : carte des compétences, mesuré en plein, **estimé hachuré**, aucune couleur rouge pour une lacune.
3. [ ] Fiche d'un élève : diagnostic, onglet Famille → **ajouter le parent** avec l'adresse **PAR**.
4. [ ] « Set homework » : un devoir de 5 questions pour la classe, échéance dans 3 jours.
5. [ ] « Assessments » → nouvelle évaluation avec 2 questions de la banque → l'assigner.
6. [ ] « My exercises » → écrire un exercice (aperçu élève en direct), l'enregistrer.
7. [ ] Assistant d'exercices (si la clé IA est validée et l'IA activée par l'IT dans « Data and compliance ») : demander « 3 exercices sur les fractions équivalentes pour la 4e » → propositions, enregistrement dans « My exercises ».
8. [ ] Si un plan existe : ouvrir un groupe, « Mark as taught », puis « Undo » ; le re-check apparaît puis disparaît.

---

## 6. Élèves — devoir et évaluation

**Qui : EL1**

1. [ ] Accueil élève : « My homework » montre le devoir ; le faire en entier → écran de fin, retour à l'accueil, devoir marqué fait.
2. [ ] L'évaluation de l'enseignant apparaît et se passe ; **aucun score** n'est montré à l'élève.
3. [ ] Côté **PROF** : suivi du devoir (fait / pas fait) et résultats de l'évaluation par question.

---

## 7. Parent

**Qui : PAR**

1. [ ] Un e-mail d'Atlas est arrivé (vérifier les indésirables) ; sinon `/login` → « Parent? Get a login link » avec l'adresse **PAR**.
2. [ ] Le lien ouvre l'espace parent : prénom de l'enfant, ce qu'il travaille, une activité de 5 minutes, **pas de note ni de comparaison**.
3. [ ] Passer en arabe : page lisible de droite à gauche.

---

## 8. Direction (facultatif)

**Qui : DIR** · **Où : `/login`**

1. [ ] « Continue with Google » avec **DIR** : vue d'ensemble de l'école (usage, compétences), **aucun classement d'enseignants**.
2. [ ] « Classes and licences » : 4B et 5A listées.

---

## 9. Contrôles transverses (sur n'importe quel rôle)

1. [ ] Téléphone : élève (check-in et devoir) et parent sont utilisables sans défilement horizontal.
2. [ ] Une adresse inconnue tente « Continue with Google » : message « There is no Atlas account for this sign-in yet », rien n'est créé.
3. [ ] **PROF** tente d'ouvrir `/it/classes` ou `/console` : refus propre, en anglais et en arabe, avec retour à son accueil.
4. [ ] Les e-mails reçus (lien de connexion, parent) arrivent en boîte de réception, expéditeur `no-reply@mail.atlaslearning.ae`.

---

## 10. Nettoyage après les tests

1. [ ] **IT** ou **SA** : archiver les classes de test qui ne servent plus (« Archive the class »).
2. [ ] Si les inscriptions libres ont été ouvertes pour le test individuel : `ATLAS_SIGNUP_OPEN=0` dans `.env` sur la VM, puis `deploy.sh`.
3. [ ] Garder l'organisation de test : elle servira aux démonstrations et aux prochains essais.

---

## Tableau de retours

À copier pour chaque écart (une ligne par écart) :

| Étape | Rôle | Langue | Appareil | Ce que j'ai vu | Ce que j'attendais | Gravité (bloquant / gênant / cosmétique) |
|---|---|---|---|---|---|---|
| 2.5 | IT | EN | Ordinateur | … | … | … |

Envoyer le tableau tel quel : chaque ligne devient une correction.
