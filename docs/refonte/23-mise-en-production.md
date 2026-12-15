# 23 — Mise en production (Oracle Cloud, Émirats)

Feuille de route de la première mise en ligne de l'app sur `app.atlaslearning.ae`, décidée le 2026-12-15. Pas encore d'utilisateurs ni de prospection : on avance étape par étape, et chaque étape a un critère de fin vérifiable. Base existante : `04_code/deploy/prod/README-DEPLOY.md` (une VM OCI, Docker, Caddy, Postgres) et `04_code/deploy/infra/oci/` (Terraform).

Les cases `[À CLARIFIER]` sont des points à vérifier sur la documentation ou la console du fournisseur au moment de faire : rien n'a été vérifié sur un vrai compte.

## Vue d'ensemble

```
atlaslearning.ae (site, Netlify)          app.atlaslearning.ae (OCI, région EAU)
                                           Caddy :443 ──► frontend (Next.js)
                                                     └─► /api ──► backend (FastAPI) ──► Postgres
                                           OCI Vault (secrets)   OCI Object Storage (sauvegardes)
                                           OCI Email Delivery ou Postmark (e-mails)
Connexion : Google, Microsoft, lien par e-mail (+ SSO de l'école)       Paiement : Stripe
```

| Étape | Contenu | Qui | Durée indicative |
|---|---|---|---|
| P1 | Compte OCI, région, réseau, VM | Toi, puis Claude pour Terraform | 1 demi-journée |
| P2 | Secrets dans OCI Vault | Claude (script) + toi (valeurs) | 1 demi-journée |
| P3 | Domaine et DNS | Toi | 1 heure + propagation |
| P4 | Configuration de prod à jour (variables des phases J et K) | Claude | 1 jour |
| P5 | Premier déploiement, migrations, base vide | Claude + toi | 1 demi-journée |
| P6 | Connexion Google | Toi (console), Claude (essai) | 1 demi-journée |
| P7 | Connexion Microsoft | Toi (console), Claude (essai) | 1 demi-journée |
| P8 | E-mails | Toi (DNS, comptes), Claude (essai) | 1 jour + 2 semaines d'observation |
| P9 | Sauvegardes, surveillance, tâches planifiées | Claude | 1 jour |
| P10 | Stripe (clé de test, puis de production) | Toi (compte), Claude (essai) | 1 demi-journée |
| P11 | Revue de sécurité et ouverture | Claude Security + toi | 1 à 2 jours |

## P1 · Compte, région, réseau, VM

**Ce que c'est** : la machine qui fait tourner l'app, aux Émirats pour que les données d'élèves y restent.

À faire :
1. Créer le compte Oracle Cloud. **Région d'origine : `me-abudhabi-1` (Abou Dhabi) ou `me-dubai-1` (Dubaï).** Ce choix est définitif et l'offre gratuite n'existe que dans la région d'origine. Recommandation : Abou Dhabi, plus proche de l'ADEK, qui régule une partie des écoles visées ; les deux conviennent pour la résidence des données.
2. Activer la double authentification sur le compte administrateur Oracle, créer un second administrateur de secours (adresse différente), ne plus utiliser le compte racine au quotidien.
3. Lancer `deploy/infra/oci/` (Terraform) : réseau virtuel, sous-réseau public, groupe de sécurité (80 et 443 ouverts, 22 limité à ton adresse IP), VM `VM.Standard.A1.Flex` 2 OCPU / 12 Go, Ubuntu 22.04, disque de démarrage chiffré par une clé du Vault (P2).
4. Si la capacité A1 manque en EAU : réessayer un autre domaine de disponibilité ou plus tard ; à défaut, une forme payante x86 de taille équivalente.

**Fini quand** : `ssh` fonctionne depuis ton adresse seulement ; `nmap` depuis l'extérieur ne voit que 22, 80 et 443 ; la région affichée par `oci iam region-subscription list` est la région EAU choisie.

## P2 · Secrets : OCI Vault

**Ce que c'est** : un coffre où vivent les mots de passe et clés de l'app, au lieu d'un fichier `.env` en clair sur la VM.

**Plateforme proposée : OCI Vault, dans la même région EAU.** Raisons : les secrets restent aux Émirats comme les données, pas de fournisseur de plus à déclarer comme sous-traitant, clés maîtresses dans un module matériel (HSM) et journal d'accès dans l'audit d'Oracle. Les attestations de conformité d'Oracle pour ses régions EAU sont à relever sur sa page conformité au moment de faire `[À CLARIFIER]`.

À faire :
1. Créer un Vault et une clé maîtresse (HSM). Chiffrer avec elle le disque de la VM et le compartiment des sauvegardes (exigence déjà notée au §10 de `README-DEPLOY.md`).
2. Y ranger un secret par valeur sensible :

