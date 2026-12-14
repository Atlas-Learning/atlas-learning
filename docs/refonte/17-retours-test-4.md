# Retours du test 4 (Claude in Chrome, 2026-12-14)

Trois passes sur la refonte v3 avec la version 3 de `13-scenarios-par-persona.md` : 95 écarts, dont 5 bloquants. Chaque retour : corrigé, expliqué (comportement voulu) ou à confirmer à la main (`07-tests-beta.md`).

## Bloquants

| # | Retour | Suite |
|---|---|---|
| V1 | Exercice > « Set as homework » : la compétence (Describe 2-D shapes, Grade 1) n'arrive pas cochée | **Corrigé.** Une compétence hors du niveau de la classe est ajoutée et cochée (`/competencies?all_grades=true`). |
| V2 | Cases du code : clic dans une case remplie, retour arrière sans effet | **Corrigé.** Retour arrière et Suppr gérés par la page (efface la case, ou la précédente) ; curseur toujours en fin de case ; flèches gauche / droite. |
| V3 | Premier clic perdu sur la page de connexion | **Non reproduit** (Playwright : le premier clic en coordonnées ouvre la ligne). Probablement le premier clic qui donne le focus à la fenêtre de l'outil. **À confirmer à la main.** |
| V4 | Tablette partagée : la pause d'`art01` apparaît chez `lycee01` | **Corrigé.** La séance en pause est rangée par élève ; l'ancienne clé commune est effacée à la déconnexion. |
| V5 | Exercice d'école : après la validation de l'arabe, le relecteur n'a que « Reject » | **Corrigé.** Le relecteur peut activer un exercice d'école dont l'arabe est validé (l'enseignant l'a écrit, le relecteur l'a mis en revue, le linguiste a validé : quatre yeux respectés). Les autres activations restent au super admin. Testé. |

## Incohérences

