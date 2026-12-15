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
- `src/components/` : `Nav.tsx` (barre), `Sections.tsx` (accroche, deux publics, boucle en trois
  temps, direction, pilote, enseignants, confidentialité, équipe, appel final, pied de page),
  `Faq.tsx`, et `ui.tsx` (titre, étape, liste à coches, capture avec sa mention, Dalil).
- `src/lib/faq.ts` : les questions, source unique de la section et du JSON-LD.
- `src/lib/i18n.tsx` : langue courante et `t("anglais", "arabe")`. En arabe, `<html>` passe en
  `lang="ar" dir="rtl"` : toute la mise en page est en miroir.
- `src/lib/config.ts` : palette et polices (celles de la charte v3 de l'app, recopiées : aucun
  import de `web/`), langue par défaut, liens de contact, adresse de l'app (connexion, inscription).

## Lien vers l'app (« Sign in »)

Le bouton « Sign in / تسجيل الدخول » de la barre mène à `https://app.atlaslearning.ae/login?lang=<en|ar>`.
L'app lit `?lang=` (`web/components/LanguageProvider.tsx`) et s'ouvre dans la langue choisie sur le
site (les deux domaines ne partagent pas leur stockage local). Autre cible (préproduction…) :
variable `NEXT_PUBLIC_APP_URL`, lue au build. Le build se fait dans GitHub Actions, pas chez Netlify :
la variable se pose dans les variables du dépôt (Settings → Secrets and variables → Actions →
Variables), que `.github/workflows/site.yml` passe au build.

## Réserver une démo (`/demo`)

Tous les boutons « Book a school demo » mènent à `src/app/demo/page.tsx`. Les créneaux sont ceux du
Calendly d'Atlas, affichés dans un cadre :

- le lien de l'événement est dans `src/lib/config.ts` ; `NEXT_PUBLIC_CALENDLY_URL` (variable du
  dépôt, voir ci-dessus) le remplace. Seule une adresse `https://calendly.com/…` est acceptée ;
  sinon la page propose d'écrire à l'équipe. L'option « Add to website » de Calendly est inutile :
  la page fait déjà l'équivalent de son « Inline embed », sans son script ;
- rien n'est chargé depuis Calendly avant que le visiteur presse « See available times », et la page
  le lui dit. Aucun script tiers : un simple cadre. Le site ne reçoit ni ne garde ce qui y est saisi ;
- à la réservation, Calendly prévient la page (message `calendly.event_scheduled`, origine vérifiée)
  et elle affiche « Booked. » dans la langue du visiteur ;
- le contenu du cadre (langue, questions posées, fuseau) se règle dans Calendly, pas ici.

## Textes juridiques (`/legal/…`) et données collectées (`/data`)

- `/legal/terms`, `/legal/sales`, `/legal/privacy`, `/legal/notice` : les mêmes textes que l'app.
  Le site n'importe rien de `web/` : il en garde une copie dans `src/content/legal/`, faite par
  `npm run sync-legal` (`scripts/sync-legal.mjs`). `npm run check` refuse une copie qui a divergé, et
  la CI du site se relance quand `web/content/legal/` change. Après toute modification des textes :
  `cd site && npm run sync-legal`, dans la même PR.
- Chaque texte s'affiche dans la langue de la page, dit qu'il s'agit d'une traduction et donne
  l'original français d'un clic.
- `/data` (« What Atlas collects ») : la liste publique, sur une page. Ce n'est pas un second texte :
  la page reprend mot pour mot les sections 2, 4, 5, 7 et 9 de la notice (`sections()` dans
  `src/components/Legal.tsx`). Si la notice est renumérotée, revoir cette liste.
- Polices : téléchargées au build (`next/font/google`, `src/app/layout.tsx`) et servies par le site.
  Chez le visiteur, aucune requête ne part vers un tiers avant qu'il ouvre le calendrier de démo.

## Visite en images (`/tour`)

