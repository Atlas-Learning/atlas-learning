# Atlas Learning — site vitrine (`atlaslearning.ae`)

Landing page bilingue EN/AR d'Atlas Learning, publiée par Netlify en site statique. Elle vit dans
le monorepo `atlas-learning`, à côté de l'app (`04_code/web/`), mais reste un projet indépendant :
son propre `package.json`, sa version de Next, aucun import croisé avec `web/` ou `src/`.
Règles communes du dépôt : `CLAUDE.md` à la racine, section « Site vitrine ».

Historique : importé le 2026-12-12 depuis `NassimIsCoding/ATLAS-Landing-Page` (historique git
conservé), à l'origine l'implémentation du design `Atlas Site.dc.html` (handoff Claude Design).

## Commandes

Node.js 20 ou plus. Depuis `04_code/site/` :

```bash
npm ci
npm run dev     # http://localhost:3001 (le port 3000 reste au front de l'app)
npm run check   # contrôles de contenu (voir plus bas)
npm run build   # typage + export statique dans out/
```

Depuis `04_code/` : `make site-check` (check + build, ce que fait la CI) et `make site-shots`
(captures produit, voir plus bas).

## Structure

- `src/app/layout.tsx` : métadonnées SEO, Open Graph, JSON-LD (Organization, WebSite, FAQPage).
- `src/app/page.tsx` : l'ordre des sections.
- `src/components/` : une section par fichier (Hero, ProblemSolution, HowItWorks, Why, Trust,
  About, Faq, Contact) et la navigation, la barre de progression, l'apparition au scroll.
- `src/lib/i18n.tsx` : langue courante et `t("anglais", "arabe")`. En arabe, `<html>` passe en
  `lang="ar" dir="rtl"` : toute la mise en page est en miroir.
- `src/lib/config.ts` : couleur d'accent, langue par défaut, liens de contact, adresse de l'app.

## Lien vers l'app (« Sign in »)

Le bouton « Sign in / تسجيل الدخول » de la barre mène à `https://app.atlaslearning.ae/login?lang=<en|ar>`.
L'app lit `?lang=` (`web/components/LanguageProvider.tsx`) et s'ouvre dans la langue choisie sur le
site (les deux domaines ne partagent pas leur stockage local). Autre cible (préproduction…) :
variable `NEXT_PUBLIC_APP_URL` dans Netlify, lue au build.

En arabe, entre 900 et 1149 px de large, les ancres de section de la barre sont masquées : avec
leurs libellés plus longs elles débordaient de l'en-tête d'une ligne. Les boutons restent.
- `public/founders/` : photos des fondateurs (carré, 400×400, JPEG).
- `public/product/` : captures de l'app, `<écran>-en.webp` et `<écran>-ar.webp`.

## Écrire du contenu

- Chaque texte visible existe en anglais et en arabe, dans le même composant : `t("…", "…")`.
- Mise en page : propriétés logiques (`marginInlineStart`, `paddingInlineEnd`, `insetInlineStart`)
  pour que l'arabe soit en miroir ; `left`/`right` seulement pour un décor qui n'a pas de sens.
- Chiffres occidentaux 0-9 partout, y compris en arabe.
- Aucune promesse d'efficacité chiffrée (« +30 % de progression… ») : la validation d'Atlas est
  encore synthétique (invariant 10 du dépôt).

`npm run check` (`scripts/check-copy.mjs`, lancé en CI) refuse les chiffres arabes orientaux, les
promesses chiffrées et toute image référencée absente de `public/` (dans ses deux langues quand
elle suit la langue). Il ne remplace pas une relecture : vérifier la page en EN et en AR, sur
ordinateur et sur mobile, avant de fusionner.

## Captures produit (`public/product/`)

Quatre écrans de l'app, en anglais et en arabe, pris sur la démo (données fictives, ce que dit la
légende sous les images) : enseignant « This week » (grand cadre), enseignant « My class »,
élève (une question), parent (téléphone).

```bash
cd 04_code && make site-shots
```

Le script repart d'une démo neuve, lance l'API et le front de l'app, se connecte avec chaque
persona, prend les captures, les convertit en WebP et arrête tout. Prérequis : ceux de
`make demo-up` (Python, Node) et Playwright avec Chromium sur le poste
(`npm i -g playwright && npx playwright install chromium`).

Les données de la démo sont tirées au hasard : chaque passage donne d'autres chiffres, mais les
huit images d'un même passage montrent la même classe. Les relire à l'œil avant de committer.
Quand un écran montré change dans `web/`, refaire les captures dans la même PR.

Écrans pris et réglages : `04_code/e2e/site_shots.js` (liste `SHOTS`). Pour en ajouter un, l'y
déclarer, puis l'afficher dans le composant avec `img: "<écran>"` ou
`` `/product/<écran>-${ar ? "ar" : "en"}.webp` `` (le contrôle vérifie alors les deux fichiers).

## Publication (Netlify)

Chemin d'une modification jusqu'à `atlaslearning.ae` :

1. PR dans `atlas-learning` qui touche `04_code/site/`, CI verte (`site.yml`), fusion dans `main`.
2. Le dépôt privé **`NassimIsCoding/ATLAS-Landing-Page`** est la copie de publication : son
   workflow `sync-from-atlas-learning.yml` recopie `04_code/site` depuis `main` toutes les heures
   (minute 17), relance `npm run check` et `npm run build`, et pousse sur son `main` seulement
   si le site a changé. Pour ne pas attendre : onglet Actions de ce dépôt, « Synchronisation
   depuis atlas-learning », Run workflow.
3. Netlify, relié à ce dépôt-copie, publie (build `npm run build`, dossier `out/`, Node 20,
   d'après `netlify.toml`).

On ne modifie jamais le site dans le dépôt-copie : la copie suivante écraserait la modification
(voir son `MIRROR.md`). Si la synchronisation échoue (build cassé), le site en ligne reste sur la
version précédente et GitHub envoie un e-mail d'échec au propriétaire du dépôt-copie.

Plus tard, pour se passer du dépôt-copie : dans Netlify, relier le site directement à
`Atlas-Learning/atlas-learning`, branche `main`, **Base directory `04_code/site`** (installer
l'application Netlify sur l'organisation quand GitHub le demande), puis archiver le dépôt-copie.
`netlify.toml` est déjà prêt pour ce cas : sa commande `ignore` ne republie que si le dossier a
changé.

## CI

`.github/workflows/site.yml` : `npm ci`, `npm run check`, `npm run build`, seulement si `site/`
change. La suite Python de l'app (`ci.yml`) ignore les changements limités au site.
