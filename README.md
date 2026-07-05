# Atlas Learning — Site vitrine

Implémentation Next.js du design `project/Atlas Site.dc.html` (handoff Claude Design).

Landing page bilingue EN/AR pour Atlas Learning : plateforme de mesure de maîtrise
(skill par skill) pour les écoles K-12 du Golfe.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Export statique (`output: "export"` → dossier `out/`)
- Styles inline fidèles au prototype + `globals.css` (keyframes, reveal, hovers)
- Polices IBM Plex Sans / Sans Arabic / Mono via Google Fonts

## Fonctionnalités du design

- Bascule de langue EN / عربي dans la nav (contenu conditionnel, arabe en RTL natif)
- Barre de progression de scroll, animations reveal (IntersectionObserver),
  orbites animées du héro, respect de `prefers-reduced-motion`
- Sections : Hero · Problème/Solution · How it works · Why Atlas · Trust · About · FAQ · Contact
- SEO : meta description/keywords, Open Graph, JSON-LD (Organization + WebSite + FAQPage)

## Commandes

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # export statique dans out/
```

Note : Node.js ≥ 18 requis (aucun Node n'est installé globalement sur cette machine).

## Configuration design

`src/lib/config.ts` reprend les props du fichier .dc.html :
`ACCENT` (#C99A3F), `DEFAULT_LANG` (en), `SHOW_GRID` (true), et les mailto de contact.