`src/app/tour/page.tsx` : six écrans de l'app (élève, enseignant, direction, famille), chacun avec
une phrase, dans la langue de la page. Elle tient lieu de l'essai sans compte de la maquette, qui
demanderait une séance publique dans l'app. Elle réutilise les captures de `public/product/` : un
écran qui change dans `web/` se refait avec `make site-shots`, et son texte se relit ici.
« See a sample proof » arrive sur `/tour#proof`.

La langue choisie suit le visiteur d'une page à l'autre (`src/lib/i18n.tsx` : `?lang=`, puis le
dernier choix gardé dans le navigateur).

## Barre de navigation

Une seule ligne (`src/components/Nav.tsx`, règles dans `globals.css`, bloc « en-tête ») :

- ordinateur (1200 px et plus) : « For schools · How it works · For teachers · Privacy », « I am a student », langue,
  « Sign in », « Book a school demo » ;
- en dessous : logo, « Book a school demo » et un bouton menu ; le panneau qu'il ouvre contient les
  sections, « I am a student », « Sign in » et la langue. Il se ferme au choix d'une section, avec Échap ou par le bouton.

- `public/founders/` : photos des fondateurs (carré, 400×400, JPEG).
- `public/product/` : captures de l'app, `<écran>-en.webp` et `<écran>-ar.webp`.
- `public/kit/` : illustrations du guide Dalil (kit V02 de l'app), `-en` (sens gauche-droite) et
  `-ar` (sens droite-gauche) : ne jamais retourner une image par CSS.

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
douze images d'un même passage montrent la même classe. Les relire à l'œil avant de committer.
Quand un écran montré change dans `web/`, refaire les captures dans la même PR.

Écrans pris et réglages : `04_code/e2e/site_shots.js` (liste `SHOTS`). Pour en ajouter un, l'y
déclarer, puis l'afficher dans le composant avec `img: "<écran>"` ou
`` `/product/<écran>-${ar ? "ar" : "en"}.webp` `` (le contrôle vérifie alors les deux fichiers).

## Publication (Netlify)

Les sites Netlify d'Atlas sont des sites « Netlify Drop » (mis en ligne par glisser-déposer, non
reliés à GitHub). La publication automatique se fait donc depuis GitHub Actions, par l'API de
Netlify, ce qui marche quel que soit l'abonnement Netlify :

1. PR dans `atlas-learning` qui touche `04_code/site/` : `site.yml` lance `npm run check` et
   `npm run build` (rien n'est publié).
2. Fusion dans `main` : le même workflow refait check + build, zippe `out/` et l'envoie à
   Netlify (`POST /api/v1/sites/<site>/deploys`), puis attend que Netlify annonce le déploiement
   en ligne. Le site est à jour une à deux minutes après la fusion.
3. Republier sans changement de code : onglet Actions d'`atlas-learning`, « Site vitrine »,
   Run workflow (branche `main`).

Deux secrets du dépôt sont nécessaires (Settings → Secrets and variables → Actions) :

| Secret | Où le trouver |
| --- | --- |
| `NETLIFY_AUTH_TOKEN` | Netlify → avatar → User settings → Applications → Personal access tokens → New access token |
| `NETLIFY_SITE_ID` | Netlify → le site qui porte le domaine `atlaslearning.ae` → Site configuration → Site details → Site ID |

Sans eux, l'étape « Publier sur Netlify » échoue avec un message qui renvoie ici. Si Netlify
refuse un déploiement, le site en ligne reste sur la version précédente et GitHub envoie un
e-mail d'échec. Un jeton Netlify expiré ou révoqué se remplace dans le même secret.

`netlify.toml` ne sert pas à ce mode (Netlify reçoit le site déjà construit). Il reste prêt pour
le jour où le site serait relié directement à `Atlas-Learning/atlas-learning` dans Netlify
(dossier de base `04_code/site`).

L'ancien dépôt `NassimIsCoding/ATLAS-Landing-Page` ne sert plus à la publication : il est à
archiver (un dépôt archivé n'exécute plus sa synchronisation horaire).

## CI

`.github/workflows/site.yml` : `npm ci`, `npm run check`, `npm run build`, seulement si `site/`
change. La suite Python de l'app (`ci.yml`) ignore les changements limités au site.
