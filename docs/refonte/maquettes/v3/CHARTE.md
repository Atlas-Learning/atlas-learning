# Atlas Learning

La preuve des apprentissages, compétence par compétence.

Cette charte fixe la marque avant le design system complet. Elle est construite depuis le code de l'application (jetons Tailwind, symbole, polices) et depuis l'analyse concurrentielle de décembre 2026. Ce qui est une proposition nouvelle est signalé comme tel.

## Positionnement

Atlas est le plan du lundi de l'enseignant de maths : quoi re-enseigner, à qui, pourquoi, puis la preuve re-mesurée que l'action a débloqué des élèves. L'école achète, l'enseignant utilise, la famille reçoit.

Le marché parle fort. Les plateformes adaptatives promettent des gains chiffrés, des tuteurs IA et des classements. Les tests de référence parlent en scores normés, deux ou trois fois par an. Atlas occupe la place laissée libre entre les deux : une mesure sobre, continue, qui dit ce qu'elle sait et ce qu'elle estime.

Trois traits en découlent :

- **Calme pour les adultes, chaleureux pour les élèves.** Une question par écran, une action pleine. Côté élève, une carte à dégager plutôt que des points à gagner.
- **Probant.** Chaque chiffre porte sa source. Mesuré et estimé ne se confondent jamais.
- **Bilingue par conception.** L'anglais et l'arabe ont le même soin, pas une traduction posée après coup.

## Repères du secteur

Relevé du 13 décembre 2026 sur les pages d'accueil de douze acteurs que les écoles du Golfe voient déjà : concurrents, tests de référence, régulateurs, groupes scolaires. Le détail est dans la planche « PaletteSecteur ». La palette d'Atlas en sort confirmée : aucune valeur ne change.

- **Le navy est la couleur d'institution.** Alef (`#1c2a7b`), GEMS (`#041e42`), Mathletics et Matific en texte. `action` reste navy.
- **Le teal est déjà familier.** Alef (`#20bdb6`), NWEA (`#217b8e`), IXL. Chez Alef c'est une couleur de bouton ; chez Atlas il ne veut dire que « maîtrisé ».
- **Le fond crème est celui de l'évaluation.** GL (`#faf8e9`), NWEA (`#f5eed3`), Renaissance. Le fond sable `ground` parle le même langage.
- **L'accent jaune-orange est courant.** NWEA, GEMS, Matific. `progress` ambre s'y inscrit.
- **À éviter : le violet et le rouge.** Le violet est le code d'Eedi et des produits d'IA. Le rouge et le bordeaux sont pris par GL, Renaissance, CENTURY, la KHDA et Taaleem, et Atlas n'utilise pas de rouge pour une lacune.
- **Un voisin proche : Alef**, navy et teal lui aussi. Ce qui distingue Atlas : le fond chaud, l'ambre, la hachure, et un teal qui n'est jamais un bouton.

Polices. Tout le secteur compose en sans-serif humaniste ou géométrique : Proxima Nova (CENTURY, GL, Renaissance), Gotham (NWEA), Montserrat (Mathletics), Inter (Eedi), Poppins (Taaleem), Encode Sans (GEMS). IBM Plex Sans est de cette famille et possède son pendant arabe : on le garde. Les acteurs de l'évaluation titrent en serif (GL, Renaissance, NWEA) ; une option à valider pour le site et les rapports serait IBM Plex Serif, en titres latins seulement. Elle n'est pas appliquée ici.

## Une seule marque, trois publics

Décidé le 14 décembre 2026 sur les maquettes : l'élève, l'enseignant et le parent voient la même marque. Ce qui change d'un public à l'autre, c'est la dose, pas le langage.

| | Élève | Enseignant, direction, IT | Parent |
| --- | --- | --- | --- |
| Guide | Présent, grand chez les plus jeunes | Présent, une fois par écran, à côté du titre | Présent, à côté du titre |
| Titres | Rubik 700 | Rubik 700 | Rubik 700 |
| Texte courant | IBM Plex Sans | IBM Plex Sans | IBM Plex Sans |
| Bouton principal | À tranche | À tranche | À tranche |
| Fond | Pastel de la famille de la matière | `ground`, cartes blanches | `ground`, cartes blanches |
| Tuiles du kit | La carte, les récompenses | Résultat dans les tableaux, ligne de preuve | État du mois |
| Mouvement et son | Complets | Courts, son coupé par défaut | Courts, son coupé par défaut |