| Secret | Rôle | Qui le produit |
|---|---|---|
| `AUTH_SECRET` | signe les sessions | généré (32 octets aléatoires) |
| `ATLAS_SECRETS_KEY` | chiffre les cartes d'élèves et la clé d'IA en base | généré ; **le perdre rend ces données illisibles** |
| `APP_DB_PASSWORD` | base Postgres | généré |
| `OIDC_GOOGLE_CLIENT_ID`, `OIDC_GOOGLE_CLIENT_SECRET` | connexion Google | P6 |
| `OIDC_MICROSOFT_CLIENT_ID`, `OIDC_MICROSOFT_CLIENT_SECRET` | connexion Microsoft | P7 |
| `SMTP_USERNAME`, `SMTP_PASSWORD` ou `POSTMARK_TOKEN` | e-mails | P8 |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | paiement | P10 |
| `ANTHROPIC_API_KEY` (facultatif) | aujourd'hui saisie dans `/super/ai`, chiffrée en base | — |

3. Donner à la VM le droit de lire ces secrets (groupe dynamique « instance principal » et une politique limitée à ce Vault), sans clé d'API stockée sur la machine.
4. Script `deploy/prod/fetch_secrets.sh` (à écrire) : au déploiement, lit les secrets et écrit un `.env` en mémoire (`/run/atlas/.env`, effacé au redémarrage), jamais sur le disque.
5. Copie hors ligne de `AUTH_SECRET` et `ATLAS_SECRETS_KEY` dans ton gestionnaire de mots de passe : c'est la seule chose irrécupérable si le Vault était supprimé.

**Fini quand** : aucun secret n'apparaît dans un fichier sur le disque de la VM (`grep -r` sur `/opt/atlas` ne trouve rien), ni dans le dépôt ; un redémarrage de la VM relance l'app sans intervention ; la rotation d'un secret se fait en changeant sa valeur dans le Vault puis en relançant `deploy.sh`.

## P3 · Domaine et DNS

**Ce que c'est** : faire pointer `app.atlaslearning.ae` vers la VM, sans toucher au site public.

À faire :
1. Identifier où est géré le DNS de `atlaslearning.ae` aujourd'hui (registraire `.ae` ou Netlify DNS).
2. Ajouter un enregistrement `A` : `app.atlaslearning.ae → <IP publique de la VM>`. Le site `atlaslearning.ae` reste sur Netlify.
3. `auth.atlaslearning.ae` seulement si on garde Keycloak (voir P4, décision D1).
4. Enregistrement `CAA` autorisant `letsencrypt.org` (Caddy obtient le certificat tout seul).

**Fini quand** : `dig app.atlaslearning.ae` renvoie l'IP de la VM ; https://app.atlaslearning.ae affiche un certificat valide ; SSL Labs donne au moins A.

## P4 · Configuration de prod à jour

**Ce que c'est** : `deploy/prod/docker-compose.yml` date d'avant les phases J et K. Il ne transmet pas encore à l'app les réglages de connexion Google et Microsoft, de Stripe, d'inscription, du connecteur ni des e-mails SMTP.

À faire (Claude) :
1. Ajouter au service `backend` : `OIDC_GOOGLE_*`, `OIDC_MICROSOFT_*`, `OIDC_MICROSOFT_TENANT`, `SMTP_*`, `STRIPE_*`, `ATLAS_SIGNUP_OPEN`, `ATLAS_PASS_COUNTRIES`, `ATLAS_VAT_REGISTERED`, `ATLAS_BANK_DETAILS`, `CONNECTOR_PUBLIC_URL`, `CONNECTOR_ALLOWED_ORIGINS`, `RETENTION_DAYS`.
2. Règle Caddy `/.well-known/oauth-*` du connecteur (déjà décrite en J1) et en-têtes de sécurité (HSTS, `X-Content-Type-Options`, politique de contenu pour le front).
3. Retirer `GROQ_API_KEY` si plus utilisée.
4. **Décision D1 — Keycloak** : il servait à se connecter sans Google Workspace pendant la bêta. Avec Google, Microsoft, le lien par e-mail et le SSO des écoles, il n'est plus nécessaire. Recommandation : ne pas le déployer (une base et un service de moins sur une VM de 12 Go) ; les comptes de l'équipe Atlas passent par Google ou Microsoft avec double authentification imposée sur ces comptes.
5. `make test` vert et un essai `docker compose up` complet en local avec un `.env` de démonstration.

**Fini quand** : toutes les variables lues par le code (`grep os.environ src/`) qui ont un sens en production sont soit dans le compose, soit listées comme volontairement absentes dans `README-DEPLOY.md`.

## P5 · Premier déploiement

