# Refonte Atlas — point d'entrée

Ce dossier contient tout ce qu'il faut pour implémenter la refonte avec Claude Code.

| Fichier | Contenu |
| --- | --- |
| `00-ecarts-depot.md` | Ce qui diffère entre ce spec et le dépôt réel : à lire avant la phase A |
| `01-produit.md` | Le concept, la boucle enseignant, les objets métier, les règles produit |
| `02-roles-et-ecrans.md` | Les 11 personas, leurs rôles RBAC, les 22 écrans avec route, API et critères d'acceptation |
| `03-modele-de-donnees.md` | Les tables à ajouter ou modifier, migration par migration |
| `04-plan.md` | Le plan en 5 phases et ~25 tickets, avec fichiers à toucher et tests |
| `05-questions-ouvertes.md` | Ce qui n'est pas tranché : à ne pas inventer |
| `06-attribution-des-roles.md` | Comment `dept_lead` et `group_admin` sont attribués et se connectent, avec ou sans SSO |
| `07-tests-beta.md` | Ce qui attend la première passe bêta : relecture arabe, vérification des écrans en navigateur |
| `08-redaction-lecons.md` | Mode d'emploi pour écrire les mini-leçons : quelles compétences, quel format, comment vérifier |
| `09-tester-les-personas.md` | Lancer la démo en une commande (`make demo-up`) et tester soi-même chaque persona |
| `15-retours-test-3.md` | Les 56 retours du test 3 (2026-12-14) : corrigé, expliqué ou reporté |
| `15-design-system.md` | Le design system branché dans `web/` : jetons, composants, images du kit, ce qui reste à brancher |
| `16-ecrans.md` | La liste des 56 écrans et des éléments transverses à redessiner, avec leurs états |
| `17-maquettes-v3-ecarts.md` | Les maquettes v3 appliquées : ce qui est fait, ce que les maquettes montrent et que l'app n'alimente pas encore |
| `18-connecteur-assistants.md` | Phase J : créer des exercices depuis son propre assistant (MCP), décisions du 2026-12-14, fournisseurs, critères de lancement |
| `19-enseignant-individuel-ai-pass.md` | Phase K : enseignant individuel (inscription libre, élèves à carte), crédits IA et AI Pass, décisions du 2026-12-14 |
| `20-a-faire-hors-code.md` | Ce que la phase K attend de l'extérieur : comptes, clés, réglages sur les plateformes (Stripe, Google, Microsoft, e-mail), avis de l'avocat et de l'expert-comptable |
| `22-feuille-de-route.md` | Feuille de route à jour au 2026-12-15 : ce qui est fait, ce qui bloque le lancement, le développement restant, les décisions et les vérifications humaines |
| `23-mise-en-production.md` | Mise en production pas à pas : Oracle Cloud aux Émirats, secrets dans OCI Vault, domaine, connexion Google et Microsoft, e-mails, sauvegardes, Stripe, revue de sécurité, avec un critère de fin par étape |
| `24-plan-arabe.md` | Plan qualité de l'arabe : correction à la source depuis l'espace linguiste, glossaire, propositions de l'IA avec un RAG, interface et e-mails |
| `25-sso-ecoles.md` | SSO des écoles : ce qui est couvert (Google, Microsoft, UAE PASS, un OIDC), ce qui manque (SAML, fournisseur par école, plusieurs domaines), architecture avec Keycloak comme courtier, tickets de la phase M |
| `../juridique/` | Textes juridiques (CGU, CGV, confidentialité, mentions) : original français, version du 2026-12-14 |
| `briefs/` | Briefs envoyés à l'équipe design (source HTML et PDF) |
| `relecture-arabe.csv` / `.md` | Feuille de relecture de tout le texte arabe visible, pour un locuteur natif |
| `maquettes/` | Les écrans de référence. En vigueur : `maquettes/v3/` (121 écrans en HTML et en image, charte, table des états, 2026-12-14). `b2c/` : les 44 écrans de l'enseignant individuel (2026-12-14). `site/` : la nouvelle page d'accueil (phase L). `v2/` et les `.dc.html` sont l'historique |

Documents de pilotage côté produit (non nécessaires pour coder) :
- Doc stratégique : https://claude.ai/artifact/9cStChrGPBsnst52ZWVsaq
- Canevas des maquettes : https://claude.ai/artifact/LzgwrL9UKM8wMqmXRyC8ns

## Ordre de lecture

1. `../../CLAUDE.md` (invariants) puis `00-ecarts-depot.md`
2. `01-produit.md`
3. Le ticket en cours dans `04-plan.md`, puis les sections de `02` et `03` qu'il cite

## Démarrer une session Claude Code

Prompt type pour un ticket :

```
Lis CLAUDE.md et docs/refonte/README.md.
Implémente le ticket A1 de docs/refonte/04-plan.md.
Commence par lire les fichiers cités, propose ton plan en 5 lignes, puis code.
Termine par make test et un compte rendu : ce qui est fait, ce qui reste, les [À CLARIFIER].
```

Phases, dans l'ordre :

| Phase | Objet | Pourquoi maintenant |
| --- | --- | --- |
| A | Rôles et file de revue | Fiabilise la banque existante, débloque le coordinateur |
| B | Boucle enseignant | Cœur du produit, nécessaire à la démo et au pilote |
| C | Curriculums dynamiques | Nécessaire avant l'outbound : chaque école voit son référentiel |
| D | Vues département, direction, groupe, famille, IT | Nécessaire au pilote et à la conversion |
| E | Exercise builder | Après le premier pilote |