| # | Retour | Suite |
|---|---|---|
| V6 | Groupe : hachure inversée par rapport aux textes | **Corrigé (texte).** La hachure suit la mesure du niveau sur l'étape (API) ; le texte dit maintenant « Measured on this step: not mastered yet » quand c'est mesuré, et une légende explique qu'un nom peut rester hachuré après une erreur (trop peu de réponses). |
| V7 | « In a group » seulement pour le groupe 1 | **Corrigé.** « Group n this week » pour les membres de tous les groupes du plan. |
| V8 | Même compétence en Grade 3 / 4 / 5 selon l'écran | **Corrigé (libellé).** Le repère dit « UAE curriculum: taught in Grade 3, Term 1 » : c'est l'année du programme émirien, distincte du niveau Atlas (Grade 4). |
| V9 | Priorité Grade 5 en 4B | **Expliqué.** Même cause que V8 : la compétence est de niveau Atlas 4, le programme émirien l'enseigne en 5e. |
| V10 | Devoir : compétences de 2e et 3e | **Corrigé.** Niveau de la classe d'abord ; les niveaux précédents repliés sous « Skills from earlier grades, to review » ; rien au-dessus. |
| V11 | Département : 6 bloqués contre « 6 of 6 unlocked », 9 contre 8, « 29 → 6 » contre 13 | **Corrigé (libellés) + expliqué.** Le tableau additionne les plans du mois (le dit dans son titre et une note) ; une classe montre son plan actuel ; une preuve montre l'après-leçon. L'effet d'une décision compare le mois de la décision aux plans actuels. |
| V12 | `coord@` ouvre la semaine 4B | **Expliqué.** Lecture seule voulue (décision Q19) ; la carte des accès du scénario est corrigée. |
| V13 | « 26 % correct » et colonne « Correct » | **Expliqué.** Taux de réussite vu par l'enseignant seulement (devoirs, F3) : ni note pour l'élève ni classement. |
| V14 | Groupe : « Unlocks per student » 1.21 contre 0.38 | **Expliqué.** Résultat par école, autorisé ; seuil d'anonymat refusé par la décision D3 (test 3). |
| V15 | Dialogues de suppression : l'action est le bouton principal | **Corrigé.** Pour une action irréversible, « Keep it » est le bouton principal, l'action passe en lien gris foncé (tous les dialogues « danger »). |
| V16 | IT : « Show all 200 » pour 15 413 entrées | **Corrigé.** « Show the latest 200 of 15,413 ». |
| V17 | Linguiste : « Validate » principal sur chaque carte | **Expliqué.** Seule la première carte a le bouton plein ; les autres sont secondaires (contour bleu avec tranche, proches visuellement). |
| V18 | Linguiste : « No leftover English words : Passed » sur des questions d'anglais | **Corrigé.** « Not applicable in this subject » quand le contrôle ne s'applique pas. |
| V19 | `/parent/<id inconnu>` : « Something's not right », « Try again », phrase anglaise en arabe | **Corrigé.** La page d'erreur reconnaît un refus ou une page introuvable : titre adapté, « Back to my home page » en bouton principal, phrase dans la langue courante. |
| V20 | Parent : icône teal pour « Nothing new unlocked » en maths | **Corrigé.** Sable quand rien n'est débloqué ce mois. |
| V21 | Évaluation de physique : l'exercice de maths des bus proposé | **Corrigé.** Seulement les exercices de la matière de la classe. |
| V22 | Évaluation en arabe : Q1 en anglais sans mention | **Corrigé.** « This question is only in English for now. » |
| V23 | Formules à l'envers (« 9.8 = g », « 23 ÷ 598 ») | **Vérifié, non reproduit.** Mesure de la position des caractères dans Chromium : « g = 9.8 » et « 598 ÷ 23 » restent de gauche à droite dans la phrase arabe (parenthèses miroir, normal). Une lecture caractère par caractère de droite à gauche donne l'impression d'une inversion. **À confirmer à l'œil par le linguiste.** |
| V24 | En-tête « Class 10B » après 11A ; import par défaut en arabe | **Corrigé.** Hors d'une page de classe, la dernière classe ouverte ; l'import prend sa matière. |
| V25 | Assistant : « turned off for your school » alors que l'IT l'a activé (pas de clé) | **Corrigé.** « The assistant isn't available yet » quand c'est la clé qui manque. |
| V26 | `isl01` : « Free practice » et phrases sans objet | **Corrigé.** Entraînement grisé avec la raison ; phrases propres à une matière sans questions. |
| V27 | 10B : la marche manquante de l'action 1 en 4e position | **Corrigé.** Un prérequis retenu passe juste avant l'action qui en dépend. Testé. |
| V28 | Preuve : « cause plus en amont » de Grade 5 pour une étape de Grade 4 | **Corrigé.** Jamais d'un niveau supérieur. |
| V29 | Programmes : seulement les maths alors que les autres matières montrent « UAE curriculum » | **Expliqué + note.** Les repères des autres matières viennent des banques alignées sur le dataset GCC ; la page le dit. |
| V30 | Banque d'arabe : « 529 In measurement » sans relecture ni contrôle IA | **Expliqué.** La démo met les banques en mesure directement ; en usage réel, les 4 étapes s'appliquent. |
| V31 | Rapport de pilote : dates brutes, MAU/QAU, « warning(s) » | **Corrigé.** Dates lisibles, « this month / this quarter », pluriel juste, « By grade (main subject of each school) ». |
| V32 | Rapport : « Biggest gains » en pourcentages | **Expliqué.** Mesures réelles de l'école, pas une promesse de gain (invariant 10). |
| V33 | Décision de novembre « Recorded · 14 Dec » ; « this month » sur novembre | **Corrigé.** La décision de démo est datée de novembre ; sur un mois passé, « this month » devient « in November ». |
| V34 | Accords arabes : « طالبان ينقصهم », « 2 حلقات », « 12/18 أسرة » | **Corrigé.** Duel du verbe, « حلقتان مكتملتان », accusatif « أسرةً، مهارةً… » de 11 à 99. **À relire par le linguiste.** |
| V35 | Relecteur : exercice activé introuvable, « 0 responses » | **Corrigé (V5)** ; « Starting difficulty from N class answers ». |
| V36 | « What is sin 90°? » active mais « Failed validation » | **Corrigé.** Faux positif : « sin, cos, log, kg… » ne sont plus des mots anglais oubliés. |
| V37 | « Arabic to validate » avant « Failed validation » | **Corrigé.** Liste triée par urgence côté écran aussi. |
| V38 | Direction : « 57 Students » contre « 201 students » | **Corrigé.** « Students in Maths », « Maths classes » : chiffres de la matière choisie. |
| V39 | Console : réponse facultative, carte qui disparaît, plus de lien « Show handled » | **Corrigé.** Réponse obligatoire (refusée vide par l'API), message « Reply sent », la carte reste. |

## Gênant et cosmétique (sélection)

| # | Retour | Suite |
|---|---|---|
| V40 | Aucun bandeau après « Mark as taught », « Undo », devoir créé / annulé, évaluation assignée | **Corrigé.** Le bandeau passe par le stockage de l'onglet (l'adresse réécrite se perdait avec le routeur). |
| V41 | « Set the homework » grisé sans raison ; date refusée par une bulle du navigateur | **Corrigé.** Ce qui manque est écrit dans la barre ; échéance passée signalée dans la page ; champ date nommé. |
| V42 | Langue qui passe d'un onglet à l'autre | **Corrigé.** La langue suit l'onglet ; un onglet neuf reprend la dernière choisie. |
| V43 | Élève pas prévenu de la fermeture tant qu'il n'envoie pas | **Corrigé.** La page interroge l'état de la séance (`/sessions/{id}/status`, testé) : message en moins de 10 s. |
| V44 | File de revue : lignes identiques, coupée à 500, filtre perdu | **Corrigé.** Choix affichés sous l'énoncé, « Show 500 more », filtre dans l'adresse ; libellé de compétence. |
| V45 | Dalil absent (re-check, Ma classe, Devoirs, Classes) ; Dalil qui saute pour 1 sur 6 | **Corrigé.** Ajouté ; fête seulement si au moins la moitié des re-mesurés débloquent. |
| V46 | Teal et ambre hors maîtrise (« Active », « Passed », « Published ») | **Corrigé** pour les pastilles d'état (bleu). Le bandeau d'information ambre du design system est **expliqué** (choix de la charte). |
| V47 | Brouillon perdu par un lien de l'en-tête ; arabe dans le champ anglais | **Corrigé.** Confirmation avant de quitter ; remarque sous le champ. |
| V48 | Cases et champs sans nom (évaluation, devoir) | **Corrigé.** Noms accessibles. |
| V49 | « 1.5 م » coupé ; nombre seul en fin de titre | **Corrigé.** Espace insécable avant les unités arabes et entre un nombre et le mot suivant. |
| V50 | Journal : « School settings changed » sans détail ; « Saved » sous la mauvaise école | **Corrigé.** « Setting changed: monthly message to families · Riverside » ; « Saved » à côté du réglage. |
| V51 | Divers | **Corrigé** : « Why this step? », « Scheduled » en double, lien retour sur Devoirs, titre d'onglet de la 404, fil d'Ariane IT, tri des classes par niveau (IT, assistant), tri des matières par nom, « Maths » partout, sélecteurs non tronqués, menu du compte fermé au changement de langue, réponses plus grandes chez les jeunes, choix de l'activité famille à 44 px, barre latérale qui signale son défilement, barre collante sans vide dessous, phrase de fermeture à 0 réponse. |
| V52 | Translittérations (ʿ, ʾ) en police de repli ; repère 8A sans trimestre ; nom de classe « KG2 Arts » en anglais | **Expliqué.** Glyphes absents de la police ; donnée du dataset ; nom donné par l'école. |

## À faire par une personne

Voir `07-tests-beta.md`, section « Retours du test 4 ».
