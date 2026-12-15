# 05 — Questions ouvertes

Ne pas trancher ces points dans le code. Les marquer `[À CLARIFIER]` et les remonter.

| # | Question | Bloque | Proposition par défaut |
| --- | --- | --- | --- |
| Q1 | Définition exacte de « débloqué » | B4 | **Proposition par défaut implémentée** (`proof_service.compute_proofs`) : avant Elo < 1500 ; après re-mesure ciblée Elo ≥ 1500 ET confiance ≥ 0,5 ; absent = `not_rechecked`, hors dénominateur. À confirmer avant le pilote |
| Q2 | Nombre d'items par compétence pour une estimation exploitable en 10 min | B1, B2 | Lire `src/engine/stopping.py` et proposer une valeur. B1 livré avec les règles d'arrêt existantes (`StopConfig`) : un check-in `full` sans `competency_ids` couvre toute la banque active ; à resserrer sur l'unité pilote quand Q3 sera tranchée |
| Q3 | Liste des compétences de l'unité pilote qui ont besoin d'une mini-leçon | B3 | **Mode d'emploi dans `08-redaction-lecons.md`** : par défaut les 10 racines les plus débloquantes du référentiel ; `scripts/lesson_coverage.py` suit la couverture ; à resserrer avec le plan de démo (B7) |
| Q4 | Qui rédige et relit les mini-leçons (EN et AR) | B3 | Nassim rédige l'EN (`data/lessons/<CODE>.v1.json`, gabarit `_TEMPLATE.json`), le linguiste traduit et valide l'AR dans son outil, un relecteur active — détail dans `08-redaction-lecons.md` |
| Q5 | ~~Jour et heure du message hebdomadaire~~ **Tranché le 2026-10-31** : par école (`School.country / plan_mail_weekday / plan_mail_hour / timezone`, migration 0029), défauts dérivés du pays : dimanche 7 h Riyad pour SA, lundi 7 h ailleurs, fuseau du pays sinon UTC. `PATCH /schools/{id}/settings` (admins de l'école), cron horaire `scripts/send_weekly_plan.py`, `POST /admin/notify/weekly-plan` (super admin, dry-run, forçage) | — | — |
| Q6 | Correspondance Year (UK) ↔ Grade pour `Classroom.grade` | A1 | Year N = Grade N−1 |
| Q7 | ~~Seuil de réponses avant qu'un item d'école puisse entrer en mesure~~ **Tranché le 2026-12-12** : 30 réponses de sortie (`SCHOOL_ITEM_MIN_RESPONSES`, réglable sans migration). Les élèves répondent par une question de sortie en fin de session, hors mesure | — | — |
| Q8 | Format de stockage des critères de succès d'un pilote | D6 | **Proposition par défaut implémentée** (`0033_organization_pilot`) : `organization.pilot_criteria` JSON, liste `{label, status}` avec `status ∈ not_started | on_track | at_risk | met` ; plus `stage`, `plan_label`, `pilot_start`, `pilot_end`. À confirmer |
| Q9 | Prochains curriculums à importer | C2 | Selon les écoles ciblées par l'outbound |
| Q10 | Contenu des documents fournisseurs (DPA, réponses §5.5 ADEK, consentement parental) | D5 | À rédiger hors code ; l'écran affiche « à venir » tant qu'ils manquent |
| Q11 | Statut d'Atlas au regard de la Technology and AI Policy de l'ADEK | Commercial | Hors code ; aucune mention « approuvé ADEK » dans l'UI |
| Q12 | Mode tablette partagée si les élèves n'ont pas d'appareil | B1 | Hors périmètre du premier pilote |
| Q13 | ~~Provisioning des memberships `dept_lead` et `group_admin`~~ **Tranché le 2026-10-31** : attribution par email, SSO ou lien magique, voir `06-attribution-des-roles.md` | — | Reste : écran admin IT (I1) |
| Q15 | ~~`template_key` de la banque antérieure à A2~~ **Tranché le 2026-10-31** : `scripts/backfill_template_keys.py` apparie (compétence, énoncé, réponse) avec le rendu des générateurs et pose la clé sans toucher aux items, réponses ni calibration ; les non-appariés et ambigus sont listés, jamais inventés (`src/items/templates.py`) | — | Lancer le backfill avant toute régénération (A3) |
| Q16 | ~~`observed_error` d'un membre~~ **Tranché le 2026-10-31** : `response.selected` (0027) mémorise l'option choisie ; à la génération du plan, l'erreur la plus fréquente de l'élève sur la compétence bloquée pendant le check-in est écrite (« What is 1/3 + 1/6? → 2/9 · 3 of 4 items wrong »). Les réponses antérieures à 0027 n'ont pas d'option : pas d'erreur observée pour elles | — | — |
| Q17 | Intervalle exposé sur la carte de preuve : demi-largeur provisoire `150 × (1 − confiance) + 25` Elo (`proof_service.ci_half_width`), même bande que la restitution | B4 → pilote | Remplacer par une erreur-type calibrée sur cohorte réelle |
| Q14 | ~~Lecture du curriculum par `group_admin` et `dept_lead`~~ **Tranché le 2026-10-31** : le choix du curriculum affiché est réservé au super admin Atlas (`POST /admin/curriculum?organization_id=`) ; les admins d'école le lisent ; les autres rôles le verront via la phase C | C2, C3 | — |
| Q18 | ~~Définitions d'usage~~ **Tranché le 2026-12-12** : tout l'usage se mesure en MAU (30 jours) et QAU (90 jours), une seule définition (`src/api/activity.py`) : enseignant actif = a ouvert un check-in ou a une action journalisée ; élève actif = a répondu à une question ; classe active = un check-in ouvert. Utilisé par la direction (D1, D2), le groupe (G1) et l'équipe Atlas (O1) | — | — |
| Q19 | ~~Accès de `ped_admin` aux plans et preuves d'une classe~~ **Tranché le 2026-12-12** : la direction garde la vue (plans, check-ins, cartes de preuve des classes de SON école). Matrice de `02` mise à jour ; verrouillé par `tests/test_leadership.py::test_q19_…`. Le groupe scolaire reste par école | — | — |
| Q20 | ~~Famille : contenu de « débloqué ce mois »~~ **Tranché le 2026-12-12** : uniquement les déblocages prouvés (re-mesure après une leçon) ; le message peut être vide, il n'affirme jamais une chose incertaine. Restent connus : activité de 5 minutes = énoncé de la banque (une activité rédigée pour les familles demandera un champ dans les leçons) ; pas de prénom stocké | — | — |
| Q21 | ~~Rétention et région (I2)~~ **Tranché le 2026-12-12** : on garde le plafond juridique de 30 jours (`MAX_RETENTION_DAYS`, avis 2026-07-08) ; pas de choix « 6 / 12 mois » contrairement à la maquette IT-data. Hébergement : Émirats arabes unis, Oracle Cloud (déjà tranché dans le PRD), affiché sur `/it/data`. Reste : libellés du droit applicable (AE, SA) à faire relire par le juridique | — | — |
| Q22 | ~~Qui peut modifier le graphe de compétences~~ **Tranché le 2026-12-12** : le super admin seul, pour l'instant (import de programmes F5). L'ouverture à l'admin pédagogique école viendra plus tard | — | — |
| Q23 | ~~Les devoirs maison comptent-ils dans la mesure~~ **Tranché le 2026-12-12** : oui, comme en classe. La source (`home`) est enregistrée sur chaque réponse pour pouvoir changer la pondération plus tard | — | — |
| Q24 | ~~IA pour transformer programmes et documents en compétences et exercices~~ **Tranché le 2026-12-12** : oui, avec revue humaine et linguistique, jamais sur des données d'élève ; réglage par école dans les paramètres IT admin, désactivé par défaut. Réglage livré en G5 (`school.ai_import_enabled`, migration 0038, admin IT ou super admin seulement) ; l'import lui-même viendra en F5 | — | Reformuler l'invariant 2 de `CLAUDE.md` à F5 |
| Q25 | ~~Ordre de la phase F~~ **Tranché le 2026-12-12** : espace super admin et devoirs sur les maths d'abord, puis multi-matières et import, puis ouverture aux écoles. Amendé le même jour : la refonte UI (phase G) passe avant F2 | — | — |
| Q26 | ~~Affichage des noms d'élèves aux enseignants~~ **Tranché le 2026-12-12** : le prénom vient de l'IdP de l'école (claim OIDC à la connexion, annuaire à la synchro roster), visible des seuls comptes de l'école, jamais envoyé au moteur ni à une IA ; repli sur le code. Ticket G0 | — | Relecture juridique PDPL `[À CLARIFIER]` |
| Q27 | Rôle `group_admin` (groupe scolaire) : absent de la liste cible de personas du 2026-12-12 | F1 | Conservé tel quel `[À CLARIFIER]` |
| Q28 | Le réglage IA de l'IT admin s'applique-t-il aussi aux exercices issus de l'IA servis aux élèves de l'école, ou seulement à l'import de ses documents ? | F5 | Seulement à l'import de documents de l'école `[À CLARIFIER]`. F5 livré avec un import réservé au super admin : le réglage n'a pas encore d'effet |
| Q29 | ~~Le super admin agit-il dans les classes ou consulte-t-il seulement ?~~ **Tranché le 2026-12-12** : il agit comme l'enseignant (check-in, leçon enseignée) ; chaque ouverture est journalisée | F2 | — |
| Q30 | ~~Motif d'accès et accès temporaire de 8 h pour ouvrir une école (référence console) ?~~ **Tranché le 2026-12-12** : pas de motif ; accès ouvert au super admin, tracé | F2b | — |
| Q31 | Une école peut-elle brancher sa propre IA (sa clé, son fournisseur) ? Qui porte le traitement des données (accord de sous-traitance, hébergement du fournisseur), quels fournisseurs accepter (Anthropic seul, ou aussi d'autres) et pour quels usages (import de ses documents, propositions d'exercices) ? | F5/F6 | Table `ai_credential` prête (portée `school`), aucun écran `[À CLARIFIER]` |

### Q32 · Seuil de maîtrise et niveau de départ selon la classe (2026-12-13) — **tranché le 2026-12-13**

Décision : seuil et départ propres à chaque compétence. Le moteur part de la difficulté de
référence de la compétence (`engine.service.start_ability`) ; toute la restitution lit un niveau
relatif (`restitution.mastery.rel`) : « maîtrisé » = niveau ≥ difficulté de la compétence (marge
nulle, même exigence qu'avant pour les fractions). Le prérequis « clairement échoué » du moteur
se lit aussi par rapport à la compétence (`CompetencyState.prior`). Test :
`tests/test_mastery_relative.py`. À recalibrer sur de vraies réponses (marge, `MASTERY_MARGIN`).

Constat d'origine :

Constat en ajoutant une classe par matière : le moteur part de 1 500 points pour chaque élève et
juge « maîtrisé » à partir de 1 500 (`diagnosis.MASTERY_ELO`, calé sur les fractions de 4e). Or la
difficulté des questions des banques va d'environ 1 100 (maternelle) à 2 300 (12e). Conséquences :
au lycée, il faut beaucoup de réponses avant qu'une compétence passe « mesurée », et les niveaux
restent proches de 1 500 ; en maternelle, une compétence jamais réussie paraît « probablement
maîtrisée » au départ. Dans la démo, les classes de 9e à 12e ont des priorités mais presque aucune
compétence « mesurée ».

Recommandation : niveau de départ et seuil de maîtrise relatifs à la compétence (sa difficulté a
priori, `competency.difficulty_prior`, déjà calibrée par classe et trimestre dans les banques), au
lieu d'une constante. Change la mesure de toutes les classes : à décider, puis recalibrer sur de
vraies réponses.

### Phase J — connecteur d'assistants (2026-12-14)

| # | Question | Bloque | Proposition par défaut |
| --- | --- | --- | --- |
| Q33 | ~~Serveur d'autorisation OAuth~~ **Tranché le 2026-12-15** : dans l'API. Il s'appuie sur les comptes, les rôles et l'isolation entre écoles d'Atlas, et vérifie les deux accords à chaque requête ; Keycloak aurait demandé un second annuaire à tenir à jour | J1 | Revue sécurité humaine avant ouverture |
| Q34 | ~~SDK MCP officiel ou point d'entrée écrit à la main~~ **Tranché le 2026-12-15** : écrit à la main dans FastAPI, outils seuls, sans état, testé en Python 3.9 | J2 | À réévaluer si la CI passe en 3.10 ou si un fournisseur exige un flux (J6) |
| Q35 | ~~Enseignant en offre gratuite~~ **Tranché le 2026-12-14** : inscription libre d'un enseignant individuel, espace personnel, élèves à carte (phase K, `19-enseignant-individuel-ai-pass.md`). Sans admin IT, l'enseignant active seul le connecteur | — | — |
| Q36 | Des agrégats tirés de réponses d'élèves partent vers l'assistant de l'enseignant, hébergé hors des Émirats : formulation de l'invariant 2, mention sur la page conformité, PDPL | J4 | Relecture juridique avant J4 ; l'admin IT voit la mention en activant le connecteur |
| Q37 | Offres gratuites de ChatGPT et comptes scolaires de Gemini : connecteur personnalisé autorisé ? Licence exacte pour Copilot ? | J6 | Vérifier sur de vrais comptes ; le mode sans connecteur (J5) couvre le reste |

### Phase K — enseignant individuel et crédits IA (2026-12-14)

| # | Question | Bloque | Proposition par défaut |
| --- | --- | --- | --- |
| Q38 | Textes juridiques reçus le 2026-12-14 (`docs/juridique/`), projet à faire relire par un avocat. Le texte de la case d'attestation de l'enseignant n'y figure pas : proposition tirée de l'article 2 des CGU (« majeur », « dans le cadre de son activité d'enseignement », autorisé à inscrire ses élèves) | K2 | Faire valider la phrase `ind.signup.attest` et les traductions anglaise et arabe |
| Q39 | Forme du compte d'un élève à carte | K4 | Un `app_user` technique sans e-mail réel, rôle `student`, pour ne pas retoucher le cœur des droits |
| Q40 | ~~Durées~~ **Tranché le 2026-12-14** : comptes d'élèves jusqu'au 15 août de chaque année (valeur réglable) ; l'enseignant vide ses élèves et garde ses exercices ; déconnexion après 1 h d'inactivité ; lien et code 15 minutes | — | — |
| Q41 | ~~Seuil et fuseau~~ **Tranché le 2026-12-14** : solde total ≤ 20 % du forfait mensuel ; recharge à l'heure des Émirats | — | — |
| Q42 | ~~Longueur d'un document, pièce jointe~~ **Tranché le 2026-12-14** : pas de plafond de pages, 3 crédits quelle que soit la longueur ; une demande avec pièce jointe = 3 crédits | — | K0 mesure le coût réel |
| Q43 | Stripe retenu le 2026-12-14 (société française, AED seulement). Reste : TVA aux Émirats pour un vendeur étranger, mentions des reçus et factures, virements en AED | K7 | Avec un expert-comptable, avant K7 |
| Q44 | ~~Rattachement à l'école~~ **Tranché le 2026-12-14** : rapprochement des élèves à la main par l'enseignant ; « Later » sans limite ; école reconnue par le domaine de l'e-mail, une adresse personnelle crée un compte individuel | — | — |
| Q45 | ~~Crédits à la suppression du compte~~ **Tranché le 2026-12-14** : perdus, aucun remboursement ; reçus gardés | — | — |
| Q46 | ~~Prix définitifs des AI Pass (AED 55 et AED 550 sont des prix de départ)~~ **Tranché le 2026-12-15** : on garde AED 55 et AED 550.  | K7 | À fixer après la mesure K0 |
| Q47 | ~~Réponse inutilisable~~ **Tranché le 2026-12-14** : seule une réponse vide n'est pas débitée ; une réponse hors sujet l'est | — | — |
| Q48 | ~~Clé de l'école~~ **Tranché le 2026-12-14** : au minimum Claude et ChatGPT à la livraison de K10 ; Gemini et Copilot (Azure OpenAI) ensuite | — | — |
| Q49 | ~~Apple et UAE PASS~~ **Tranché le 2026-12-14** : plus tard dans la feuille de route | — | — |
| Q50 | ~~Nom de l'offre gratuite~~ **Tranché le 2026-12-14** : Atlas One | — | — |
| Q51 | ~~Écoles déjà clientes~~ **Sans objet** (2026-12-14) : pas encore d'école cliente, les crédits s'appliquent dès le départ | — | — |

### Phase L — page d'accueil du site (2026-12-14)

| # | Question | Bloque | Proposition par défaut |
| --- | --- | --- | --- |
| Q52 | ~~Prix du pilote sur le site~~ **Tranché le 2026-12-14** : aucun prix affiché tant qu'il n'est pas fixé | — | — |
| Q53 | ~~Réservation de démo~~ **Tranché le 2026-12-14** : le Calendly d'Atlas, dans la page `/demo` (remplace le formulaire d'abord retenu) | — | — |
| Q54 | ~~Essai sans compte~~ **Tranché le 2026-12-14** : visite en images au lancement ; séance de démonstration publique ensuite | — | — |
| Q55 | ~~Pilote offert à trois enseignants~~ **Tranché le 2026-12-14** : phrase retirée tant que ce n'est pas décidé | — | — |

### Écarts entre les textes juridiques du 2026-12-14 et l'application (K2)

Le texte est repris tel quel. Ces points sont à trancher avec l'avocat : corriger le texte, ou faire évoluer l'application.

| # | Question | Bloque | Proposition par défaut |
| --- | --- | --- | --- |
| Q56 | Élèves d'un enseignant individuel : qui est responsable de leurs données, et combien de temps durent leurs comptes | K4 | **Tranché le 2026-12-14** : l'établissement scolaire de l'enseignant reste responsable du traitement, l'enseignant agit pour son compte, Atlas est sous-traitant (modèle des notices de Canva Education, non relues ici : l'hôte n'est pas joignable depuis la session). Ajouté à la notice (§1, §2, §7, §9), aux CGU (§2) et à l'attestation de l'inscription, dans les trois langues. Carte valable jusqu'au 15 août. Reste Q63 |
| Q57 | « Double authentification pour les personnels » (§8) : l'application la délègue au fournisseur d'identité et ne la garantit pas (lien magique, comptes individuels) | Lancement | Reformuler le texte |
| Q58 | Sous-traitants (§5) : Microsoft n'y figure pas alors que « Continuer avec Microsoft » est proposé ; Calendly y figure, à juste titre depuis L3 | Lancement, L3 | Ajouter Microsoft |
| ~~Q59~~ | Durées (§7) appliquées par le code | K8, exploitation | **Fait le 2026-12-15** : `scripts/apply_retention.py` (cron `deploy/prod/retention_policy.cron`, chaque nuit) — compte individuel effacé après 24 mois d'inactivité, e-mail d'avertissement 30 jours avant (EN/AR), une connexion l'annule ; journal d'audit à 12 mois, sauf école sous conservation légale. `[À CLARIFIER]` élève qui quitte une école cliente : le code l'efface 30 jours après son retrait (`purge_retention.py`, plafond fixé en juillet), plus tôt que le texte (« fin de l'année scolaire suivante ») ; proposition : garder le code, plus protecteur, et corriger le texte |
| ~~Q60~~ | AI Pass réservé aux acheteurs résidant hors de l'Union européenne (CGV §2) | K7 | **Fait le 2026-12-15** : « Where you live » est demandé à l'achat, sans présélection d'après la classe, parmi les pays de vente seulement (Union européenne exclue côté serveur) ; la réponse est gardée sur la commande |
| Q61 | « Atlas est immatriculé auprès de la FTA et facture la TVA de 5 % » (CGV §4) : à n'afficher qu'une fois l'immatriculation faite | K7 | Vérifier avec l'expert-comptable |
| Q62 | Traductions anglaise et arabe des textes : traductions de courtoisie écrites sans juriste ; la page dit qu'il s'agit d'une traduction de l'original français | Lancement | Relecture par l'avocat et la linguiste ; décider quelle version fait foi |
| Q63 | L'établissement est désigné responsable des données des élèves d'un enseignant individuel, mais il ne signe rien : l'enseignant l'engage par une case cochée. Atlas n'a pas d'accord de traitement des données (DPA) accepté à l'inscription, alors que le modèle pris en référence en intègre un. La notice dit que les données d'un élève sont effacées quand l'enseignant le retire ou vide son groupe : aucun effacement automatique au 15 août n'existe dans le code (la carte cesse seulement de marcher) | Lancement | Faire écrire un DPA par l'avocat et le faire accepter à l'inscription ; décider d'un effacement automatique après le 15 août (K8) |
| Q64 | ~~La notice (§2, « Visiteurs et prospects ») cite l'« inscription à la liste d'attente » : il n'y en a pas, l'inscription est ouverte. Elle est maintenant affichée telle quelle sur le site (`/data`, `/legal/privacy`)~~ **Tranché le 2026-12-15** : la liste d'attente n'existe plus, retirée de la notice (fr, en, ar) et de sa copie sur le site.  | Lancement, L5 | Retirer la mention du texte, puis `npm run sync-legal` |
