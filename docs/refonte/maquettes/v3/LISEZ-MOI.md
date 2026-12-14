# Atlas Learning · Design system et écrans pour l'équipe technique

Version du 14 décembre 2026. Tout ce qu'il faut pour construire l'interface : les règles, les variables, les composants, les icônes, les images, les sons, et les 121 écrans de référence.

## Par où commencer

1. Ouvrir `ecrans/index.html` : tous les écrans en vignettes, classés par espace. Un clic ouvre l'écran en HTML.
2. Lire `CHARTE.md`, en particulier « Une seule marque, trois publics ».
3. Lire `etats.md` : pour chaque état sans maquette dédiée, le modèle à appliquer, le texte et l'action.
4. Ouvrir `demo.html` (avec une connexion) : Dalil, les tuiles, les 29 sons et les 165 icônes à l'essai.
5. Brancher `tokens.css`, puis `components/bundle.css` et `components/bundle.js`.

## Contenu

| Chemin | Contenu |
| --- | --- |
| `CHARTE.md` | La charte : positionnement, voix, couleurs, typographie, Dalil, règles par public, accessibilité |
| `illustration.md`, `mouvement.md`, `son.md` | Les règles d'usage des images, du mouvement et du son |
| `etats.md` | La table des 70 états restants, écran par écran |
| `tokens.json`, `tokens.css` | Les jetons, en source et en variables CSS |
| `components/` | Composants React 18 sur `window.Atlas`, styles, sept animations, types, un README par composant |
| `icons/` | Les 165 icônes en SVG |
| `kit/V01/`, `kit/V02/` | Toutes les images et tous les sons |
| `ecrans/*.html` | Les 121 écrans en HTML autonome, styles en ligne |
| `ecrans/apercus/*.jpg` | Une image de chaque écran |
| `ecrans/INVENTAIRE.md` | Chaque écran : page du canevas, titre, fichier, taille, type |
| `ecrans/16-ecrans.md` | La liste d'origine des 60 écrans et de leurs états |
| `demo.html` | Page d'essai des icônes, des sons et des images |

## Lire les écrans

- **Le numéro en tête du titre** d'un écran est celui de `16-ecrans.md` (par exemple « 22 · Accueil et carte »).
- **Les écrans sont des maquettes, pas du code à copier.** Les styles sont en ligne pour être lisibles ; dans l'app, ils passent par les jetons et les composants.
- **Les images viennent du kit** (`../kit/...`) : le chemin dit quelle variante est utilisée (clair ou nuit, sens de lecture, âge).
- **Type « page »** : écran fluide, à redimensionner. **Type « fixe »** : tablette 1024 × 768, téléphone 390 × 844, projection 1280 × 720, feuille A4.
- **Tout ce qui est entre crochets** (`[n]`, `[date]`, `[Exercise title]`) est un emplacement : la donnée réelle vient de l'app.
- **Les polices** sont chargées depuis Google Fonts : il faut une connexion pour un rendu fidèle.

## Les règles à ne pas manquer

- **Polices** : IBM Plex Sans (texte), IBM Plex Sans Arabic (arabe), IBM Plex Mono (codes), Rubik (titres, pour tous les publics).
- **Couleurs par rôle** : navy = action, teal = maîtrisé, ambre = prochaine étape, sable = non mesuré, hachure = estimé. Pas de rouge pour un écart ; la couleur `danger` est réservée aux actions irréversibles.
- **Jamais de texte coloré sur un fond de la même teinte.** Côté adulte, la couleur d'une matière vit dans une pastille.
- **Le guide s'appelle Dalil.** Toujours détouré, un seul par écran adulte ; au lycée, pas de personnage.
- **En mesure, jamais de juste ou faux** : « Answer saved ». Le retour immédiat (teal ou ambre) est réservé à l'entraînement libre.
- **Aucun nom d'élève** sur un écran projeté ni sur une feuille imprimée.
- **Son** : `Atlas.sound.play('unlock')`. Activé côté élève avec un bouton muet visible ; coupé par défaut côté adulte et en projection.
- **Mouvement réduit** : les animations se coupent avec `prefers-reduced-motion`.
- **Arabe** : mise en page inversée, Dalil en version `rtl`, chiffres occidentaux dans les maquettes.
- **Cibles tactiles** de 44 px au moins ; contrastes de texte de 4,5:1 au moins.

## Ce qui est vérifié, ce qui ne l'est pas

- **Vérifié** : les 121 écrans s'affichent sans erreur, sans image manquante et sans débordement, aux tailles indiquées dans l'inventaire.
- **Non vérifié contre le code** : les écrans suivent `16-ecrans.md`, pas une lecture du front. Là où l'app fait autrement, l'app fait foi ou la maquette est à corriger.
- **Textes** : l'anglais des écrans et des e-mails est une proposition. L'arabe des six écrans arabes n'a pas été relu par un linguiste, sauf « ابدأ فحصًا ».
- **Données** : seules celles de la Classe 4B viennent de la démo. Le reste est fictif ou entre crochets.
- **Les écrans internes Atlas (43 à 60)** sont les plus schématiques : ils posent la structure, pas le détail métier.

## Ce que ce dossier n'est pas

- **Pas une bibliothèque de composants complète** : la barre du haut, la barre latérale, le tableau, la carte de preuve et la carte de l'élève existent en maquette, pas en composant.
- **Les aperçus `components/<Nom>/preview.html` ne s'ouvrent pas seuls** : utiliser `demo.html` et les README.
- **Dans `bundle.js`, seule la version standard des sons est embarquée.** La version discrète et les vibrations sont dans `kit/V02/Sound/`.
- **Les animations de Dalil et des tuiles** sont dans `kit/V02/A6` et `kit/V02/B3`, pas encore branchées.
- **La voix** pour la maternelle au Grade 2 n'est pas produite : voir `kit/V02/Voix.md`.

## Liens

- Charte en ligne : https://claude.ai/artifact/NqhHquNhMGExKj7tt58yZP
- Canevas des écrans : https://claude.ai/artifact/1eg7MMpza1MqSQ8MicJczd