Règles communes :

- **Le guide est toujours détouré**, posé sur le fond de la page. Jamais dans un carré, jamais une scène à fond coloré collée dans une interface adulte.
- **Jamais de texte coloré sur un fond de la même teinte.** Sur une surface pastel, le texte est en `ink`. Seule exception : l'univers élève, où un libellé court peut prendre le ton `-deep` de sa famille sur son `-tint`.
- **Côté adulte, la couleur d'une matière vit dans une pastille** : pictogramme `-deep` sur `-tint`, 32 à 46 px, sur une carte blanche, nom de la matière en `ink`. Pas de bandeau ni de ligne entière en couleur.
- **Un résultat s'écrit en `ink`** (« Unlocked », « Not yet ») ; c'est la tuile voisine qui porte la couleur.
- **Coins ronds partout** : cartes 22 à 24 px, boutons 16 px, pastilles au tiers de leur taille.
- Contrastes vérifiés : `ink` sur blanc 17:1, `ink-muted` sur blanc 7:1 et sur `ground` 6,4:1, pictogramme sur pastille de 5,3:1 à 6:1.

Canevas de référence : « Atlas Learning — Premiers écrans élève », dix écrans.

## Univers élève

### La carte

Atlas est une carte. Chaque matière est un territoire, chaque compétence une **tuile hexagonale**, comme le symbole. L'élève voit son territoire se dégager tuile après tuile. Composants : `HexTile`, planches `CarteEleve`, `MomentDebloque`, `TroisAges`, `Matieres`.

| État | Aspect | Mot pour l'élève |
| --- | --- | --- |
| Maîtrisé, mesuré | Tuile `mastered` pleine | Unlocked |
| Prochaine étape | Tuile `progress` pleine, repère blanc | Next |
| Estimé | Tuile hachurée, dans la couleur de l'état | In the mist |
| Non mesuré | Tuile `unmeasured` | Not explored |

La hachure devient la brume : ce qu'Atlas estime sans l'avoir encore mesuré. Un check-in la dissipe. La règle de mesure et l'image disent la même chose.

### Le guide

Il reprend la silhouette de la tuile : un hexagone navy, deux bras courts, deux jambes, deux yeux blancs qui rappellent les traits du symbole. Il accueille, écoute et encourage, sans jamais pointer du doigt. Planche `Guide`, fichiers du kit V01.

- **Quatorze expressions** : bonjour, joie, fête, fierté, réflexion, concentration, curiosité, surprise, encouragement, « pas encore », écoute, repos, au revoir, neutre.
- **Trois âges** : `young` de la maternelle au Grade 2 (yeux agrandis, coins plus ronds), `middle` du Grade 3 au Grade 8 (aux moments clés), `senior` du Grade 9 au Grade 12 (un emblème sans visage, aucun personnage en séance). `tiny` est le signe de 24 px.
- **Chaque image en quatre versions** : claire ou `night`, gauche-à-droite ou droite-à-gauche. En `night`, un filet bleu clair détache le visage.
- **La loupe** de l'expression « curiosité » explique la brume sur la carte. Elle ne dit jamais si une réponse est juste.
- **À utiliser en `img`**, pas en SVG collé dans la page, pour éviter les identifiants en double.

Il s'appelle **Dalil** (دليل, « le guide » en arabe), nom retenu le 14 décembre 2026 parmi les trois pistes du kit V02.

Le kit V02 ajoute huit poses (`flag`, `holdTile`, `jump`, `present`, `read`, `sit`, `walk`, `welcomeBack`), six poses pour les écrans adultes (`plan`, `proof`, `letter`, `shield`, `report`, `tools`) et quatre expressions du signe 24 px. Un guide discret par écran adulte. Planche `KitV02`.

