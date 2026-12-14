# Scénario du test 5 : contre-vérification ciblée (2026-12-14)

On ne repasse pas tout : seulement ce qui posait problème au test 4 (`17-retours-test-4.md`, repères V1 à V52) et ce qui n'a jamais pu être testé. Ce qui a été validé au test 4 n'est pas repris. Pour chaque ligne : **OK**, **toujours en écart** (avec ce qu'on voit) ou **pas testable**. Le scénario complet reste `13-scenarios-par-persona.md` pour un passage de fond en comble.

## 0. Préparer

```bash
cd ~/atlas-learning && git pull && cd 04_code && make demo-up
```

- Démo neuve à chaque `make demo-up`. Deux onglets = deux comptes.
- Tout se vérifie en **anglais puis en arabe**. Tailles : 1280 px, **730 px** (tablette), **390 px** (téléphone), **zoom 200 %**.

---

## 1. Bloquants du test 4

| # | Persona | Faire | Attendu |
|---|---|---|---|
| V1 | `prof@` | My exercises → exercice « hexagon » (Describe 2-D shapes, Grade 1) → « … » → Set as homework | La compétence arrive **déjà cochée** dans le devoir de 4B. |
| V2 | `eleve01` | Join → taper 1299 → cliquer sur la 4e case → Retour arrière → Retour arrière | La 4e case se vide, puis la 3e. Le curseur est toujours après le chiffre. Flèches ← → passent d'une case à l'autre. |
| V3 | tous | `/login` → premier clic sur « Teacher » (souris, sans attendre) | La ligne s'ouvre au **premier** clic. |
| V4 | `art01` puis `lycee01`, **même onglet** | art01 : Free practice → ✕ → Pause → Sign out ; lycee01 se connecte | lycee01 ne voit **aucune** reprise « You paused… ». art01, revenu, la voit toujours. |
| V5 | `relecteur@` + `linguiste@` | From schools → « Two school buses… » → Bring into measurement ; linguiste valide l'arabe ; relecteur rouvre l'exercice | « More actions » propose **Activate** ; après activation, statut « Active » ; l'exercice peut sortir dans un check-in de 4B. |

## 2. Enseignant (`prof@`, `prof3@`, `prof10@`, `matieres@`)

**Semaine et plan**
- [ ] V8 · Repères : « UAE curriculum: taught in Grade 3 · Term 1 ». La compétence est la même partout (semaine, carte, devoir, direction) ; seule l'année du programme diffère du niveau Atlas.
- [ ] V27 · 10B Chemistry : une marche manquante d'une action passe **juste avant** cette action (« Write electron configurations » avant l'action qui en dépend). 4B : « Understand a unit fraction » avant « Recognize equivalent fractions ».
- [ ] V40 · « Mark as taught » → bandeau « Marked as taught… » sur l'écran du re-check ; « Undo » → bandeau « Undone… ».
- [ ] V49 · Titres : le nombre ne reste jamais seul en fin de ligne (« 4 / students are blocked »), à 730 px aussi.
- [ ] Semaine en arabe : « حلقتان مكتملتان », « طالبان ينقصهما », « 26 طالبًا », « 12 من 18 أسرةً ».

**Groupe et leçon**
- [ ] V6 · Un élève avec une erreur observée peut être hachuré : la légende l'explique (« level still estimated… even after an error »). Un élève mesuré sans erreur dit « Measured on this step: not mastered yet ».
- [ ] V51 · Pas d'espace vide sous la barre du bas une fois en bas de page.
- [ ] V28 · Preuve d'un groupe de 4e : aucune « cause plus en amont » de 5e.
- [ ] V45 · Preuve « 1 of 6 » : Dalil sobre (pas de saut de joie) ; légende du marqueur hachuré « Before ».

**Ma classe**
- [ ] V7 · Onglet Students : « Group n this week » pour **tous** les élèves des 4 groupes du plan.
- [ ] V45 · Dalil présent sur Ma classe, Devoirs, le re-check.

