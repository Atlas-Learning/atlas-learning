# Retours du test 5 (Claude in Chrome, 2026-12-14)

Contre-vérification ciblée (`18-scenario-test-5.md`) : 5 bloquants revus, une quarantaine de points du test 4, plus les défauts relevés en passant. Chaque retour : corrigé, expliqué (comportement voulu) ou à confirmer à la main (`07-tests-beta.md`).

**Cause commune de plusieurs échecs.** `make demo-up` lance le front en mode développement (`next dev`), où React joue chaque effet deux fois. Trois écrans lisaient un état « une seule fois » dans un effet et le perdaient au second passage : le bandeau de confirmation (V40), la compétence pré-cochée en double (V1) et la matière par défaut de l'import (V24). Les trois sont maintenant écrits pour supporter ce double passage, et vérifiés en mode développement.

## Bloquants

| # | Retour | Suite |
|---|---|---|
| V1 | La compétence arrive cochée, mais en double (2 puces, compteur « earlier grades » 34 → 36) | **Corrigé.** La compétence hors niveau n'est ajoutée qu'une fois, même si l'effet tourne deux fois. |
| V2 | Retour arrière et flèches dans le code | Passe. La saisie automatique de Chrome sur les cases est coupée (`one-time-code`, nom propre à chaque case). |
| V3 | Premier clic sur « Teacher » | Passe. |
| V4 | Pause d'un élève visible chez un autre | Passe. |
| V5 | « Two school buses » introuvable (28 réponses sur 30) | **Corrigé (démo).** L'exercice reçoit 24 réponses de sortie et 14 réponses d'évaluation : il dépasse le seuil de 30 et arrive dans « From schools » sur une démo neuve. |

## Échecs du test 5