### Tuiles et scènes

Cinq tuiles à tranche, communes aux deux sens de lecture : débloquée, prochaine, dans la brume, non explorée, débloquée à l'instant. On garde la coche et l'inclinaison des hachures. Trois scènes carrées pour les Grades 3 à 8 : le guide salue sur la prochaine tuile, regarde une estimation à la loupe, fête une compétence mesurée.

### Formes, typographie, couleurs

- Coins `radius-xl`, boutons épais à tranche pleine, fonds pastel pleins, pas de dégradé.
- Titres en **Rubik** (`play-display`, `play-title`, `play-label`) : rond, lisible, et il existe en arabe. Le texte courant reste en IBM Plex Sans, en `body-large` pour les plus jeunes.
- Cinq familles de matières, un pastel chacune : `sky` (maths et technologie), `lilac` (sciences), `rose` (langues), `lime` (sociétés et valeurs), `coral` (arts et corps). Le `-tint` est un fond, le `-deep` un texte. Ces couleurs disent la matière, jamais un état : teal et ambre restent réservés à la maîtrise.

### Trois âges

| Âge | Ce qui change |
| --- | --- |
| Maternelle au Grade 2 | Guide présent, deux grandes réponses, bouton pour réécouter, très peu de texte |
| Grades 3 à 8 | La carte en page d'accueil, quatre réponses, progression en petites tuiles |
| Grades 9 à 12 | Fond `night` en option, aucune mascotte, la question dit à quelle compétence elle compte |

### Face aux apps d'Alef

Regardées le 14 décembre 2026 : l'app élève « Math Pathways », l'espace enseignant et Alef Guardian.

| Chez Alef | Ce qu'Atlas en fait |
| --- | --- |
| Élève : ciel de nuit étoilé, avatar, cartes par domaine avec leur couleur | Repris : planche `AccueilEleveNuit`, fond `night`, cartes par famille de matière |
| Élève : objectif hebdomadaire | Repris, fixé par l'élève lui-même |
| Élève : étoiles, « Earn 3x Stars », classement | Laissé : une seule collection, les tuiles, liées à une mesure |
| Élève et parent : « 161 days overdue » en rouge | Laissé : pas de retard affiché, pas de rouge |
| Enseignant : interface blanche, barre latérale, vignettes illustrées | Le registre institution est déjà là ; les vignettes illustrées des leçons restent à créer |
| Parent : choix de l'enfant, onglets en bas, matières en couleurs | Repris : planche `AppParent` |
| Parent : pourcentages, anneau de score, « nudge » envoyé à l'enfant | Laissé : des tuiles mesurées, le message du mois, une activité de cinq minutes |

### Leçons de Duolingo

Lu sur design.duolingo.com le 14 décembre 2026. Planche : `LeconsDuolingo`.

| Chez Duolingo | Ce qu'Atlas applique |
| --- | --- |
| Une couleur héros, tirée de la mascotte, et une seule couleur d'action pleine | Le navy du guide est la couleur d'action ; le teal est la couleur de la fête |
| Des boutons épais à tranche pleine, sans ombre floue | `action-depth`, `mastered-depth`, `progress-depth` : 4 px sous le bouton, qui s'enfonce à l'appui |
| Jamais de gris, des pastels plutôt que du blanc en fond | Côté élève, les cartes reposent sur le pastel de leur famille |
| Un langage de formes simples, répétées ; ombre en pilule sous les objets | Tout se construit sur l'hexagone ; ombre en pilule sous le guide |
| Des personnages toujours en pose, jamais figés | Le guide a cinq humeurs : bonjour, réflexion, encouragement, fête, repos |
| Une police d'affichage ronde et grasse, peu de tailles | Rubik 700 pour les titres de l'élève |
| Une étape par écran, un retour immédiat en feuille basse | Repris en entraînement ; en check-in de mesure, le retour reste neutre |
| Séries, ligues, cœurs qu'on perd | Laissé : pas de mécanique qui culpabilise un mineur |

