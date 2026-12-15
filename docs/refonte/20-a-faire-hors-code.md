# 20 — À faire hors du code (phase K)

Ce que le code attend de l'extérieur : comptes à ouvrir, clés à saisir, réglages sur des plateformes, avis à obtenir. Rien de ceci ne se fait depuis le dépôt. Tenu à jour à chaque ticket de la phase K ; une ligne cochée se retire.

Aucune clé ne s'écrit dans le dépôt ni dans une conversation : elles vont dans le fichier d'environnement du serveur (`deploy/prod/`).

## 1. Paiement des AI Pass (K7)

Sur Stripe, compte de l'entreprise française :

- [ ] Ouvrir le compte et l'activer (identité, RIB, activité).
- [ ] Vérifier que le compte peut encaisser en dirhams (AED) et dans quelle devise il reverse ; noter les frais de change.
- [ ] Créer la clé secrète **de test**, puis la clé **de production**. Les saisir sur le serveur : `STRIPE_SECRET_KEY`.
- [ ] Déclarer le point d'arrivée des messages (webhook) : `https://<domaine de l'app>/api/payments/stripe/webhook`, événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`. Saisir son secret : `STRIPE_WEBHOOK_SECRET`.
- [ ] Régler le nom affiché sur la page de paiement et sur le relevé bancaire (« Atlas Learning »), le logo, l'adresse de contact.
- [ ] Activer les moyens de paiement voulus (carte ; Apple Pay et Google Pay si souhaité).
- [ ] Jouer un vrai paiement de test de bout en bout avec les clés de test (carte `4242…`), puis un refus et un abandon. Tant que ce n'est pas fait, seul le prestataire **simulé** a été essayé.
- [ ] Si un moyen de paiement différé est activé (virement), rejouer un paiement « en attente » qui aboutit plus tard : le code le prévoit, il n'a été essayé qu'avec le prestataire simulé.

Avec l'expert-comptable (Q43, Q60, Q61) :

- [ ] TVA aux Émirats pour un vendeur français de services numériques à des particuliers : faut-il s'immatriculer auprès de l'autorité fiscale (FTA), et à partir de quand ?
- [ ] Une fois immatriculé : poser `ATLAS_VAT_REGISTERED=1` sur le serveur. L'écran et le reçu affichent alors « TVA incluse (5 %) ». Sans ce réglage, le reçu dit « aucune TVA facturée ».
- [ ] Mentions obligatoires du reçu (numéro de TVA émirien, mention française de franchise en base, numérotation). Le reçu actuel reprend les mentions légales du site.
- [ ] Le prix reste-t-il AED 55 taxes comprises, ou AED 55 plus 5 % ?
- [ ] Ouvrir d'autres pays que les Émirats : `ATLAS_PASS_COUNTRIES=AE,SA,…` (l'Union européenne reste fermée quoi qu'il arrive). Chaque pays a sa TVA.
- [ ] Comptabilité : les achats sont dans la table `ai_pass_order` (numéro de reçu, montant, date). Décider de l'export attendu.

Pour le pass d'école payé par virement (K9) :

- [ ] Coordonnées bancaires à faire figurer sur la facture : variable `ATLAS_BANK_DETAILS` du serveur (IBAN, banque, titulaire). Sans elle, la facture demande à l'école de répondre pour les recevoir.
- [ ] Qui, dans l'équipe, relève les virements et les constate dans la console (écran « AI settings », « invoices waiting for a transfer »), et sous quel délai.
- [ ] Facture d'école : mentions, numéro fiscal de l'acheteur, autoliquidation de la TVA pour un établissement immatriculé (CGV §4).

## 2. Connexion (K1 à K3)

- [ ] **Google** : créer l'application OAuth (écran de consentement, domaine vérifié), ajouter l'adresse de retour `https://<domaine>/api/oauth/google/callback`. Saisir `OIDC_GOOGLE_CLIENT_ID` et `OIDC_GOOGLE_CLIENT_SECRET`.
- [ ] **Microsoft** : inscrire l'application dans Entra, « comptes de tout annuaire et comptes personnels », adresse de retour `https://<domaine>/api/oauth/microsoft/callback`. Saisir `OIDC_MICROSOFT_CLIENT_ID`, `OIDC_MICROSOFT_CLIENT_SECRET`, `OIDC_MICROSOFT_TENANT=common`.
- [ ] Microsoft, réglage facultatif : ajouter le claim `xms_edov` au jeton d'identité. Sans lui, une première connexion Microsoft est refusée et l'enseignant passe par le lien reçu par e-mail.
- [ ] Faire vérifier l'éditeur chez Microsoft et l'application chez Google, pour éviter l'écran « application non vérifiée ».
- [ ] Essayer une vraie inscription Google, une vraie Microsoft, un vrai lien par e-mail.

## 3. E-mails (K3, K7)

- [ ] Compte d'envoi (Postmark ou SMTP d'Oracle) et sa clé sur le serveur.
- [ ] Enregistrements SPF, DKIM et DMARC du domaine d'envoi, pour que le lien de connexion et le reçu n'arrivent pas en courrier indésirable.
- [ ] Adresse d'expéditeur et boîte `contact@atlaslearning.ae` relevée.

## 4. Serveur

