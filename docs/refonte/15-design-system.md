# 15 — Design system

Le design system Atlas (kit V02, livré le 2026-12-14) est branché dans `04_code/web/`. Ce document dit où il vit, comment s'en servir, et ce qui reste à faire. La liste des écrans à redessiner est dans `16-ecrans.md`.

Cette première passe ne change l'apparence d'aucun écran existant : les jetons du kit ont les mêmes valeurs que ceux de l'app. Elle ajoute ce qui manquait (univers élève, icônes, tuiles, illustrations) et fait de `tokens.json` la source unique.

## Où il vit

| Quoi | Où | Rôle |
|---|---|---|
| Jetons | `web/design-system/tokens.json` | Source unique : couleurs, textes, espacements, rayons, ombres. |
| Variables CSS | `web/design-system/tokens.css` | Généré depuis `tokens.json`, chargé par `app/layout.tsx`. Ne pas éditer à la main. |
| Tailwind | `web/tailwind.config.ts` | Lit `tokens.json`. Aucun hex écrit à la main. |
| Mouvement | `web/app/globals.css` | Durées, courbes, classes `at-press`, `at-pop`, `at-rise`, `at-cheer`, `at-fill`, `at-confetti`, `at-blink`. |
| Composants de base | `web/components/ui.tsx` | Boutons, pastilles, onglets, interrupteur, légende, en-tête de page. |
| Composants du kit | `web/components/ds/` | `Icon` (165 icônes), `HexTile`, `subjects.ts` (matière → famille de couleur, chemins d'images). |
| Images | `web/public/kit/` | 1 468 fichiers : guide, tuiles, territoires, scènes, états vides, logotypes, avatars, vignettes, motifs, animations Lottie. |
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

## Ce qui n'est pas encore branché

- **Écarts entre `ui.tsx` et le kit**, laissés tels quels pour ne changer aucun écran avant les nouvelles maquettes : rayon du bouton (10 px dans l'app, 8 px dans le kit), interrupteur (48 × 28 contre 44 × 24), pastille « estimé » (fond blanc et contour dans l'app, fond teinté dans le kit), barre de maîtrise de `Mastery.tsx` (estimé en transparence, pas en hachure de la couleur de l'état). À aligner écran par écran.
- **Son et retour tactile** : les 29 sons, l'adaptateur `atlas-sound.mjs` et les motifs haptiques restent dans l'archive du kit. À brancher avec les écrans élève, coupé par défaut côté adulte et en projection, avec une commande muet toujours visible.
- **Animations Lottie** (guide et tuiles) : les fichiers sont dans `public/kit/V02/A6` et `B3`, aucun lecteur n'est installé.
- **Icônes d'app et favicon** (lot F2), **PDF** (construction du guide, noms, certificat) : restés dans l'archive.
- **Site vitrine** (`site/`) : projet séparé, non touché.
- `[À CLARIFIER]` **Nom du guide** : le kit hésite entre Nuqta (premier choix créatif), Masar et Dalil. Aucun nom n'est écrit dans l'interface.
- `[À CLARIFIER]` **Variantes par âge** : le kit prévoit trois univers élève (maternelle à G2, G3 à G8, G9 à G12). L'app n'a aujourd'hui qu'une seule mise en page élève.
- Les libellés arabes de la page `/design-system` (clés `ds.*`) n'ont pas été relus par le linguiste. Page interne, sans donnée.
