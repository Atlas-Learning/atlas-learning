# 22 — Feuille de route à jour (2026-12-15)

État de `main` après la fusion des phases J, K et L (PR #10 et #11). Sources : `04-plan.md`, `05-questions-ouvertes.md`, `07-tests-beta.md`, `20-a-faire-hors-code.md`, `21-essai-fournisseurs.md`. Ce document résume ; le détail reste dans ces fichiers.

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

## 1. À vérifier tout de suite : le site public est publié

`20-a-faire-hors-code.md` demandait, **avant** de fusionner la phase L dans `main` : ouvrir l'inscription (`ATLAS_SIGNUP_OPEN=1`) et faire relire les textes juridiques par l'avocat, parce que la fusion publie le site. La PR #10 a été fusionnée le 2026-12-15 et la publication Netlify a réussi : la nouvelle page est en ligne.

- [ ] Ouvrir `atlaslearning.ae` et suivre « Get a free class » et « Sign in » : l'app est-elle en ligne à cette adresse, et l'inscription ouverte ? Sinon, ces liens mènent nulle part ou vers une inscription fermée.
- [ ] Les CGU, CGV et la notice sont publiques (`/legal/…`, `/data`) sans relecture de l'avocat (Q38, Q62), et la notice cite encore une « liste d'attente » qui n'existe pas (Q64).
- [ ] Si l'un des deux points pose problème : republier l'ancienne version du site, ou retirer ces liens et pages en attendant.

## 2. Avant le lancement (bloquant, surtout hors code)

**Mise en production**
- Hébergement Oracle aux Émirats, domaine de l'app, `WEB_BASE_URL`, secrets (`AUTH_SECRET`, `ATLAS_SECRETS_KEY`, à sauvegarder à part).
- Migrations rejouées sur une copie de la base Postgres ; régénération des questions de fractions corrigées.
- Connexion Google et Microsoft (applications OAuth, vérification de l'éditeur) ; e-mails (compte d'envoi, SPF, DKIM, DMARC).
- Caddy : règle `/.well-known/oauth-*` du connecteur ; tâche planifiée `refill_credits.py`.
- Clé d'IA de production, puis relevé des coûts réels (K0).

**Juridique**
- Relecture par un avocat des CGU, CGV, notice et de leurs traductions ; version qui fait foi (Q38, Q62).
- Accord de traitement des données accepté à l'inscription (Q63), documents de conformité pour les écoles (Q10).
- Formulations à valider : attestation de l'enseignant, renonciation à la rétractation, double authentification (Q57), sous-traitants Microsoft et Stripe (Q58), invitation d'un collègue.
- Connecteur : données agrégées envoyées à l'assistant de l'enseignant (Q36), responsabilité d'une distribution sans clic dans Atlas, mention à l'admin IT.
- Prénoms d'élèves au regard de la PDPL ; position face à la politique IA de l'ADEK (Q11).

**Paiement et fiscalité**
- Stripe : compte, clés de test puis de production, webhook, vrai paiement de test (réussi, refusé, abandonné). Jusqu'ici, seul le prestataire simulé a été essayé.
- TVA aux Émirats pour un vendeur français (Q43, Q61), mentions des reçus et factures, prix TTC ou HT.
- Prix définitifs des AI Pass après la mesure des coûts (Q46).

**Sécurité**
- Revue du serveur d'autorisation du connecteur (J1) par une personne extérieure au développement.

**Contenu**
- Linguiste : arabe provisoire des banques (environ 4 700 questions), arabe de la phase K, nouveaux accords.
- Éducation islamique : relecture par une personne qualifiée (la banque reste hors mesure d'ici là).
- Évaluateur IA sur les banques, avec la vraie clé.

## 3. Développement encore ouvert

**Petits, liés au lancement**
1. **Durées de conservation appliquées par le code** (Q59) : suppression d'un compte individuel après 24 mois d'inactivité avec e-mail d'avertissement, journal d'audit à 12 mois, élève qui quitte l'établissement. Tâches planifiées à écrire, à caler sur le texte validé par l'avocat.
2. **Pays de résidence à l'achat d'un AI Pass** (Q60) : le demander, au lieu de déduire la résidence du pays de la classe.
3. **Notice** : retirer la « liste d'attente », puis `npm run sync-legal` (Q64), une fois le texte corrigé par l'avocat.

**Utiles pour un pilote**
4. **Créer une classe** depuis l'école quand elle tient son annuaire à la main (aujourd'hui : demande à Atlas).
5. **Correspondance Year ↔ Grade** pour les écoles britanniques (Q6 : Year N = Grade N−1).
6. **Relance d'un devoir** envoyée aux parents (aujourd'hui visible seulement dans l'app).

**Mis de côté ou plus tard**
7. **K10 · Clé d'IA par école** (Q31), mis de côté le 2026-12-14.
8. **J6 · Essai réel du connecteur** sur Claude, ChatGPT, Gemini et Copilot (`21-essai-fournisseurs.md`, Q37). Demande l'app en ligne en https et un compte par fournisseur ; rien à annoncer sur le site avant.
9. **Vraie séance d'essai sans compte** (L4 : la visite en images la remplace au lancement).
10. **Connexion Apple et UAE PASS** (Q49).
11. **Autres pays du GCC** pour les banques (H5).
12. **Ouverture du graphe de compétences aux écoles** (Q22).

**Après le pilote, sur de vraies données**
13. Recalibrer la difficulté des questions (H5).
14. Marge d'erreur des cartes de preuve (Q17) ; vérifier les définitions de « débloqué » et la longueur du check-in (Q1, Q2).

## 4. Décisions qui t'attendent

- **Q27** : garder ou retirer le rôle « groupe scolaire ».
- **Q28** : le réglage IA de l'IT coupe-t-il aussi les exercices générés par l'IA servis aux élèves ?
- **Q31 / K10** : une école peut-elle brancher sa propre IA ?
- **Connecteur** : approbation dans Atlas activée par défaut pour une école cliente ? Bilan agrégé coupé par défaut ?
- **Site** : prix du pilote et délai de réponse aux écoles (aucun n'est affiché).
- **Q9** : prochains programmes à importer.

## 5. Vérifications humaines

`07-tests-beta.md` compte 174 cases ouvertes. Par priorité :

1. Les parcours de lancement : inscription réelle (Google, Microsoft, lien par e-mail), paiement de test Stripe, connecteur sur un vrai assistant.
2. Le site public en anglais et en arabe, sur ordinateur et sur téléphone (phase L).
3. La boucle de classe complète avec 11 élèves, le re-check et la preuve ; l'exercice « Two school buses » jusqu'au check-in.
4. Arabe à l'œil (formules, accords), zoom 200 %, clavier, animations réduites.
