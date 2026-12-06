# Atlas Learning — Front (Next.js)

Front bilingue **AR / EN avec RTL natif** pour les 4 personas (élève, enseignant, admin pédagogique, parent) + admin IT. Branché sur l'API FastAPI (`../src/api/app.py`).

## Stack
- **Next.js 14** (App Router) · TypeScript · Tailwind CSS
- **IBM Plex Sans + IBM Plex Sans Arabic** (paire bilingue cohérente, `line-height` distincte par script)
- **Recharts** pour la data-viz d'agrégat
- Auth par jeton Bearer (localStorage), proxy `/api/*` → FastAPI (pas de CORS en prod)

## Démarrer (dev)

Backend (depuis `04_code/`) :
```bash
make demo-reset                                # base de démo SQLite : six semaines de boucle hebdomadaire
OIDC_DEV_LOGIN=1 .venv/bin/python -m uvicorn src.api.app:app --port 8000
```

Front (depuis `04_code/web/`) :
```bash
npm install
npm run dev          # http://localhost:3000
```

### Comptes démo (SSO simulé, sans mot de passe)
L'authentification est SSO-only (OIDC, MFA portée par l'IdP). En dev, `OIDC_DEV_LOGIN=1` active
`POST /dev/login {"email"}` ; la page de connexion l'utilise. Comptes créés par `make demo-reset` :

| Rôle | Email |
|---|---|
| Enseignant (4B, Al Noor Academy) | `prof@demo.atlas` |
| Enseignant (4A, Riverside School) | `prof2@demo.atlas` |
| Direction (ped_admin) | `admin@demo.atlas` |
| Coordinateur maths (dept_lead) | `coord@demo.atlas` |
| Admin groupe scolaire (group_admin) | `group@demo.atlas` |
| Admin IT | `it@demo.atlas` |
| Parent | `parent1@demo.atlas` |
| Élèves | `eleve01@demo.atlas` … `eleve26@demo.atlas` |
| Super admin Atlas | `ops@atlas.io` |
| Relecteur de contenu | `relecteur@atlas.io` |
| Linguiste | `linguiste@atlas.io` |

Les écrans de la refonte (plan de la semaine, check-in projeté, groupe et mini-leçon, carte de
preuve, matrice, file de revue, curriculums) sont décrits dans `docs/refonte/02-roles-et-ecrans.md`.
Le tableau ci-dessous est l'inventaire d'origine (10 écrans), toujours en place.

## Écrans (10, par persona)
| # | Écran | Route | Persona | Priorité |
|---|---|---|---|---|
| A | Vue classe | `/teacher/[classroomId]` | enseignant | P0 |
| B | **Fiche élève + diagnostic causal** (héros) | `/teacher/[classroomId]/s/[studentId]` | enseignant | P0 |
| C | Remédiation | (modal sur la fiche) | enseignant | P0 |
| D | Session adaptative | `/student` | élève | P1 |
| E | Fin de session | (état de `/student`) | élève | P1 |
| F | Tableau de bord établissement | `/admin/[schoolId]` | admin péda | P1 |
| G | Classes & licences | `/admin/[schoolId]/classes` | admin péda | P2 |
| H | Export rapport | `/admin/[schoolId]/report` | admin péda | P2 |
| I | Trajectoire (mobile-first) | `/parent/[studentId]` | parent | P1 |
| J | Sécurité / SSO | `/it` | admin IT | P2 |

Le **parcours de démo P0** : vue classe → on clique un élève → diagnostic causal (« bloque sur X *parce que* Y ») → remédiation ciblée. C'est lui qui produit le « aha ».

## Principes de design respectés (cf. `01_strategie/Brief-Product-Design.md`)
- **Diagnostic causal = héros** : chaîne racine → lacune, lue dans le sens de lecture (miroir RTL), doublée d'une phrase en langage naturel.
- **Honnête sur l'incertitude** : mesuré vs estimé encodé visuellement (hachure + fourchette), jamais de faux score précis.
- **Pas de rouge pour les lacunes** côté élève/parent : « prochaine étape » ambrée.
- **Bilingue par conception** : bascule AR/EN instantanée, `dir` sur `<html>`, chiffres occidentaux (`.num` reste LTR même en page RTL), maths jamais inversées.

## Architecture
```
app/                 routes (App Router) — un dossier par écran
components/           UI kit + composants domaine (Mastery, DiagnosisBlock, RestitutionCard…)
  LanguageProvider    contexte langue + RTL (garde-fou anti double-montage StrictMode)
lib/
  api.ts              client typé (proxy /api/*)
  types.ts            types alignés sur les payloads FastAPI
  i18n.ts             dictionnaire EN/AR
  mastery.ts          primitives de maîtrise (états, couleurs, ancrage Elo→niveau)
```

## Endpoints consommés
`/login` · `/me` · `/classrooms/{id}/gaps` · `/classrooms/{id}/students` ·
`/students/{id}/profile` · `/students/{id}/trajectory` · `/remediation/preview` ·
`/schools/{id}/overview` · `/sessions` (+ `next-item`, `responses`).