Ce qui fait encore l'écart avec ces apps : l'illustration. La liste complète de ce qu'il faut dessiner est dans la section « Brief d'illustration ». Le mouvement et le son existent maintenant en maquette jouable : sections « Mouvement » et « Son », planche `MouvementEtSon`.

### Ce qui récompense, ce qui est interdit

Ce qui récompense : la tuile débloquée, liée à une mesure ; le moment « Tile unlocked », qui relie le résultat à l'effort ou à la leçon ; l'expédition de la classe, collective.

Interdit, pour des mineurs : classement entre élèves, série quotidienne à ne pas rompre, chronomètre, points ou pièces qu'on peut perdre, comparaison avec un camarade, rouge pour une erreur.

À trancher côté produit : `docs/refonte/01-produit.md` dit encore « pas de badges, pas de séries, pas de classement ». Les tuiles sont une forme de collection ; la règle est à réécrire en « une seule collection, les tuiles, liées à une mesure ».

## Voix et contenu

- Le titre d'un écran, d'une diapositive ou d'un rapport est sa conclusion : « 5 of 7 students unlocked », pas « Proof ».
- Toute recommandation porte son « parce que » : la cause, puis la compétence bloquée.
- Des mots, pas des codes : « Missing step », pas « Root cause » ; « 2 this month · 2 this quarter, of 2 », pas « 2 · 2 / 2 ».
- Anglais britannique : practise (verbe), licences, organisation, recognise.
- Arabe : reprendre les termes déjà validés dans l'application, par exemple « ابدأ فحصًا » pour « Launch a check-in ».
- Pas de point d'exclamation, pas de superlatif, pas de promesse de résultat.

Mots sous licence. « Calibré », « validé », « aligné », « certifié », « prédit » ne s'écrivent jamais seuls : on dit validé par quoi, aligné en quoi. Aucun gain chiffré, aucune prédiction d'examen, aucun vocabulaire clinique. La règle complète est dans `01_strategie/Politique-Claims-Mesure.md`.

| À écrire | À éviter |
| --- | --- |
| Start with least common multiple: 9 students are blocked on it | Dashboard |
| Estimated until the next check-in | AI-powered insights |
| Correspondance curriculaire documentée par expert | Aligné sur le programme |
| Modèle validé par simulation, sur cohorte synthétique | Mesure validée |

## Fondations visuelles

### Une couleur, un sens

| Jeton | Sens |
| --- | --- |
| `action` (`brand-600`) | L'action : un seul bouton plein par écran, les liens, l'élément actif |
| `mastered` | Maîtrisé, débloqué. Texte en `mastered-text` sur `mastered-tint` |
| `progress` | Prochaine étape, en cours. Texte en `progress-text` sur `progress-tint` |
| `unmeasured` | Non mesuré, piste des barres |
| `hatch` | Estimé : la hachure se pose sur la couleur de l'état |
| `ground`, `surface`, `line` | Page, surfaces, traits de 1 px |
| `ink`, `ink-muted` | Texte, détail |
| `danger` | Erreurs du système uniquement |

Pas de rouge pour une lacune. L'ambre ne sert jamais à un bouton. Deux états se distinguent par la clarté et par la forme (plein ou hachuré), jamais par la teinte seule.

### La hachure

C'est le signe propre à Atlas. Plein veut dire mesuré, hachuré veut dire estimé, dans la couleur de l'état : teal hachuré pour « maîtrisé, estimé », ambre hachuré pour « prochaine étape, estimée », sable hachuré quand rien n'est connu. Trait `hatch` ou couleur de l'état, incliné à 135°, 2 px tous les 5 px. La légende le dit une fois par écran, jamais sur chaque ligne.

### Typographie

IBM Plex Sans pour le latin, IBM Plex Sans Arabic pour l'arabe, IBM Plex Mono pour le code et les identifiants. Trois niveaux, pas plus : la réponse (`title`, 32 px, 600), les actions (`action-line` ou `subheading`), le détail (`small`, `caption`, en `ink-muted`). L'arabe prend une hauteur de ligne de 1,85 (`body-ar`). `display` (48 px) est une proposition nouvelle, pour les couvertures et les présentations.

