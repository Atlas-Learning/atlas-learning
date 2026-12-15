# 19 — Enseignant individuel et crédits IA (phase K)

Décisions du fondateur des 14 décembre 2026, brief « AI Pass et crédits IA · récapitulatif pour la tech » (même jour) et maquettes B2C (`maquettes/b2c/`, 44 écrans, `INVENTAIRE.md`). Tickets : `04-plan.md`, phase K. Rien n'est codé à cette date.

## Principe

Atlas ouvre une seconde porte, à côté de la vente aux écoles : un enseignant crée seul un compte gratuit depuis le site, installe sa classe et fait travailler ses élèves. L'objectif est l'adoption par le terrain ; quand plusieurs enseignants d'un établissement l'utilisent, l'école devient cliente.

L'IA se vend en **crédits IA**, seule monnaie visible. Seuls l'assistant d'exercices (I6) et la lecture de documents par l'IA (I3) en consomment ; le reste d'Atlas est gratuit.

## Offre gratuite

- Un groupe d'élèves, 100 élèves au plus.
- Toutes les matières pour ce groupe.
- La boucle complète de l'enseignant.
- 15 crédits IA par mois ; des AI Pass pour en avoir plus.
- Pas de vues d'école (direction, département, groupe, admin IT), pas d'accès parent dans cette première version.

## Architecture

### Un espace personnel = une organisation, une école

À l'inscription, Atlas crée une `organization` (`org_type = "individual"`), une `school` et, à l'installation, les classes. Toutes les tables portent déjà `school_id` : isolation (invariant 7), droits, export et effacement fonctionnent sans changement.

