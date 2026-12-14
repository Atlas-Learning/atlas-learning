# Mouvement

Le mouvement dit ce qui vient de se passer. Il est court, il ne bloque jamais, et il se coupe avec le réglage « mouvement réduit ». À essayer dans la planche `MouvementEtSon`.

## Durées et courbes

| Nom | Valeur | Usage |
| --- | --- | --- |
| `--motion-fast` | 120 ms | Appui, survol, bascule |
| `--motion-base` | 200 ms | Apparition, changement d'écran |
| `--motion-slow` | 320 ms | Une tuile qui apparaît |
| `--motion-celebrate` | 900 ms | La fête, une seule fois |
| `--ease-standard` | cubic-bezier(.2, 0, 0, 1) | Par défaut |
| `--ease-bounce` | cubic-bezier(.34, 1.56, .64, 1) | Côté élève seulement |
| `--ease-exit` | cubic-bezier(.4, 0, 1, 1) | Ce qui sort |

## Catalogue

| Moment | Classe | Ce qui bouge |
| --- | --- | --- |
| Appui sur un bouton | `at-press` | Le bouton descend de 4 px, sa tranche disparaît |
| Une tuile apparaît | `at-pop` | Elle grandit de 60 % à 100 %, avec rebond |
| Une tuile est débloquée | `at-pop` + `at-confetti` | La brume laisse place au teal, six hexagones s'envolent |
| Le guide réagit | `at-cheer`, `at-blink` | Il saute et penche ; au repos, il cligne toutes les cinq secondes |
| Retour sur une réponse | `at-rise` | La feuille monte de 24 px |
| Progression | `at-fill` | La barre s'allonge en 400 ms |
| Changement d'écran | — | Fondu de 200 ms ; glissement inversé en arabe |
| Chargement | — | Trois tuiles qui apparaissent l'une après l'autre |

## Règles

- Une seule animation de fête par écran, jamais en boucle.
- Rien ne clignote plus de trois fois par seconde.
- Jamais de secousse ni de rouge pour une erreur.
- Registre institution : `--motion-fast` et `--motion-base` seulement, sans rebond ni confettis.
- Mouvement réduit : plus aucune transformation, l'état final s'affiche tout de suite.