### Espacement, rayons, élévation

Pas de 4 px : `space-1` à `space-12`. Boutons et champs en `radius-sm`, cartes en `radius-lg`, pastilles en `radius-pill`. Les surfaces sont plates : blanc et trait `line`. `shadow-card` reste presque invisible, `shadow-lift` est réservé aux menus.

## Logo

Le symbole est un carré `brand-600` aux coins `radius-sm`, portant un hexagone et trois barres en blanc : une compétence, mesurée. Il vient du code et ne se redessine pas. Fichier : `assets/Logos/atlas-mark.svg`.

- Zone de protection : un quart de la hauteur du symbole, sur chaque côté.
- Taille minimale : 20 px.
- Logotype : « Atlas Learning » en IBM Plex Sans 600, à droite du symbole. En arabe, « أطلس للتعلّم » à gauche du symbole.
- Pas de version en dégradé, pas de symbole ambre ou teal, pas d'effet.

Le logotype complet et la version inversée (symbole blanc sur `brand-900`) n'existent pas encore en fichiers : c'est le premier chantier du branding.

## Iconographie

Un seul langage : grille de 24, trait de 2, bouts et angles ronds, aucun aplat, couleur du texte voisin. Composant `Icon`, fichiers dans les groupes d'assets Icons et Subjects.

- **Interface**, dix icônes reprises du code : chevrons, flèche, coche, croix, info, utilisateur, menu, compétence.
- **Matières**, quatorze pictogrammes dessinés au même trait : opérations pour les maths, puce pour l'IA et la technologie, fiole pour les sciences, feuille pour la biologie, molécule pour la chimie, atome pour la physique, pouls pour les sciences de la santé, bulle et lettre pour l'arabe et l'anglais, globe pour les études sociales, croissant pour l'éducation islamique, mallette pour le commerce, palette pour les arts, haltère pour l'éducation physique.
- **Domaines**, à mesure des besoins : équerre pour la géométrie, règle pour la mesure.

Règles. Une matière se reconnaît d'abord à son pictogramme, ensuite à la couleur de sa famille. Une image par matière, toujours la même, jamais deux lettres. Aucune icône ne porte seule une information : un mot l'accompagne. Pas d'émoji, pas d'illustration de personnages. Le croissant de l'éducation islamique est à faire valider par l'expert de la matière.

## Données et preuves

- Barres d'une seule couleur par sens ; libellés complets, jamais tronqués.
- Avant et après : un point pour la mesure, une bande claire pour l'intervalle.
- Cinq lignes, puis « Show all ».
- Aucun classement d'élèves ni d'enseignants. Aucun nom d'élève associé à un résultat sur un écran projeté.
- Chaque chiffre dit son périmètre : « 32 sur le parcours (Grades 2 à 5), dont 13 de Grade 4 ».

## Arabe et sens droite-à-gauche

La mise en page se retourne entièrement. Le nom de marque latin et le bouton « English » restent de gauche à droite. Chiffres occidentaux. Toute phrase nouvelle passe par le linguiste avant diffusion.

## Accessibilité

Texte à 4,5:1 au moins sur son fond (3:1 à partir de 24 px, pour les contours de contrôles et les icônes). Zones cliquables de 44 px. Libellés au-dessus des champs. `mastered` et `progress` ne servent pas au texte courant : on écrit en `mastered-text` et `progress-text`.

## Vers le design system complet

Fait ici : jetons ; règles d'une seule marque ; neuf composants en code ; 165 icônes ; mouvement (sept animations) et 29 sons en code ; le guide, les tuiles, les scènes et les logotypes des kits V01 et V02 ; dix écrans de référence.

Reste à faire, dans l'ordre :

1. Finir les maquettes : tous les rôles, les trois âges, la nuit, l'arabe, avec les images du kit V02.
2. Composants composés en code : barre du haut, barre latérale, tableau, carte de preuve, carte de l'élève.
3. Valider avec de vrais élèves de trois âges ; tester les sons sur tablette et en classe.
4. Chiffrer et produire la voix pour la maternelle au Grade 2.