- **Droits de l'offre** : une seule fonction (`src/licensing/`) dit ce qu'un compte peut faire : nombre de groupes, d'élèves, forfait de crédits, qui achète. Appliquée côté serveur, exposée par `GET /me`.
- **Un groupe, plusieurs matières** : une classe porte une seule matière (`Classroom.subject`). Le groupe d'élèves est unique ; « ajouter une matière » (B6) crée une classe de plus au-dessus des mêmes élèves (`student_classroom`). Le plafond compte les élèves du groupe, pas les classes.
- **Sans admin IT** : l'enseignant individuel règle lui-même ce que l'admin IT règle dans une école (IA activée d'office, bornée par les crédits). Règle écrite sur `org_type`, sans lui donner le rôle `it_admin`.
- **Équipe Atlas** : les espaces individuels sont filtrés à part dans la console et dans « Écoles et pilotes » ; plusieurs inscrits d'un même domaine e-mail y remontent comme signal commercial.

### Connexion de l'enseignant

Trois moyens au lancement : Google, Microsoft, lien reçu par e-mail avec un code à 6 chiffres. Apple ensuite. UAE PASS est déjà codé (`src/rbac/oidc.py`) : à activer si l'enrôlement comme fournisseur de service aboutit.

Trois chantiers de sécurité **avant** d'ouvrir l'inscription :

1. **Identité ancrée sur le fournisseur, pas sur l'e-mail.** Aujourd'hui `oauth_callback` retrouve le compte par e-mail, et `oidc.extract_email` accepte un e-mail sans preuve de vérification (repli sur `preferred_username`). Ouvert à tous les tenants Microsoft, cela permettrait d'entrer dans un compte existant, super admin compris. Nouvelle table d'identités (fournisseur, émetteur, sujet → compte) ; un e-mail n'est cru que si le fournisseur le déclare vérifié, sinon il est confirmé par lien. Lecture du code, non testé.
2. **Microsoft multi-tenant.** L'émetteur d'un jeton dépend du tenant ; la validation actuelle compare à un émetteur fixe.
3. **Limitation de débit.** L'API n'en a aucune. Nécessaire sur l'inscription, l'envoi de liens, la saisie de codes et la connexion des élèves.

Les sessions durent une heure (`make_token`). Avec un lien magique, il faut un renouvellement : jeton de rafraîchissement tournant, révocable.

**Les écoles clientes restent en SSO seul.** Un e-mail d'un domaine client (`organization.domain`) ne peut ni créer un compte individuel ni recevoir de lien magique : l'écran renvoie vers la connexion de l'école. L'engagement pris auprès des DSI (`02_technique/SSO-Perimetre.md`, « pas de comptes directs ») tient.

Le lien magique reprend la mécanique des parents : jeton à usage unique (`src/rbac/single_use.py`), page de confirmation qui demande un clic (anti-préchargement), réponse constante.

### Élèves : comptes à carte

L'enseignant colle sa liste ou dépose un CSV ; Atlas crée un compte par élève et des cartes imprimables.

- **Ce qu'Atlas garde** : le prénom, plus une initiale quand deux élèves portent le même prénom. Le nom de famille est retiré **dans le navigateur**, avant tout envoi. Même engagement que G0 / Q26. On dit « sans e-mail », jamais « anonyme ».
- **Deux secrets** : le QR porte un long jeton aléatoire, révocable ; l'identifiant (`KXTP-23` : quatre lettres, deux chiffres) et le code à 6 chiffres servent de secours. Alphabet sans 0, O, 1, l, I. Toujours de gauche à droite, en chiffres occidentaux.
- **Réaffichage** : l'enseignant réaffiche une carte (code chiffré au repos, comme `src/imports/credentials.py`) ; « Nouvelle carte » invalide l'ancienne aussitôt.
- **Essais** : limités par identifiant et par appareil ; au-delà, « Demande à ton enseignant ».
- **Rattachement** : l'élève connecté est dans la classe ; un check-in ouvert s'affiche seul, sans code de séance (comme les devoirs, F3).
- **Appareil partagé** : « C'est bien toi ? » après le scan, « Se déconnecter » en action principale à la fin, déconnexion après inactivité.
- **Réservé aux espaces individuels.** Les écoles clientes gardent le SSO.
- **Responsable des données** (décision du 2026-12-14) : l'établissement scolaire de l'enseignant ; l'enseignant agit pour son compte et l'atteste à l'inscription ; Atlas est sous-traitant. Reste à écrire : l'accord de traitement des données (Q63).
- **Côté code** : un compte technique par élève (`app_user` sans e-mail réel, rôle `student`), pour ne pas retoucher le cœur des droits (`get_context`, `build_user_context`). `[À CLARIFIER]` Q39 : forme de ce compte.

### Crédits IA

Règles du brief :

| Action | Prix |
| --- | --- |
| Une demande à l'assistant d'exercices | 1 crédit |
| Un document lu pour en tirer des exercices | 3 crédits, quelle que soit sa longueur |
| Tout le reste, y compris écrire un exercice et les variantes (I7) | gratuit |

- **Deux réserves, un chiffre** : le forfait du mois (15 pour un individuel, 100 pour un enseignant d'école cliente), rechargé le 1er, non reportable, consommé en premier ; les crédits achetés, valables 12 mois, consommés ensuite, le lot qui expire le plus tôt d'abord.
- **Registre en ajout seul** : forfait attribué, achat, transfert, débit, expiration. Le solde se calcule depuis le registre, réserve par réserve. Jamais de solde stocké qu'on modifie.
- **Débit au résultat, idempotent** : rien n'est débité si l'appel échoue ; l'échec apparaît à 0 dans l'historique. Une clé par appel empêche le double débit.
- **Contrôle avant l'action** : solde insuffisant = bouton désactivé avant l'appel, manque chiffré.
- **Seuil « bientôt à sec »** : 20 %. `[À CLARIFIER]` Q41 : de quoi (la maquette donne 3 sur 15).
- **Un seul point de comptage** : le client d'IA (`src/imports/ai.py`, `AnthropicImportClient`). Aujourd'hui aucun appel n'est mesuré : c'est la première brique (K0). L'IA du staff Atlas (imports F5, propositions F6, évaluateur H) est mesurée mais jamais débitée.
- **À sec** : le travail en cours est gardé. Individuel : quatre sorties de même visibilité (AI Pass, attendre, son propre assistant, écrire à la main). École : attendre, ou en parler à la direction ou à l'IT ; aucune demande dans l'app.
- **« Utiliser son propre assistant »** : au lancement, copie de la demande à coller ailleurs. C'est le « mode sans connecteur » de la phase J (J5) ; le connecteur MCP vient ensuite, à la place prévue dans « Mon compte ».

### AI Pass et paiement

| Pass | Crédits | Prix de départ | Qui achète |
| --- | --- | --- | --- |
| Enseignant | 100 | AED 55, taxes comprises | L'enseignant individuel |
| École | 1 000 | AED 550, taxes comprises | L'IT ou l'administration de l'école, par quantité |

- Achat unique, sans abonnement, valable 12 mois.
- **Paiement hébergé** : Atlas ne voit jamais la carte. Le prestataire reste derrière une seule porte : une confirmation vérifiée et idempotente ajoute un lot au registre. Changer de prestataire ne touche pas le reste.
- **Quatre retours** : réussi, refusé, en attente, abandon.
- **Reçus** numérotés, envoyés par e-mail, téléchargeables ; facture au nom de l'établissement pour l'école.
- La société qui vend est française. `[À CLARIFIER]` Q43 : prestataire et TVA (Émirats, Arabie saoudite), avec un comptable.

### École cliente

- **Cagnotte du mois** = enseignants × 100, plus les AI Pass école valables. Part par défaut de 100 par enseignant le 1er, sans action de l'IT.
- **Transferts** par l'IT ou l'administration, entre enseignants ou depuis le pass de l'école ; les deux enseignants sont prévenus ; journal d'audit.
- **Suivi par enseignant** : attribué, consommé, restant, dernière utilisation, signal sous 20 %. C'est de l'usage, pas un résultat : compatible avec l'invariant 4, à condition de ne jamais le croiser avec des résultats d'élèves.
- **Clé de l'école** (Q31) : l'école branche sa propre clé ; les crédits ne s'appliquent plus, les compteurs disparaissent. La table `ai_credential` a déjà la portée `school`, sans écran.
- Écrans 64 à 72 (page 13 du canevas) : `maquettes/b2c/credits-ecole/*.dc.html`, source du canevas (format décrit dans `maquettes/README.md`). L'enseignant d'école a sa page « My AI use » (solde, historique, crédits reçus de l'école).

### Passage à l'école

Quand l'école devient cliente, l'enseignant se voit proposer de rattacher sa classe (« Link my class » ou « Later »), jamais imposé. Techniquement, l'école personnelle change d'organisation ; ses crédits achetés restent les siens. `[À CLARIFIER]` Q44 : rapprocher ses élèves à carte de ceux de l'annuaire, et reconnaître un enseignant inscrit avec une adresse personnelle.

## Écrans

| Parcours | Écrans | Fichiers de `maquettes/b2c/` |
| --- | --- | --- |
| A · Inscription et connexion | A1 à A4, états | `A1…`, `A2…`, `A3…`, `A4…`, `AEtats` |
| B · Installer sa classe | B1 à B6, feuille A4, états | `B1…` à `B6…`, `B3FeuilleA4DesCartes`, `BEtats` |
| C · L'élève | C1, C2, C4 en trois âges, C3, états | `C1…` à `C4…`, `CEtats` |
| D · Crédits et AI Pass | D1 à D6, états | `D1…` à `D6…`, `DEtats` |
| E · Compte et école | E1 à E4, états | `E1…` à `E4…`, `EEtats` |
| E-mails | lien avec code, bienvenue, reçu, école | `LesQuatreEMails` |

Les écrans sont en anglais ; trois seulement existent en arabe (A1, C1, D4) et la carte. L'arabe des autres suit la règle habituelle : proposé dans `web/lib/i18n-screens/`, relu par le linguiste (`07-tests-beta.md`).

## Écarts relevés entre les maquettes et l'app

Ce que la lecture des écrans fait ressortir, en plus des 15 suppositions du designer (toutes reprises dans « Décisions complémentaires ») :

- **B1** propose toutes les matières à un Grade 4 ; plusieurs banques ne couvrent pas ce niveau (physique 9–12, études commerciales 9–10…). L'app ne proposera que les matières qui ont des compétences pour le niveau choisi.
- **B1** : l'éducation islamique s'ajoute « sans questions » ; conforme à l'app (banque hors mesure, relecture qualifiée).
- **B4** : colonne « Signed in / Not yet » : demande la date de première connexion de l'élève.
- **B4** : retrait d'un élève, « [What is kept, and for how long] » : la règle existante s'applique (effacement, plafond de 30 jours).
- **B5** : « I have handed them out » est déclaratif : un simple drapeau.
- **C3** : « 8 tiles », tuiles « Not explored » : écarts déjà listés dans `17-maquettes-v3-ecarts.md`, pas propres au B2C.
- **C4** : déconnexion après « [n] minutes » : valeur à fixer (Q40).
- **D** : un document coûte 3 crédits quelle que soit sa longueur, alors que le dépôt accepte 20 Mo : coût réel non borné (Q42).
- **D** : une page jointe à une demande à l'assistant : 1 ou 3 crédits ? (Q42)
- **E3** : le formulaire « Tell us about your school » arrive dans les demandes de support existantes (`src/api/routers/requests.py`).
- **E4** : l'e-mail dit « votre compte utilise une adresse de l'école » : ne couvre pas un enseignant inscrit avec une adresse personnelle (Q44).
- **E1** : « Type DELETE to confirm » ; crédits perdus sans remboursement, à valider par le juridique.

## Invariants touchés

- **Invariant 2** : inchangé sur le fond. L'IA reste côté enseignant, hors runtime élève ; le réglage « admin IT » devient « admin IT, ou l'enseignant lui-même dans un espace individuel ». À reformuler dans `CLAUDE.md` à K2.
- **Invariant 4** : le suivi des crédits par enseignant est de l'usage ; aucun résultat par enseignant.
- **Invariant 5** : inchangé ; la projection reste anonyme.
- **Invariant 7** : chaque nouvel endpoint a son test d'accès croisé, y compris entre deux espaces individuels.
- **Invariant 9** : pas de rouge, de teal ni d'ambre pour un solde.
- **Invariant 10** : aucune promesse d'efficacité dans les textes d'inscription ni d'achat.
- **Engagement DSI** : comptes à mot de passe et liens magiques réservés aux espaces individuels.

## Hors code

- Conditions d'utilisation et attestation de l'enseignant (il est autorisé à inscrire ses élèves) : sans contrat d'école, c'est le premier risque juridique.
- TVA et entité qui encaisse : avec un expert-comptable.
- Remboursement des crédits à la suppression du compte.

## Décisions complémentaires (2026-12-14, réponses du fondateur)

**Connexion**
- Lien magique et code : 15 minutes, usage unique.
- Un enseignant d'une école cliente peut créer un compte individuel avec une adresse personnelle. L'école cliente n'est reconnue que par le domaine de l'e-mail.
- Un enseignant peut avoir plusieurs comptes individuels (plusieurs adresses), donc plusieurs forfaits gratuits : accepté.
- Adresse de contact : `contact@atlaslearning.ae`.

**Élèves**
- Les comptes d'élèves durent jusqu'à la fin de l'année scolaire. Au changement d'année, l'enseignant vide ses élèves et garde ses exercices.
- Déconnexion automatique après 1 heure d'inactivité.
- Identifiant de 4 lettres et 2 chiffres, code à 6 chiffres, sans 0, O, 1, I, l : validé. Carte de 90 × 48 mm, 10 par feuille A4.
- Pas d'accès parent pour un enseignant individuel.

**Crédits**
- « Bientôt à sec » : solde total ≤ 20 % du forfait mensuel (3 sur 15, 20 sur 100).
- Une demande à l'assistant avec une pièce jointe coûte 3 crédits.
- Pas de plafond de pages par document : 3 crédits quelle que soit la longueur. K0 mesurera ce que cela coûte.
- Recharge du 1er à l'heure des Émirats, pour tous.
- Seule une réponse vide (rien ne s'affiche) n'est pas débitée, comme un appel en échec. Une réponse hors sujet est débitée ; pas de remboursement à la demande.

**AI Pass et paiement**
- Prestataire : Stripe, compte de la société française. Atlas porte donc la TVA du pays de l'acheteur (Q43, expert-comptable).
- Devise : AED seulement.
- Aucun remboursement. Crédits restants perdus à la suppression du compte ; les reçus sont gardés.
- AI Pass école : carte (crédits ajoutés aussitôt) ou facture et virement (crédits ajoutés à la réception, saisie par l'équipe Atlas dans la console). Achat par l'admin IT ou la direction.

**Passage à l'école**
- Rapprochement des élèves à la main, par l'enseignant.
- « Later » sans limite : l'enseignant garde son compte individuel et ses 15 crédits.

**Clé de l'école**
- Fournisseurs acceptés : Claude, ChatGPT, Gemini, Copilot. **Au minimum Claude et ChatGPT (clé OpenAI) à la livraison de K10** ; Gemini et Copilot ensuite. Aujourd'hui le client d'IA ne parle qu'à Anthropic (`AnthropicImportClient` : sortie imposée par schéma, PDF et images en entrée). Chaque fournisseur de plus demande son client, ses tests de lecture de documents et de sortie structurée ; « Copilot » passe par Azure OpenAI (adresse, déploiement, clé), pas par une clé simple. 

**Arabe**
- La tech propose l'arabe de tous les écrans ; la linguiste relit.

**Calendrier**
- Le produit n'est pas encore en service : la nouvelle page d'accueil sort quand toute la phase K est livrée, AI Pass compris. Ordre des tickets inchangé (K0 à K12), puis la phase J.
- Il n'y a pas encore d'école cliente : les crédits s'appliquent à tous dès le départ, sans transition à gérer.

**Offre et calendrier scolaire**
- L'offre gratuite s'appelle **Atlas One**.
- Fin des comptes d'élèves : le **15 août** de chaque année, pour tous. La classe aux Émirats finit début juillet (2 juillet 2027 pour 2026-2027) ; la marge laisse l'été. Valeur réglable.
- Apple et UAE PASS : plus tard dans la feuille de route.
- TVA : portée par Atlas avec Stripe ; modalités avec l'expert-comptable avant K7.
