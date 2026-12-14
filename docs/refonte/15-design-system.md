# 15 — Design system

Le design system Atlas (kit V02, livré le 2026-12-14) est branché dans `04_code/web/`. Ce document dit où il vit, comment s'en servir, et ce qui reste à faire. La liste des écrans à redessiner est dans `16-ecrans.md`.

**Maquettes v3 (2026-12-14)** : les 121 écrans de `maquettes/v3/` sont appliqués. Une seule marque pour trois publics : titres en Rubik 700 et boutons à tranche pour tous, cartes blanches à coins de 24 px, Dalil une fois par écran adulte. Ce qui est fait et ce qui reste à trancher : `17-maquettes-v3-ecarts.md`. Les sections ci-dessous décrivent le socle ; là où elles disent « Rubik réservé à l'élève » ou « aucun écran ne montre le guide », la charte v3 (`maquettes/v3/CHARTE.md`) fait foi.

Les jetons du kit ont les mêmes valeurs que ceux de l'app : `tokens.json` devient la source unique, et le kit apporte ce qui manquait (univers élève, icônes, tuiles, illustrations, son, mouvement). Les écrans gardent leur mise en page ; les nouvelles maquettes viendront les redessiner un par un.

## Où il vit

| Quoi | Où | Rôle |
|---|---|---|
| Jetons | `web/design-system/tokens.json` | Source unique : couleurs, textes, espacements, rayons, ombres. |
| Variables CSS | `web/design-system/tokens.css` | Généré depuis `tokens.json`, chargé par `app/layout.tsx`. Ne pas éditer à la main. |
| Tailwind | `web/tailwind.config.ts` | Lit `tokens.json`. Aucun hex écrit à la main. |
| Mouvement | `web/app/globals.css` | Durées, courbes, classes `at-press`, `at-pop`, `at-rise`, `at-cheer`, `at-fill`, `at-confetti`, `at-blink`. |
| Composants de base | `web/components/ui.tsx` | Boutons, pastilles, onglets, interrupteur, légende, en-tête de page. |
| Composants du kit | `web/components/ds/` | `Icon` (165 icônes), `HexTile`, `subjects.ts` (matière → famille de couleur, chemins d'images). |
| Images, sons | `web/public/kit/` | Guide, tuiles, territoires, scènes, états vides, logotypes, avatars, vignettes, motifs, animations Lottie, 29 sons (deux niveaux). |
| Son, vibration | `web/lib/sound.ts`, `components/ds/SoundControl.tsx` | Règles du kit tenues dans le code. |
| Animations | `web/components/ds/KitLottie.tsx` | Lecteur Lottie, pose finale en mouvement réduit. |
| Notices du kit | `web/design-system/kit-V01.md`, `kit-V02.md` | Règles d'intégration des images, du mouvement et du son. |
| Page de référence | `/design-system` | Tout ce qui est branché, en EN et en AR, en clair et en nuit. |

Pour mettre à jour le design system : remplacer `tokens.json` et `tokens.css` par la nouvelle livraison, puis `npm run build`. Tailwind suit.

## Règles de couleur

Une couleur, un sens. Dans un nouvel écran, utiliser les noms sémantiques plutôt que les échelles.

| Sens | Classes Tailwind | Jeton |
|---|---|---|
| L'action : un seul bouton plein par écran, liens, élément actif | `bg-action`, `text-action`, `bg-action-tint` | `action` |
| Maîtrisé, débloqué | `bg-mastered`, `text-mastered-text`, `bg-mastered-tint` | `mastered` |
| Prochaine étape, en cours (jamais un bouton) | `bg-progress`, `text-progress-text`, `bg-progress-tint` | `progress` |
| Non mesuré | `bg-unmeasured` | `unmeasured` |
| Estimé : hachure posée sur la couleur de l'état | `hatch-sand`, `hatch-teal`, `hatch-amber` | `hatch` |
| Fond de page, surface, texte, détail, trait | `bg-ground`, `bg-surface`, `text-ink`, `text-ink-muted`, `border-line` | |
| Erreur du système uniquement, jamais une lacune | `text-danger` | `danger` |
| Action irréversible (supprimer, annuler, effacer) : gris foncé, pas de rouge (décision du 2026-12-14) | `Button variant="danger"` / `"danger-text"` | `sand-700` / `ink` |

Univers élève : cinq familles de matières, chacune avec un pastel (`-tint`, fond) et un ton profond (`-deep`, texte et pictogramme). Ces couleurs disent la matière, jamais un état.

| Famille | Classes | Matières |
|---|---|---|
| Maths et technologie | `bg-sky-tint`, `text-sky-deep` | MATH, ICT |
| Sciences | `bg-lilac-tint`, `text-lilac-deep` | SCI, BIO, CHE, PHY, HSC |
| Langues | `bg-rose-tint`, `text-rose-deep` | ARA, ENG |
| Sociétés et valeurs | `bg-lime-tint`, `text-lime-deep` | SOC, ISL, BUS |
| Arts et corps | `bg-coral-tint`, `text-coral-deep` | ART, PE |

`subjectStyle(code)` de `components/ds/subjects.ts` donne la famille et le pictogramme d'une matière. `bg-night` est le fond sombre optionnel du lycée et de la projection.

## Texte

IBM Plex Sans et IBM Plex Sans Arabic partout. Rubik (`font-display`) est réservé aux titres de l'univers élève. IBM Plex Mono (`font-mono`) pour les codes.

Styles nommés : `text-display` (48), `text-title` (32), `text-heading` (22), `text-subheading` (17), `text-action-line` (16), `text-body-large` (18), `text-body` (15), `text-small` (14), `text-caption` (13), et pour l'élève `font-display text-play-display` (40), `text-play-title` (28), `text-play-label` (18). Chaque classe pose la taille, l'interligne et la graisse.

## Composants

- **Bouton** (`Button`) : `primary` une seule fois par écran, `secondary` pour l'action d'à côté, `text` pour les actions rares. Désactivé en gris, jamais en bleu pâle. Libellé qui commence par un verbe, 44 px de haut au moins.
- **Bouton de l'univers élève** : tranche pleine de 4 px sans flou, qui s'enfonce à l'appui : `at-press shadow-depth-action` (ou `-mastered`, `-progress`).
- **Pastille d'état** (`MasteryPill`) : le texte dit toujours l'état, la couleur ne le porte jamais seule. `estimated` pose la hachure.
- **Onglets** (`Tabs`) : trois ou quatre au plus, un seul actif.
- **Interrupteur** (`Toggle`) : pour un réglage qui s'applique tout de suite.
- **Icône** (`Icon`) : `<Icon name="bell" />`. Une icône ne porte jamais seule une information : un mot l'accompagne, ou `label` la nomme. Les domaines se nomment `matière-domaine` (`math-number`, `physics-waves`). Les flèches se retournent en arabe.
- **Tuile** (`HexTile`) : teal débloquée, ambre la prochaine (`current` pose le repère), hachurée « dans la brume », sable pas explorée. `label` est obligatoire.
- **Images du kit** : `kitAsset("V02/C4/{theme}/{dir}/noStudents.svg", { theme, dir })`. Choisir `light` ou `night`, `ltr` ou `rtl`. Une image `rtl` est déjà retournée : ne pas la retourner une seconde fois. `alt=""` pour une image décorative. Un guide discret par écran adulte ; aucun personnage en séance au lycée.

## Mouvement

Les animations se jouent une fois, sans bloquer la navigation. On ne cumule pas deux fêtes : le seul moment de fête est le déblocage d'une compétence (900 ms). Avec « mouvement réduit », l'état final s'affiche et le message reste.

## Son, retour tactile et animations

- **Son** (`web/lib/sound.ts`, fichiers dans `public/kit/V02/Sound/`) : rien ne joue hors d'un écran élève. La commande muet (`SoundControl`) est dans la barre de l'élève, toujours visible ; la préférence reste sur l'appareil. Sons joués aujourd'hui : `select` (choix d'une réponse), `submit` (réponse enregistrée), `join` (entrée en check-in), puis à la fin `unlock` si une compétence vient d'être débloquée, sinon `done`. Jamais deux sons pour un geste, jamais de « juste / faux » : toutes les séances sont des mesures, `correct` et `notYet` restent bloqués tant qu'aucun mode `practice` n'existe.
- **Retour tactile** : les six motifs du kit passent par la vibration du navigateur (Android ; sans effet sur iPhone et ordinateur), coupés avec « mouvement réduit ». Les fichiers natifs (AHAP, Kotlin) restent dans l'archive : ils ne servent qu'à une app native.
- **Animations** (`components/ds/KitLottie.tsx`, lecteur `lottie-web` chargé à la demande) : la tuile qui se débloque à la fin d'une séance. Avec « mouvement réduit », la pose finale s'affiche. Les animations du guide sont disponibles (`public/kit/V02/A6`) et visibles sur `/design-system`, mais aucun écran ne les montre encore.
- **Illustrations d'états vides** : `EmptyState` prend `art="noStudents"` (quinze images du lot C4) ; la page d'erreur et la 404 ont la leur.
- **Matières** : le sélecteur de matière montre le pictogramme de chaque matière.
- **Icônes d'app** : favicon, icône iOS et manifeste (`app/icon.svg`, `app/apple-icon.png`, `app/manifest.ts`).
- **Composants alignés sur le kit** : rayon du bouton (8 px), interrupteur (44 × 24), pastille « estimé » (teinte de l'état et hachure).

## Ce qui reste

- **Le guide dans les écrans** : le kit le réserve aux Grades 3 à 8 (version ronde jusqu'au Grade 2, aucun personnage en séance au lycée). L'écran élève ne connaît pas le niveau de l'élève : à brancher avec les maquettes par âge.
- **Sons sans écran** : `tileAppear`, `mistClear`, `goal`, `domainDone`, `territoryDone`, `expedition`, `welcomeBack` attendent la carte en tuiles et l'objectif de la semaine, qui n'existent pas encore.
- **Barre de maîtrise de `components/Mastery.tsx`** : plus importée par aucune page, laissée telle quelle.
- **PDF** (construction du guide, noms, certificat), ressources Android natives : restés dans l'archive.
- **Site vitrine** (`site/`) : projet séparé ; seules ses huit captures produit ont été refaites.
- `[À CLARIFIER]` **Nom du guide** : le kit hésite entre Nuqta (premier choix créatif), Masar et Dalil. Aucun nom n'est écrit dans l'interface.
- `[À CLARIFIER]` **Variantes par âge** : le kit prévoit trois univers élève (maternelle à G2, G3 à G8, G9 à G12). L'app n'a aujourd'hui qu'une seule mise en page élève.
- Les libellés arabes de la page `/design-system` (clés `ds.*`) n'ont pas été relus par le linguiste. Page interne, sans donnée.