**Devoirs**
- [ ] V10 · « Set homework » : seulement les compétences du **niveau de la classe** ; « Skills from earlier grades, to review (n) » replié ; rien au-dessus.
- [ ] V41 · Bouton grisé : la barre dit ce qui manque (compétence, élèves, date). Échéance passée : message **dans la page**, dans la langue choisie (pas de bulle du navigateur). Lecteur d'écran : le champ date s'appelle « Due date ».
- [ ] V40 · Bandeau après création ; bandeau après annulation.
- [ ] V15 · « Cancel this homework » : dans la fenêtre, **« Keep it » est le bouton principal**, l'annulation est un lien gris foncé.
- [ ] V51 · Pas de lien « ← This week » en haut de la page Devoirs.

**Évaluations**
- [ ] V21 · 11A Physics → New assessment : **aucun** exercice de maths (bus) proposé.
- [ ] V48 · Lecteur d'écran : cases d'exercices et d'élèves nommées, titre nommé.
- [ ] V40 · Bandeau « Assessment assigned » après « Assign ».
- [ ] V15 · « Delete the assessment » : « Keep it » principal.
- [ ] V22 · `phy01` passe l'évaluation en arabe : une question sans arabe affiche « This question is only in English for now ».

**Exercices, formulaire, import, assistant**
- [ ] V47 · Écrire une question puis cliquer « This week » dans l'en-tête : confirmation avant de perdre le brouillon. Après « Save », plus de confirmation.
- [ ] V47 · De l'arabe tapé dans « Question (English) » : remarque sous le champ.
- [ ] V24 · Ouvrir 11A, puis My exercises / Import : l'en-tête montre **11A** ; la matière par défaut de l'import est **Physics** (pas Arabic).
- [ ] V25 · `it@` active l'IA sans clé Atlas → `prof@` ouvre l'assistant : titre « The assistant isn't available yet » (pas « turned off for your school »).
- [ ] V51 · Assistant : classes triées par niveau (KG d'abord). Formulaire : matières triées par nom.

## 3. Élève (`eleve01`, `art01`, `lycee01`, `isl01`, `phy01`)

- [ ] V43 · Onglet A enseignant ferme le check-in pendant que l'élève (onglet B) est sur une question **sans répondre** : l'élève voit « This check-in was closed by your teacher » en **moins de 10 s**.
- [ ] V26 · `isl01` : « Free practice » grisé (infobulle) ; phrase de l'accueil et de la carte propres à une matière sans questions.
- [ ] V42 · Onglet A en anglais, onglet B passe en arabe : l'onglet A **reste en anglais** (même après navigation).
- [ ] V51 · Menu du compte → changer de langue : le menu se **referme**.
- [ ] V51 · `art01` : réponses longues en grand.
- [ ] V49 · `phy01`, 11A en arabe : « 1.5 م » jamais coupé en fin de ligne.
- [ ] V23 · Formules dans une question arabe, **à l'œil** : « (g = 9.8 م/ث²) » se lit « g = 9.8 » de gauche à droite ; « 598 ÷ 23 » idem. Noter si l'ordre paraît faux à un lecteur arabophone.

## 4. Parent (`parent1@`)

- [ ] V19 · `/parent/00000000-0000-0000-0000-000000000000` : titre « Not available with this account » (ou « Page not found »), bouton principal « Back to my home page », **pas** de « Try again » ; en arabe, la phrase est en arabe.
- [ ] V20 · Maths et Science : « Nothing new unlocked » avec une icône **sable** (jamais teal).
- [ ] V51 · Activité de 5 minutes sur téléphone : choix de 44 px de haut.

## 5. Coordinateur (`coord@`)

- [ ] V11 · Titre du tableau : « …grouped on them in this month's plans » + note expliquant la différence avec la classe et la preuve. « Last decision » : « …in November, then in the classes' current plans ».
- [ ] V33 · Mois de novembre : décision « Recorded » datée de **novembre** ; textes « in November » au lieu de « this month ».

## 6. Direction (`admin@`)

- [ ] V38 · Vue d'ensemble : « Students in Maths », « Maths classes » (chiffres de la matière choisie).
- [ ] V39/V46 · Classes et licences : réponse d'Atlas à une demande **mise en avant** (« Atlas replied: … ») ; pastille « Done » bleue.
- [ ] V51 · À 390 px : liste de classes en cartes, **sans** défilement horizontal.
- [ ] V32 · Rapport : « Biggest gains » est une mesure (rien à corriger) — confirmer que la formulation ne promet rien.

## 7. IT (`it@`)

- [ ] V16 · Journal : « Show the latest 200 of N » avec le vrai total.
- [ ] V50 · Basculer le message famille d'Al Noor puis de Riverside : « Saved » apparaît **à côté de l'école changée** ; journal : « Setting changed: monthly message to families · Al Noor Academy ».
- [ ] V51 · Fil d'Ariane : « Al Noor Education · IT administration » (pas « Set-up » partout) ; Personnes : classes triées par niveau (KG2… 10A).

## 8. Linguiste (`linguiste@`)

- [ ] V18 · Question d'anglais (« sun · sock · six ») : contrôle « Not applicable in this subject ».
- [ ] Recherche « school buses » → titre au **vrai total** + « N results for “school buses” » ; Validate → message « Validated… » (pas « Nothing left »).
- [ ] « Validate » grisé sans arabe : la raison est écrite à côté.
- [ ] Relire les accords nouveaux (V34) sur les écrans enseignant et direction.

## 9. Relecteur (`relecteur@`)

- [ ] V36 · « What is sin 90°? » n'est plus en « Failed validation ».
- [ ] V37 · Liste « All » : signalements, puis échecs de validation, … l'arabe en dernier.
- [ ] V44 · Questions au même énoncé : leurs choix sous l'énoncé ; « Show 500 more » ; filtre gardé à l'actualisation (`?source=`).
- [ ] V46 · Pastille « Active » bleue (plus teal).
- [ ] Accepter un signalement sur une question active : « Flag accepted: the question no longer reaches students… ».
- [ ] Leçons : une étape demandée par un enseignant (« Ask Atlas for a lesson ») apparaît **en tête** avec « Requested by 1 class ».

## 10. Super admin (`ops@`)

- [ ] V39 · Console : « Mark as done » demande une réponse (bouton grisé tant qu'elle est vide) ; après envoi, « Reply sent » et la carte reste avec « Show handled requests too ».
- [ ] V51 · Barre latérale à 786 px de haut : la barre de défilement et l'ombre montrent qu'il reste des entrées (pilotes, Arabic review).
- [ ] V51 · Console › école : sélecteurs de matière non tronqués ; « Maths » partout (plus « Mathematics »).
- [ ] V29 · Programmes : note sur les repères des banques de matières.
- [ ] V31 · Rapport de pilote : dates « 2 November 2026 », « this month / this quarter », « 0 roster warnings ».

## 11. Jamais testé jusqu'ici (à faire)

- [ ] Zoom 200 % sur semaine, groupe, élève, parent : rien ne se chevauche.
- [ ] Vrai 730 px (tablette) : en-tête enseignant, file de revue (le clic descend au détail), curriculums.
- [ ] Clavier seul (Tab, Entrée, Échap) : un check-in complet côté enseignant et une séance côté élève.
- [ ] Animations réduites (réglage du système) : ni mouvement ni vibration.
- [ ] **Boucle complète §13** avec 11 élèves de 4B (« Show all 26 students ») : check-in → plan → Mark as taught → re-check → preuve → coordinateur → rapport.
- [ ] **IA réelle** : `ops@` colle la vraie clé → `it@` active → `prof@` importe une photo et demande 3 questions à l'assistant (écrit, dicté).
- [ ] Effacer un élève côté IT après son export : il disparaît partout, l'export contient tout.
- [ ] Session expirée (supprimer `atlas.token`) et API arrêtée : messages clairs.
- [ ] `send_family_update.py --dry-run` → e-mail dans `.demo-outbox` → le parent ouvre le lien.

## Noter un écart

Une ligne par écart dans `07-tests-beta.md` : **repère (V…) · persona · écran (URL) · langue · taille · ce qui se passe · ce qui était attendu**. Classer : bloquant, incohérent, gênant, cosmétique.