- [ ] `ATLAS_SIGNUP_OPEN=1` pour ouvrir l'inscription : à ne poser qu'une fois le paiement, les textes juridiques et la revue sécurité faits.
- [ ] `WEB_BASE_URL` au domaine réel (liens des e-mails, QR des cartes, retour du paiement).
- [ ] `AUTH_SECRET` et `ATLAS_SECRETS_KEY` : les changer rend illisibles les cartes d'élèves et la clé d'IA déjà enregistrées. Les sauvegarder à part.
- [ ] Tâche planifiée du 1er : `scripts/refill_credits.py` (`5 20 28-31 * *` en UTC).
- [ ] Clé d'IA de production (écran « AI settings » du super admin), puis relever les coûts réels par demande et par document (K0) avant de figer les prix.
- [ ] Rejouer les migrations 0053 à 0060 sur une copie de la base Postgres avant la mise en ligne.

## 5. Juridique

- [ ] Invitation d'un collègue (K8) : Atlas écrit une fois à une adresse donnée par un tiers. Faire valider ce message et sa base légale.
- [ ] Délai de réponse annoncé aux demandes « Atlas pour mon école » : à décider, puis à écrire sur l'écran.

- [ ] Relecture par un avocat des CGU, CGV, notice de confidentialité et de leurs traductions (Q62).
- [ ] Accord de traitement des données accepté à l'inscription : l'établissement est désigné responsable des données des élèves, mais ne signe rien (Q63).
- [ ] Phrase d'attestation de l'enseignant et case « mise à disposition immédiate, pas de rétractation » de l'achat (CGV §6) : faire valider les deux formulations, en anglais et en arabe.
- [ ] Liste des sous-traitants : ajouter Microsoft et Stripe tels qu'utilisés, trancher Calendly (Q58).
- [ ] Mettre les durées de conservation annoncées en accord avec ce que fait le code (Q59, Q63).

## 6. À l'arrivée d'une école cliente (K11)

- [ ] Renseigner le domaine de l'organisation dans la console : c'est lui qui fait apparaître la proposition de rattachement chez les enseignants individuels de cette école.
- [ ] Lancer `scripts/notify_school_joined.py --domain <domaine>` pour les prévenir par e-mail (une seule fois chacun).

## 7. Vérifications humaines

Regroupées par ticket dans `07-tests-beta.md` : revue sécurité de la connexion et des cartes, essais sur de vraies tablettes et une vraie imprimante, relecture de l'arabe par la linguiste.

## Site public (phase L)

- [ ] Netlify : poser `NEXT_PUBLIC_APP_URL` si l'app n'est pas sur `https://app.atlaslearning.ae`.
- [ ] Ouvrir l'inscription (`ATLAS_SIGNUP_OPEN=1`) avant de fusionner la nouvelle page dans `main` : la fusion la publie.
- [ ] Décider du prix du pilote et du délai de réponse aux écoles : ni l'un ni l'autre n'est affiché.

### Calendly (démo d'école, L3)

- [x] Lien de l'événement fourni le 2026-12-14 et branché (`site/src/lib/config.ts`). Pour en changer sans toucher au code : variable du dépôt GitHub `NEXT_PUBLIC_CALENDLY_URL` (même endroit pour `NEXT_PUBLIC_APP_URL` ; pas dans Netlify, le build se fait dans GitHub Actions).
- [x] L'événement dure 30 minutes et le site annonce 20 : marge voulue (décision du 2026-12-14).
- [ ] Régler l'événement : fuseau des Émirats, réservation au plus tard la veille, visioconférence.
- [ ] Ajouter deux questions à l'événement : « School » et « Your role » (la page annonce qu'elles sont posées).
- [ ] Autoriser l'affichage dans un cadre sur `atlaslearning.ae` si Calendly le demande, et relire son texte de confirmation.
- [ ] Juridique : Calendly est déjà dans la liste des sous-traitants de la notice ; vérifier l'accord de traitement des données avec lui.
- [ ] Juridique : les textes sont maintenant publics sur le site (`/legal/…`, `/data`) dès la fusion dans `main`. Relecture de l'avocat avant cette fusion ; retirer la « liste d'attente » de la notice (Q64).

## Connecteur d'assistants (phase J)

- [ ] Serveur : `CONNECTOR_PUBLIC_URL` seulement si l'API n'est pas servie sous `<app>/api` ; recharger Caddy (nouvelle règle `/.well-known/oauth-*`).
- [ ] Revue sécurité du serveur d'autorisation (J1) par une personne extérieure au développement.
- [ ] Juridique : mention à l'admin IT quand il autorise le connecteur, et page conformité (« l'assistant relève du contrat de l'école avec son fournisseur »).
- [ ] Juridique : depuis le 2026-12-15, un assistant distribue des exercices à une classe sans clic dans Atlas (par défaut). Faire valider la répartition des responsabilités (l'enseignant est responsable de ce qu'il distribue), le texte de l'écran d'accord et de l'e-mail, et la mention dans les conditions d'utilisation (§5 dit que « l'enseignant relit et décide avant toute publication »).
- [ ] Décider si une école cliente doit avoir l'approbation dans Atlas activée par défaut (aujourd'hui : désactivée, l'admin IT peut l'imposer).
- [ ] Juridique (Q36) : le bilan agrégé pour les assistants est autorisé par défaut dans chaque école. Décider avec l'avocat s'il doit être coupé par défaut pour les écoles clientes, et ajouter la mention dans la notice de confidentialité (§4 dit que l'IA ne reçoit « jamais de donnée d'élève » : à préciser pour les totaux).
- [ ] Essai réel du connecteur (J6) : déployer l'app sur une adresse publique en https, créer un compte par assistant dans l'offre visée, dérouler `docs/refonte/21-essai-fournisseurs.md`.
- [ ] Microsoft : un tenant d'essai avec licence Copilot, et un compte sur le portail développeur pour enregistrer le client OAuth (`deploy/copilot-agent/README.md`).
- [ ] Ne rien annoncer par fournisseur sur le site tant que sa colonne de la grille n'est pas remplie.