| # | Retour | Suite |
|---|---|---|
| V40 | Aucun bandeau après Mark as taught, Undo, devoir créé ou annulé, Assign | **Corrigé.** Voir la cause commune : en mode développement, le second passage de l'effet effaçait le bandeau. Le bandeau n'est plus effacé qu'au changement de page. Vérifié en `next dev` et en build de production. |
| V27 | « Understand a unit fraction » hors du plan, à égalité avec le 4e groupe | **Corrigé.** À taille égale, la racine la plus en amont du graphe (le moins de prérequis) passe d'abord, au lieu de l'ordre alphabétique des codes. Testé (`test_tie_keeps_the_most_upstream_root`). |
| V24 | Import : « Arabic » par défaut en 11A ; l'exercice de maths visible en 11A | **Corrigé.** Matière de la dernière classe ouverte (voir la cause commune). « Mes exercices » a maintenant un onglet par matière, celle de la dernière classe d'abord : l'exercice de maths n'apparaît plus avec la physique. |
| V22 | Questions de banque en anglais sans mention, en séance arabe | **Corrigé.** La séance (check-in, entraînement, devoir) dit « Cette question n'est qu'en anglais pour l'instant » et affiche l'énoncé de gauche à droite, comme les évaluations. |
| V23 | « (g = 9.8 » lu « (9.8 g = » | **Non reproduit.** La position des caractères mesurée dans le navigateur donne « ( g = 9.8 ) » dans le bon ordre, la parenthèse ouvrante à droite (normal en arabe). Probablement une lecture du texte par l'outil. **À confirmer à l'œil.** |
| V45 | Pas de Dalil sur le re-check | **Non reproduit.** Dalil est présent sur la page du re-check (capture à 1028 px). Probablement une page restée en cache. |
| V51 | Espace vide sous la barre du bas (48 px groupe, 370 px devoir) | **Corrigé (devoir).** Les cases invisibles de la liste de compétences débordaient de la zone qui défile et allongeaient la page ; la zone les contient maintenant (même correction pour l'évaluation et la file de revue). La barre du groupe est bien collée en bas à 1028 px ; sous 640 px elle n'est plus collante et la marge de page normale reste dessous. |
| V29 | Pas de note sur les repères des banques dans les programmes | **Corrigé.** La note reste affichée quand un programme est ouvert. |
| V18 | « Not applicable » en physique et santé, mais « Passed » sur une autre question de santé ; « 6 of 6 passed » | **Corrigé.** La matière vient de la compétence quand la provenance de la question ne la porte pas (même règle pour le contrôle et pour la validation). Un contrôle non applicable ne compte plus dans « n sur m ». |
| V25 | Aucun assistant IA visible côté enseignant | **Expliqué.** Sans clé IA valide sur `/super/ai`, le lien vers l'assistant est masqué (seul l'import de fichiers reste). L'écran `/teacher/assistant` ouvert par l'adresse dit pourquoi. À tester avec une vraie clé. |

## Autres défauts

| Retour | Suite |
|---|---|
| Département : « in in November 2026's plans », titre « Decision for this month » sur un mois passé | **Corrigé.** « in the November 2026 plans », « Decision for November 2026 », « Actions taken in November 2026 ». |
| Fil d'Ariane IT : « Set-up » sur la page Set-up | **Corrigé.** « IT administration ». |
| Tableaux coupés (leçons, écoles et pilotes, critères) | **Corrigé.** Pastilles de statut sur deux lignes au besoin, colonne d'actions empilée, tableau moins large ; critères du pilote sur deux lignes, champ « Offer » sur toute la largeur. La colonne « Last active » (IT) est entière à 1028 px. |
| Arabe : « 22.5 » séparé de « كغ/م² », « ÷ » seul en fin de ligne | **Corrigé.** Un nombre et son unité, et un signe d'opération et ce qui le suit, ne se séparent plus. |
| Arabe : noms de classes non traduits (« 10B Chemistry ») | **Expliqué.** Le nom d'une classe vient de l'annuaire de l'école (SSO / roster), comme un prénom : Atlas ne le traduit pas. |
| Mariam dans G2 et G4 n'affiche qu'un groupe | **Corrigé.** Une pastille par groupe. |
| Direction : « Find a common denominator » 0 % contre 22 % dans « Biggest gains » | **Corrigé (texte).** Les deux chiffres ne mesurent pas la même chose : l'accueil compte les élèves qui maîtrisent ; les gains comptent les bonnes réponses sur chaque période. La note sous le tableau le disait mal, elle le dit maintenant. |
| « Confirm » pour quitter un brouillon ; légende « wrong answers / questions » | **Corrigé.** « Leave » / « Stay on the page » ; légende : « le chiffre donne les mauvaises réponses sur les questions posées (2/3 : 2 fausses sur 3) ». |
| Pages 404 de la direction et du parent différentes | **Corrigé en partie.** Un identifiant inconnu dans l'app garde la navigation (encadré dans la page), une adresse inconnue a sa page plein écran ; les deux ont maintenant la même image et le même titre. |
| Super admin et banques : « AI and Technology » après Health | **Corrigé.** Maths d'abord, puis l'ordre alphabétique du nom. |
| Linguiste : recherche sans résultat → « Nothing left to validate » | **Corrigé.** « No result for “…” », avec une piste. |
| Linguiste : « Validated » hors de vue | **Corrigé.** Le message reste collé en haut de l'écran pendant le défilement. |
| Mini-leçons : pastille coupée, colonne d'action coupée ; « Requested by » en ambre | **Corrigé.** Voir tableaux ; la pastille de demande passe en bleu marine (l'ambre est réservé à la prochaine étape). |
| File de revue : « Selected » écrase le titre | **Corrigé.** Dans une colonne étroite, la pastille passe sous le titre. |
| Déconnexion élève : « Your answers so far are saved » sur la page Join | **Corrigé.** Ce texte ne s'affiche que quand une question est à l'écran ; ailleurs, « Sign out? ». |
| Accueil élève : « Continue where I stopped » sur deux lignes ; Dalil cache la tuile « Next » ; boutons différents selon l'âge et la langue | **Corrigé.** Bouton sur une ligne ; Dalil se tient au pied de la tuile, sous son repère ; « Join » et « Free practice » l'un sous l'autre pour tous. |
| Banques : 4e carte de chiffres seule sur une ligne | **Corrigé.** Les quatre tiennent sur une ligne à 1028 px. |
| V39 : la demande disparaît de la liste après la réponse | **Expliqué.** La demande traitée quitte la liste des demandes ouvertes ; le message « Reply sent » reste, et « Show handled requests too » la montre. |
| V50 : la phrase du journal n'apparaît qu'après rechargement | **Corrigé.** Le journal se recharge après chaque bascule. |
| V51 : 4B et 10A sans matière dans le nom | **Expliqué.** Même cause que les noms de classes : le nom vient de l'école. La matière est dans la pastille à côté. |