À faire :
1. `deploy.sh` : construction des images, migrations Alembic jusqu'à la dernière révision, démarrage.
2. Base **vide** : `PROVISION_ON_BOOT=0`, aucune donnée de démo. Créer ton compte super admin (`scripts/onboard_staff.py`) et charger les référentiels et banques de matières (`scripts/seed_subject.py`, une matière à la fois). L'éducation islamique reste masquée (voir `22-feuille-de-route.md`).
3. Régénérer les questions de fractions corrigées (`scripts/regenerate_template.py`).
4. `deploy/prod/verify_deploy.sh`.

**Fini quand** : `verify_deploy.sh` passe ; `/api/auth/providers` répond en moins de 300 ms depuis Dubaï ; une restauration de la sauvegarde du jour sur une base vierge redonne les mêmes comptes (essai fait une fois à la main).

## P6 · Connexion Google

**Ce que c'est** : « Continuer avec Google » pour les enseignants (comptes personnels et comptes Google Workspace d'école).

À faire (console Google Cloud) :
1. Créer un projet « Atlas Learning », organisation rattachée au domaine si tu as Google Workspace.
2. Écran de consentement : type **externe**, nom « Atlas Learning », logo, adresse d'assistance `support@atlaslearning.ae`, domaines autorisés `atlaslearning.ae`, liens vers `https://atlaslearning.ae/legal/privacy` et `/legal/terms`.
3. Portées demandées : `openid`, `email`, `profile` seulement. Ce sont des portées non sensibles : pas d'audit de sécurité Google, seulement la vérification de la marque (nom, logo, domaine), à demander pour éviter l'écran « application non vérifiée ».
4. Identifiant client OAuth, type « Application Web », adresse de retour `https://app.atlaslearning.ae/api/oauth/google/callback`. Ranger l'identifiant et le secret dans le Vault (P2).
5. Passer l'application en « production » (sinon seuls 100 comptes de test peuvent se connecter).
6. Comptes d'école Google Workspace for Education : leur administrateur peut bloquer les applications tierces. Préparer une fiche « autoriser Atlas Learning dans la console d'administration Google » pour l'IT des écoles `[À CLARIFIER : chemin exact dans la console]`.

**Fini quand** : une connexion avec un compte Gmail et une avec un compte Workspace d'école de test créent chacune un compte enseignant ; aucun écran « application non vérifiée » ; la vérification de marque est acceptée.

## P7 · Connexion Microsoft

**Ce que c'est** : « Continuer avec Microsoft » pour les écoles sous Microsoft 365 et les comptes personnels.

À faire (Microsoft Entra, portail Azure) :
1. Inscrire l'application « Atlas Learning », type de comptes **« tout annuaire et comptes Microsoft personnels »** (`OIDC_MICROSOFT_TENANT=common`).
2. Adresse de retour Web : `https://app.atlaslearning.ae/api/oauth/microsoft/callback`.
3. Secret client, **expiration 24 mois** ; noter la date et créer un rappel de rotation un mois avant. Le ranger dans le Vault.
4. Permissions : `openid`, `email`, `profile` (Microsoft Graph, déléguées), sans consentement administrateur requis.
5. Facultatif : claim `xms_edov` dans le jeton d'identité (adresse e-mail vérifiée). Sans lui, une première connexion Microsoft passe par le lien reçu par e-mail.
6. **Vérification de l'éditeur** : compte Microsoft AI Cloud Partner Program (gratuit) et domaine `atlaslearning.ae` vérifié. Sans elle, l'application s'affiche « non vérifiée » et de nombreux tenants d'école bloquent le consentement.
7. Fiche pour l'IT des écoles : comment consentir pour toute l'organisation `[À CLARIFIER : lien d'administration exact]`.

**Fini quand** : connexion réussie avec un compte Outlook personnel et un compte de tenant de test ; l'éditeur apparaît « vérifié » sur l'écran de consentement ; rappel de rotation du secret posé.

## P8 · E-mails

