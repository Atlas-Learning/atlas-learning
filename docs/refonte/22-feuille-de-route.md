# 22 — Feuille de route à jour (2026-12-15)

État de `main` après la fusion des phases J, K et L (PR #10 et #11). Sources : `04-plan.md`, `23-mise-en-production.md`, `24-plan-arabe.md`, `25-sso-ecoles.md`, `05-questions-ouvertes.md`, `07-tests-beta.md`, `20-a-faire-hors-code.md`, `21-essai-fournisseurs.md`. Ce document résume ; le détail reste dans ces fichiers.

## Ordre de priorité (décision du 2026-12-15 : une mise en production fonctionnelle et propre d'abord)

Chaque étape débloque la suivante. « Toi » = le fondateur ; « Claude » = développement et essais.

1. **Décisions qui bloquent l'infrastructure** — **prises le 2026-12-15** : région Oracle Abou Dhabi (`me-abudhabi-1`), Zoho Mail Lite (boîtes `nassim@` et `yasmine@`, groupe `contact@`).
2. **Préparer le code pour la prod, en parallèle de l'étape 3** — **fait le 2026-12-15** (détail : P2 et P4 de `23-mise-en-production.md`, Q59, Q60) : P4 (compose et variables à jour, en-têtes de sécurité, Keycloak 26.8.2 et son royaume), script de lecture des secrets du Vault, route `/api/health` qui teste aussi la base, PKCE sur le client Atlas du royaume des écoles, page de connexion Keycloak aux couleurs d'Atlas en EN/AR, durées de conservation en tâches planifiées (Q59), pays de résidence à l'achat d'un AI Pass (Q60).
3. **Socle Oracle** (toi, puis Claude) : P1 compte, réseau, VM et **adresse de sortie fixe** (pour les annuaires LDAP des écoles) ; P2 secrets dans OCI Vault ; P3 domaine et DNS (`app.`, `auth.`, racine).
4. **Premier déploiement** (Claude + toi) : P5, base vide, ton compte super admin, référentiels et banques, questions de fractions régénérées, `verify_deploy.sh`.
5. **Connexions** : P6 Google, P7 Microsoft, Keycloak en ligne sur `auth.atlaslearning.ae`.
6. **E-mails** : P8 (SPF, DKIM, DMARC, OCI Email Delivery, Zoho) ; deux semaines d'observation qui courent pendant la suite.
7. **Exploitation** : P9 sauvegardes chiffrées, restauration essayée, surveillance avec alerte, tâches planifiées.
8. **Site public sur Oracle** : P3b (il quitte Netlify), puis sa vérification EN/AR sur ordinateur et téléphone.
9. **Paiement** : P10 Stripe ; ta confirmation de TVA d'abord, clé de test, trois essais, puis clé de production et un vrai achat remboursé.
10. **Revue de sécurité et ouverture** : P11 Claude Security, corrections des points critiques et élevés, puis les vérifications humaines de lancement (inscription réelle Google, Microsoft et lien par e-mail ; paiement ; boucle de classe complète ; site sur téléphone) ; `ATLAS_SIGNUP_OPEN=1`.
11. **Essais avec des services extérieurs, une fois en ligne** : connecteur sur Claude, ChatGPT, Gemini et Copilot (J6) ; validateurs SCIM d'Entra et d'Okta ; Clever et ClassLink avec de vrais comptes ; une vraie école en SAML, OIDC ou Active Directory.
12. **Utiles pour un premier pilote** : correspondance Year ↔ Grade, relance d'un devoir aux parents.
    **Bloquant pour une école sans annuaire (constat du 2026-12-16, en production)** : une école cliente ne reçoit ses classes, enseignants et élèves que par un annuaire (OneRoster, Google Classroom, Wonde, SCIM pour le personnel). Aucun écran ne permet à l'IT ou à l'équipe Atlas de créer une classe, d'y rattacher un enseignant ou d'importer un fichier (le connecteur OneRoster CSV existe, mais lit un chemin du serveur). **Fait le 2026-12-16** : page IT « Classes » (`/it/classes`) et section de la fiche école de la console : créer, renommer, archiver une classe ; rattacher des enseignants et des élèves par e-mail (connexion par le compte de l'école, prénom seulement) ; import CSV `class,grade,subject,role,email,first_name`, vérifié avant d'écrire, tout ou rien. Service `src/onboarding/school_classes.py`, routes `src/api/routers/school_classes.py`, tests `tests/test_school_classes.py` (isolation entre organisations comprise). Limite connue : un annuaire branché ensuite reprend les comptes par e-mail mais crée ses propres classes ; on archive alors les classes manuelles.
13. **Chantier arabe** (`24-plan-arabe.md`, A1 à A6) et relecture des 4 700 questions en arabe provisoire ; évaluateur IA sur les banques avec la vraie clé.
14. **Plus tard** : éducation islamique après relecture qualifiée, K10, séance d'essai sans compte, Apple et UAE PASS, autres pays du GCC, graphe ouvert aux écoles ; après le pilote, recalibrage sur de vraies données.

Tes décisions non bloquantes pour la prod (Q27, Q28, Q31, réglages du connecteur, prix du pilote, Q9, grille de sécurité) peuvent attendre l'étape 10.

## 0. Ce qui est fait

| Phase | Contenu | État |
|---|---|---|
| A à G | Socle, boucle hebdomadaire, curriculums, département et direction, builder, super admin et multi-matières, refonte UI | Livré |
| H | 14 banques de matières, Émirats, K-12 | Livré (H5 ouvert, voir §3) |
| I | Chaîne de l'enseignant : figures, dépôt de documents, évaluations, exercices suspects, assistant, variantes | Livré |
| J | Connecteur d'assistants (MCP) : J1 à J5 | Livré ; **J6 préparé, essai réel à faire** |
| K | Enseignant individuel, Atlas One, crédits IA, AI Pass, crédits d'école : K0 à K9, K11, K12 | Livré, **paiement simulé seulement** ; **K10 mis de côté** |
| L | Nouvelle page d'accueil, parcours enseignant, démo Calendly, visite en images, textes juridiques et données | Livré |
| Tests | Cinq séries de retours de test traitées | Fait |

## 1. Site public déjà en ligne : sans conséquence pour l'instant

La phase L a été publiée avant la mise en ligne de l'app et avant la relecture des textes juridiques. Décision du fondateur (2026-12-15) : sans conséquence, il n'y a ni trafic ni prospection. Les liens « Get a free class » et « Sign in » marcheront à la mise en production (`23-mise-en-production.md`). La « liste d'attente » est retirée de la notice (Q64, fait le 2026-12-15).

## 2. Avant le lancement

Décisions du fondateur du 2026-12-15 : on avance pas à pas, sans dépense juridique ni certification tant qu'il n'y a pas de vente.

**Mise en production** — feuille de route dédiée : `23-mise-en-production.md`. Décisions du 2026-12-15 : tout sur Oracle aux Émirats, **site public compris** (il quitte Netlify) ; secrets dans OCI Vault ; **Keycloak gardé** comme courtier du SSO des écoles ; envoi des e-mails par **OCI Email Delivery** ; boîte `contact@` sur **Zoho Mail Lite** (proposition, environ 12 $ par an).

**Juridique : textes standards pour l'instant**
- On s'aligne sur ce que publient des acteurs comparables (EdTech vendues aux écoles du Golfe) : CGU, CGV, notice, accord de traitement des données (DPA) type. L'avocat interviendra à l'arrivée des premières ventes.
- Reste ouvert, à traiter à ce moment-là : version qui fait foi (Q62), DPA accepté à l'inscription (Q63), données agrégées envoyées à l'assistant (Q36), responsabilité d'une distribution sans clic dans Atlas, prénoms d'élèves et PDPL, politique IA de l'ADEK (Q11).

**Sécurité : revues par Claude Security**
- Revue planifiée de l'app comme pour une certification : avant l'ouverture (P11 de `23-mise-en-production.md`), puis à chaque phase livrée.
- Grille proposée, à confirmer : les contrôles d'ISO/IEC 27001 (sécurité) et 27701 (vie privée), qui sont les certifications que demandent le plus souvent les groupes scolaires du Golfe ; la loi émirienne sur les données personnelles (PDPL) et celle de l'Arabie saoudite pour le marché suivant ; FERPA et COPPA en complément, parce que les écoles de programme américain les citent. Le connecteur (J1, serveur d'autorisation OAuth) est le premier périmètre à revoir.

**Paiement et fiscalité**
- Stripe est retenu (société française, micro-entreprise, vente en ligne aux Émirats). À faire : brancher la clé d'API (P10 de `23-mise-en-production.md`).
- TVA : à confirmer de ton côté (franchise en base de la micro-entreprise, service en ligne vendu hors de l'Union européenne), puis à régler dans Stripe et dans `ATLAS_VAT_REGISTERED`.
- Prix des AI Pass : on garde AED 55 et AED 550 (Q46).

**Contenu**
- Arabe : plan dédié `24-plan-arabe.md` (correction à la source depuis l'espace linguiste, glossaire qui s'impose, propositions de l'IA avec un RAG, interface et e-mails dans le même outil).
- Éducation islamique : masquée au lancement, remise en place après la revue d'une personne qualifiée (décision du 2026-12-15).
- Évaluateur IA sur les banques, avec la vraie clé.

## 3. Développement encore ouvert

**Petits, liés au lancement**
1. **Durées de conservation appliquées par le code** (Q59) : suppression d'un compte individuel après 24 mois d'inactivité avec e-mail d'avertissement, journal d'audit à 12 mois, élève qui quitte l'établissement. Tâches planifiées à écrire, à caler sur le texte validé par l'avocat.
2. **Pays de résidence à l'achat d'un AI Pass** (Q60) : le demander, au lieu de déduire la résidence du pays de la classe.
3. **Masquer l'éducation islamique** pour les écoles, les enseignants et les élèves (décision du 2026-12-15) — **fait** : `subject.hidden` (migration 0067), aucune classe ne la prend, pas proposée aux enseignants individuels, le super admin la rend visible depuis « Subject banks ».
4. **Configuration de production à jour** et script de lecture des secrets (P2 et P4 de `23-mise-en-production.md`).

**Utiles pour un pilote**
5. **Créer une classe** depuis l'école quand elle tient son annuaire à la main (aujourd'hui : demande à Atlas).
6. **Correspondance Year ↔ Grade** pour les écoles britanniques (Q6 : Year N = Grade N−1).
7. **Relance d'un devoir** envoyée aux parents (aujourd'hui visible seulement dans l'app).

**SSO des écoles** (`25-sso-ecoles.md`, phase M) : SAML et fournisseur d'identité propre à chaque école via Keycloak, plusieurs domaines et fournisseurs par organisation, preuve de propriété du domaine, orientation par l'e-mail, mise en place par l'IT de l'école, SCIM, déconnexion globale, Clever, ClassLink, LDAP. Tout est obligatoire (décision du 2026-12-15). Aujourd'hui, seuls Google, Microsoft, UAE PASS et UN fournisseur OIDC global sont acceptés.

**Chantier arabe** (`24-plan-arabe.md`, A1 à A6)

**Mis de côté ou plus tard**
8. **K10 · Clé d'IA par école** (Q31), mis de côté le 2026-12-14.
9. **J6 · Essai réel du connecteur** sur Claude, ChatGPT, Gemini et Copilot (`21-essai-fournisseurs.md`, Q37). Demande l'app en ligne en https et un compte par fournisseur ; rien à annoncer sur le site avant.
10. **Vraie séance d'essai sans compte** (L4 : la visite en images la remplace au lancement).
11. **Connexion Apple et UAE PASS** (Q49).
12. **Autres pays du GCC** pour les banques (H5).
13. **Ouverture du graphe de compétences aux écoles** (Q22).

**Après le pilote, sur de vraies données**
14. Recalibrer la difficulté des questions (H5).
15. Marge d'erreur des cartes de preuve (Q17) ; vérifier les définitions de « débloqué » et la longueur du check-in (Q1, Q2).

## 4. Décisions qui t'attendent

- **Q27** : garder ou retirer le rôle « groupe scolaire ».
- **Q28** : le réglage IA de l'IT coupe-t-il aussi les exercices générés par l'IA servis aux élèves ?
- **Q31 / K10** : une école peut-elle brancher sa propre IA ?
- **Connecteur** : approbation dans Atlas activée par défaut pour une école cliente ? Bilan agrégé coupé par défaut ?
- **Site** : prix du pilote et délai de réponse aux écoles (aucun n'est affiché).
- **Q9** : prochains programmes à importer.
- **Mise en production** : région OCI (Abou Dhabi recommandée) ; confirmer Zoho Mail Lite pour `contact@`.
- **Sécurité** : confirmer la grille de revue (ISO 27001 et 27701, PDPL, FERPA et COPPA en complément).

## 5. Vérifications humaines

`07-tests-beta.md` compte 174 cases ouvertes. Par priorité :

1. Les parcours de lancement : inscription réelle (Google, Microsoft, lien par e-mail), paiement de test Stripe, connecteur sur un vrai assistant.
2. Le site public en anglais et en arabe, sur ordinateur et sur téléphone (phase L).
3. La boucle de classe complète avec 11 élèves, le re-check et la preuve ; l'exercice « Two school buses » jusqu'au check-in.
4. Arabe à l'œil (formules, accords), zoom 200 %, clavier, animations réduites.
