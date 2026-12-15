# CLAUDE.md — Atlas Learning

Consignes pour Claude Code sur ce dépôt. À lire avant toute tâche.

## Le projet

Atlas Learning : évaluation adaptative K-12 en maths (fractions G2–G5), bilingue EN/AR avec RTL natif, vendue aux écoles privées du Golfe.
Backend FastAPI + SQLAlchemy 2 + Alembic (`04_code/src/`), front Next.js 14 + Tailwind (`04_code/web/`).
Site vitrine public `atlaslearning.ae` : Next.js 15, export statique publié par Netlify (`04_code/site/`, voir « Site vitrine » plus bas).

Le dépôt a cinq dossiers de tête : `01_strategie/` à `05_revue/` (docs) et `04_code/` (l'application). **Tout le code vit dans `04_code/`** : les chemins `src/…`, `web/…`, `site/…`, `tests/…`, `alembic/…`, `scripts/…`, `data/…` cités dans ce fichier et dans `docs/refonte/` sont relatifs à `04_code/`.

Une refonte est en cours. Sa spec complète est dans `docs/refonte/` : commence toujours par `docs/refonte/README.md`, puis `docs/refonte/00-ecarts-depot.md` (ce qui diffère entre le spec et l'état réel du dépôt).

## Langue

- Docs, commentaires de spec, messages de commit : français.
- Code, noms de tables, routes, clés i18n : anglais.
- Tout texte visible par un utilisateur existe en anglais ET en arabe dans `web/lib/i18n.ts`.

## Invariants (ne jamais casser)

1. **Le curriculum n'entre jamais dans `src/engine/`.** Le moteur ne connaît que le graphe de compétences. Les curriculums sont une couche d'affichage (`src/models/curriculum.py`).
2. **Aucun appel LLM sur des données d'élève, aucun appel LLM au runtime élève.** La génération d'items de maths est déterministe (`src/items/deterministic.py`, version arabe `src/items/arabic_deterministic.py` : un gabarit arabe par forme d'énoncé, proposé puis validé par le linguiste). Le tuteur (`src/restitution/tutor.py`) reste déterministe.
   Seules exceptions, hors runtime et réservées au staff Atlas (`src/imports/ai.py`) : l'import de programmes (F5) envoie à l'IA le document importé, et rien d'autre ; les propositions d'exercices hors maths (F6) lui envoient la compétence visée et les énoncés déjà en banque. L'IA propose, la revue humaine (par une autre personne que l'auteur) puis linguistique valide avant toute mesure (invariant 6). Les maths gardent leurs gabarits déterministes.
   Chaîne de l'enseignant (phase I, décisions du 2026-12-13, `docs/refonte/12-chaine-enseignant.md`) : côté enseignant, hors runtime élève, si l'admin IT de l'école l'a activée (un enseignant individuel n'a pas d'admin IT : dans son espace personnel, offre Atlas One, elle est activée d'office et bornée par ses crédits ; phase K, `docs/refonte/19-enseignant-individuel-ai-pass.md`), l'IA lit les documents qu'il dépose (`src/imports/teacher_docs.py`) et l'assistant d'exercices répond à sa demande écrite, dictée ou manuscrite (`src/imports/assistant.py`). L'IA ne reçoit que ce que l'enseignant envoie et la liste des compétences de la matière, jamais de donnée d'élève tirée d'Atlas. Elle ne crée aucune compétence ; les exercices restent dans l'organisation, sans validation humaine, et n'entrent pas dans la mesure (garde-fou : signalement par les données, `src/items/suspect.py`). Les figures demandées passent par les générateurs de `src/items/figure_gen.py`, jamais par un modèle d'images.
   Connecteur d'assistants (phase J, décisions des 2026-12-14 et 2026-12-15, `docs/refonte/18-connecteur-assistants.md`) : l'enseignant travaille avec SON assistant (Claude, ChatGPT…), qui appelle les outils d'Atlas par MCP (`src/api/routers/mcp.py`). Sur ce parcours Atlas n'appelle AUCUN modèle (`src/api/connector_service.py`, `connector_assign.py`, `connector_results.py` n'importent ni `src/imports/ai.py` ni `src/llm/client.py` ; test « zéro appel »). L'assistant ne reçoit jamais un élève : ni nom, ni identifiant, ni réponse. Seule sortie tirée de réponses d'élèves, si l'école ne l'a pas coupée : un bilan agrégé d'une distribution (répondants, part de bonnes réponses, par exercice), sans aucun chiffre pour un groupe de moins de 5. Les exercices distribués par ce canal restent hors mesure. Un jeton d'assistant n'ouvre que les routes du connecteur.
   Les gabarits vivent dans le code : une faute se corrige dans le générateur, puis `scripts/regenerate_template.py` crée les nouvelles versions (`src/items/templates.py`). Jamais d'édition d'item en base pour contourner le gabarit.
   Banques de matières (décision du 2026-12-13) : les autres matières suivent le même principe que les maths. `src/items/subject_bank.py` produit les questions par du code à partir de `data/subjects/<CODE>.json` (rédigé hors runtime, par l'IA ou l'équipe, aligné sur les programmes du GCC par `scripts/align_bank_gcc.py`). Une faute se corrige dans ce fichier, puis `scripts/seed_subject.py` crée les nouvelles versions. L'évaluateur IA (`src/items/ai_review.py`) relit les questions, côté staff, sans donnée d'élève ; il ne change jamais un statut.
3. **Mesuré et estimé sont toujours distingués.** Toute réponse d'API qui expose une maîtrise expose aussi `measured` et la confiance. L'UI hachure l'estimé.
4. **Pas de classement d'enseignants.** Aucun endpoint accessible à `ped_admin` ou `group_admin` ne renvoie de résultat agrégé par enseignant. L'usage (adoption) peut être agrégé par classe ou par école, jamais les résultats.
5. **Mode projection anonyme.** Les endpoints de progression d'un check-in en cours ne renvoient ni nom, ni identifiant d'élève.
6. **Un item n'entre dans la mesure que par la machine à états** de `src/items/review.py` (`ai_generated → human_reviewed → linguist_validated → active`, `quarantined`). Aucun raccourci, aucun `UPDATE` direct du statut.
   Exception décidée le 2026-12-13 : une question de **banque de matières** passe `human_reviewed → active` avec un arabe provisoire (`ar_provisional`), par `review.activate_with_provisional_arabic` (garde dans la machine à états, refusée pour les gabarits de `deterministic.py` et les items d'école). Le linguiste valide ou corrige ensuite cet arabe.
7. **Isolation tenant.** Chaque nouvel endpoint a un test d'accès croisé entre écoles (voir `tests/test_rbac.py`).
8. **Migrations réversibles.** Chaque migration passe l'aller-retour upgrade → downgrade → upgrade (`tests/test_migrations.py`). IDs de révision ≤ 32 caractères, une seule tête.
9. **Pas de rouge pour une lacune.** Sémantique couleur : teal = maîtrisé, ambre = prochaine étape, sable = non mesuré, hachure = estimé.
10. **Pas de chiffre d'efficacité inventé.** La validation est encore synthétique : aucune copy produit ne promet un gain mesuré.

## Commandes

Depuis `04_code/` :

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt pytest
make test          # suite complète (doit rester verte) — alias de .venv/bin/python -m pytest -q
make migrate       # alembic upgrade head (SQLite par défaut, DATABASE_URL pour Postgres)
make demo-reset    # base de démo SQLite : six semaines de boucle hebdomadaire (B7)
make demo-up       # démo neuve + API + front, sélecteur de persona sur /login (docs/refonte/09)
.venv/bin/python scripts/grant_role.py --help   # attribuer dept_lead / group_admin (docs/refonte/06)
.venv/bin/python scripts/onboard_staff.py --role content_reviewer --email …   # staff Atlas global
# Inscription libre des enseignants individuels (phase K) : fermée par défaut, ATLAS_SIGNUP_OPEN=1 pour l'ouvrir (ouverte en démo)
.venv/bin/python scripts/notify_school_joined.py --domain <domaine> [--dry-run]   # K11 : prévient les enseignants individuels d'une école devenue cliente
.venv/bin/python scripts/refill_credits.py [--dry-run]   # K6 : cron du 1er, forfait mensuel de crédits IA (ATLAS_CREDITS=0 pour couper les crédits)
.venv/bin/python scripts/backfill_template_keys.py --dry-run   # Q15 : clés de gabarit sans perte
.venv/bin/python scripts/regenerate_template.py --key <code|code#rang> [--dry-run]   # A3
.venv/bin/python scripts/seed_lessons.py [--dry-run]   # B3 : mini-leçons depuis data/lessons/ (contenu humain)
.venv/bin/python scripts/send_weekly_plan.py [--dry-run] [--now …] [--school …]   # B6 : cron horaire « votre plan est prêt »
.venv/bin/python scripts/send_family_update.py [--dry-run] [--now …] [--school …]   # D4 : cron horaire, message famille mensuel (opt-in école)
.venv/bin/python scripts/seed_subject.py --subject SCI [--dry-run]   # banque de matière → compétences, prérequis, questions
.venv/bin/python scripts/align_bank_gcc.py --dataset <csv> --subject SCI --write   # repères de programme des six pays (dataset GCC)
cd web && npm install && npm run dev
```

Contrainte CI : Python 3.9 (`Optional[X]`, pas `X | None`). La CI rejoue aussi upgrade → downgrade 0013 → upgrade sur Postgres.

`make demo-reset` (B7) : efface `atlas_dev.db`, migre, seede référentiel, crosswalk et leçons, puis `demo/seed_demo_school.py` produit six semaines de boucle (groupe de deux écoles, 26 élèves en 4B, plans, actions enseignées, re-checks, preuves, signalements, un compte par persona), plus les 14 banques de matières (toutes en mesure sauf l'éducation islamique, en attente de relecture qualifiée et masquée aux écoles depuis le 2026-12-15 : aucune classe ne la prend), une classe « 4B Science », une classe de 10e (`prof10@demo.atlas`, `lycee01…`, deux semaines de boucle) et une classe par matière de la maternelle à la 12e (`matieres@demo.atlas`, quatre semaines de boucle, élèves `eng01…`, `ara01…`, etc. ; scénarios de test : `docs/refonte/13-scenarios-par-persona.md`). SSO simulé : `OIDC_DEV_LOGIN=1` puis `POST /dev/login {"email"}`.

Avant de déclarer une tâche finie : `make test` vert, migration aller-retour OK, écrans vérifiés en EN et en AR.

## Site vitrine (`site/`)

Le site public `atlaslearning.ae` (importé de l'ancien dépôt `ATLAS-Landing-Page`, historique conservé). Projet indépendant de `web/` : son propre `package.json`, sa version de Next, aucun import croisé avec `web/` ou `src/`. Mode d'emploi complet : `site/README.md`.

```bash
cd site && npm ci && npm run dev    # http://localhost:3001 (3000 reste au front de l'app)
make site-check                     # contrôles de contenu + build statique (ce que fait la CI)
make site-shots                     # régénère les 12 captures produit depuis une démo neuve
```

Règles du site, en plus des invariants ci-dessus qui s'y appliquent (10 surtout) :

- Tout texte existe en anglais et en arabe : `t("…", "…")` de `site/src/lib/i18n.tsx`. En arabe, la page entière passe en `dir="rtl"` : utiliser des propriétés logiques (`marginInlineStart`, `insetInlineEnd`…), jamais `left`/`right` pour la mise en page.
- Textes juridiques : le site garde une copie de `web/content/legal/` (`site/src/content/legal/`). Après tout changement de ces textes : `cd site && npm run sync-legal`, dans la même PR (`npm run check` refuse une copie qui a divergé).
- Chiffres occidentaux 0-9, aucune promesse d'efficacité chiffrée : `npm run check` (`site/scripts/check-copy.mjs`) les refuse, comme une image référencée absente de `public/`.
- Les captures produit (`site/public/product/`) viennent de l'app, jamais d'une maquette : `make site-shots` (`scripts/site_shots.sh`, `e2e/site_shots.js`), données de démo signalées comme telles sous les images. Quand un écran montré change dans `web/`, refaire les captures dans la même PR et les relire à l'œil en EN et en AR.
- CI : `.github/workflows/site.yml` ne tourne que si `site/` change (contrôles en PR, contrôles + publication sur `main`) ; la suite Python ignore les changements limités au site.
- Publication : `.github/workflows/site.yml`, à chaque fusion dans `main` qui touche `site/` (ou « Run workflow »), refait check + build puis envoie `site/out/` à Netlify par son API (secrets `NETLIFY_AUTH_TOKEN` et `NETLIFY_SITE_ID`) ; en ligne une à deux minutes après la fusion. Les sites Netlify sont des sites « Drop », non reliés à GitHub : ne pas chercher de build côté Netlify. Détails : `site/README.md`, « Publication ». Fini = `make site-check` vert et page vérifiée en EN et en AR, sur ordinateur et sur mobile.

## Design system (`web/design-system/`) et maquettes v3

Le design system Atlas (kit V02) et les maquettes v3 (`docs/refonte/maquettes/v3/` : 121 écrans en HTML et en image, `CHARTE.md`, `etats.md`) sont la référence visuelle de `web/`. Mode d'emploi : `docs/refonte/15-design-system.md` ; liste des écrans : `docs/refonte/16-ecrans.md` ; page de référence : `/design-system`.

- Une seule marque, trois publics (charte) : titres en Rubik 700 (`font-display font-bold`) pour tous, texte en IBM Plex Sans, boutons à tranche pleine pour tous, cartes blanches à coins de 24 px. Ce qui change d'un public à l'autre, c'est la dose.
- Source unique des jetons : `web/design-system/tokens.json` (et `tokens.css`, généré). `tailwind.config.ts` les lit : ne jamais écrire un hex dans la config ni dans un composant.
- Classes sémantiques (`bg-action`, `text-ink`, `bg-mastered-tint`, `border-line`…) et styles de texte nommés plutôt que les échelles brutes.
- Composants du socle : `components/ui.tsx` (`Button` primary / secondary / text / danger, `PageHeader` avec `guide`, `StatRow`, `Tabs`, `StatusPill`, `EmptyState` avec `art`, `ErrorPanel`, `Loading`), `components/ds/` (`Icon`, `HexTile`, `Dalil`, `KitLottie`, `SoundControl`), `SubjectTabs` / `SubjectBadge`. Jamais un SVG recopié, jamais un bouton refait à la main.
- Le guide s'appelle Dalil : toujours détouré, une fois par écran adulte à côté du titre, aucun personnage au lycée en séance. Images du kit dans `public/kit/` : variante `light`/`night` et `ltr`/`rtl`, ne pas retourner une image `rtl` une seconde fois.
- La couleur d'une matière dit la matière, jamais un état (invariant 9) ; côté adulte elle vit dans une pastille (`SubjectBadge`). Le rouge (`danger`) est réservé aux erreurs du système, jamais une lacune ; une action irréversible (supprimer, annuler, effacer) est en gris foncé, variantes `danger` et `danger-text` du `Button` (décision du 2026-12-14).
- Les maquettes sont des références, pas du code : l'app fait foi pour le comportement. Un élément de maquette sans donnée dans l'app ne s'invente pas (`[À CLARIFIER]`). Un état sans maquette suit `etats.md`.
- Textes des écrans redessinés : `web/lib/i18n-screens/<espace>.ts`, fusionnés dans `DICT`.
- Capturer un écran pour un persona : `node e2e/shot.js --as prof@demo.atlas --path / --out x.png` (démo lancée).

## Façon de travailler

- Un ticket de `docs/refonte/04-plan.md` à la fois. Lis sa section, les fichiers cités, puis propose un plan court avant de coder.
- Les maquettes de `docs/refonte/maquettes/` (v3 en vigueur) sont des références visuelles, pas du code à copier : reconstruis-les avec les composants existants de `web/components/`.
- Une incertitude se marque `[À CLARIFIER]` dans le code ou la doc et se remonte dans le compte rendu. Ne l'invente pas.
- Les questions déjà ouvertes sont listées dans `docs/refonte/05-questions-ouvertes.md`.
- Ce qui attend une vérification humaine ou en navigateur va dans `docs/refonte/07-tests-beta.md`, pas dans le compte rendu : on finit le dev, puis on passe aux interfaces.