**Ce que c'est** : les e-mails envoyés par l'app (lien de connexion, code, reçu AI Pass, plan de la semaine, message famille, invitation d'un collègue) et la boîte de contact.

**Deux décisions :**
- **D2 — Envoi** : OCI Email Delivery dans la région EAU (contenu des e-mails aux Émirats, même fournisseur, envoi par SMTP déjà pris en charge par le code) ou Postmark (meilleure délivrabilité réputée, serveurs hors des Émirats, pris en charge par le code). Recommandation : **OCI Email Delivery**, à condition que le service soit ouvert dans la région choisie `[À CLARIFIER]`, sinon Postmark.
- **D3 — Boîte de réception** : `contact@` et `support@atlaslearning.ae` ont besoin d'une messagerie (Google Workspace, Microsoft 365 ou Zoho Mail). Recommandation : la même suite que tes comptes d'équipe, pour la double authentification et un seul fournisseur.

À faire :
1. Sous-domaine d'envoi dédié : `mail.atlaslearning.ae` (protège la réputation du domaine principal). Expéditeur `Atlas Learning <no-reply@mail.atlaslearning.ae>`, réponse vers `support@atlaslearning.ae`.
2. DNS :
   - **SPF** : `v=spf1 include:<fournisseur> -all` sur le domaine d'envoi.
   - **DKIM** : clé générée par le fournisseur, enregistrement `CNAME` ou `TXT`.
   - **DMARC** : `_dmarc.atlaslearning.ae` en `p=none; rua=mailto:dmarc@atlaslearning.ae` pendant deux semaines, puis `p=quarantine`, puis `p=reject` quand les rapports sont propres.
   - **MX** de la boîte de réception (D3).
3. Variables : `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USERNAME`, `SMTP_PASSWORD` (ou `POSTMARK_TOKEN`), `EMAIL_FROM`.
4. Envoyer un exemplaire de chaque e-mail de l'app vers mail-tester.com, une boîte Gmail, une Outlook et une adresse Microsoft 365 d'école de test, en anglais et en arabe.

**Objectifs mesurables :**
- SPF, DKIM et DMARC « pass » sur 100 % des e-mails reçus en test (en-têtes `Authentication-Results`).
- Score mail-tester ≥ 9/10 pour chaque modèle d'e-mail.
- Arrivée en boîte de réception (pas en indésirables) chez Gmail, Outlook et Microsoft 365 pour chaque modèle.
- Lien de connexion reçu en moins de 60 secondes dans 95 % des envois (mesuré sur 20 envois).
- En production : taux de rebond < 2 %, plaintes < 0,1 %, revus chaque mois dans la console du fournisseur.
- DMARC en `p=quarantine` au plus tard quatre semaines après le premier envoi.

## P9 · Sauvegardes, surveillance, tâches planifiées

À faire :
1. **Sauvegardes** : `backup.cron` chaque nuit vers OCI Object Storage (même région, compartiment chiffré par la clé du Vault, versionnement activé, conservation 30 jours). Objectif : au plus 24 heures de données perdues en cas de panne, remise en service en moins de 4 heures.
2. **Essai de restauration** : une fois par mois, `restore.sh` sur une base vierge ; noter la date et la durée.
3. **Tâches planifiées** : `retention.cron` (purge, `RETENTION_DAYS`), `quarantine.cron`, `refill_credits.py` le 1er du mois, `send_weekly_plan.py` et `send_family_update.py` toutes les heures, synchronisation d'annuaire si une école en a une.
4. **Surveillance** : OCI Health Checks sur `/api/auth/providers` (pas de route de santé dédiée aujourd'hui ; en ajouter une `/api/health` qui teste aussi la base) toutes les minutes, alerte par e-mail après deux échecs ; alerte disque > 80 % et mémoire > 90 % (OCI Monitoring) ; certificat TLS surveillé (Caddy le renouvelle seul).
5. **Journaux** : journaux Docker conservés 14 jours, sans donnée d'élève en clair.

**Fini quand** : une panne simulée (arrêt du backend) déclenche une alerte en moins de 5 minutes ; la restauration mensuelle est faite et chronométrée.

## P10 · Stripe

Décidé : Stripe, prix des AI Pass inchangés (AED 55 et AED 550). La TVA est à confirmer de ton côté (micro-entreprise française, service en ligne vendu aux Émirats).

À faire :
1. Compte Stripe activé, encaissement en AED vérifié.
2. Clé **de test** dans le Vault, webhook `https://app.atlaslearning.ae/api/payments/stripe/webhook` (événements listés dans `20-a-faire-hors-code.md`), secret du webhook dans le Vault.
3. Essai complet : paiement réussi (carte `4242…`), refusé, abandonné ; vérifier les crédits et le reçu.
4. Réglage TVA selon ta confirmation (`ATLAS_VAT_REGISTERED`), puis clé **de production**.

**Fini quand** : les trois essais donnent le bon état de crédits et le bon reçu ; un vrai achat de AED 55 avec ta carte est reçu puis remboursé.

## P11 · Revue de sécurité et ouverture

1. Revue par Claude Security de l'app déployée (voir `22-feuille-de-route.md`, « Sécurité ») : connexion, connecteur OAuth, isolation entre écoles, paiement, en-têtes, secrets.
2. Corriger les points critiques et élevés avant d'ouvrir.
3. `ATLAS_SIGNUP_OPEN=1` ; essai J6 du connecteur sur les vrais assistants (`21-essai-fournisseurs.md`).

**Fini quand** : aucun point critique ou élevé ouvert ; inscription réelle Google, Microsoft et lien par e-mail réussie ; le site public mène à une app qui répond.
