# 23 — Mise en production (Oracle Cloud, Émirats)

Feuille de route de la première mise en ligne de l'app sur `app.atlaslearning.ae`, décidée le 2026-12-15. Pas encore d'utilisateurs ni de prospection : on avance étape par étape, et chaque étape a un critère de fin vérifiable. Base existante : `04_code/deploy/prod/README-DEPLOY.md` (une VM OCI, Docker, Caddy, Postgres) et `04_code/deploy/infra/oci/` (Terraform).

Les cases `[À CLARIFIER]` sont des points à vérifier sur la documentation ou la console du fournisseur au moment de faire : rien n'a été vérifié sur un vrai compte.

## Vue d'ensemble

```
Tout sur Oracle Cloud, région EAU (décision du 2026-12-15) :
Caddy :443 ─┬─► atlaslearning.ae, www   → site public (fichiers statiques)
            ├─► app.atlaslearning.ae    → frontend (Next.js), /api → backend (FastAPI) → Postgres
            └─► auth.atlaslearning.ae   → Keycloak (courtier SSO des écoles) → Postgres Keycloak
OCI Vault (secrets)   OCI Object Storage (sauvegardes)   OCI Email Delivery (envoi des e-mails)
Connexion : Google, Microsoft, UAE PASS, lien par e-mail, SSO des écoles via Keycloak   Paiement : Stripe
Messagerie contact@ / support@ : Zoho Mail (seul service hors Oracle, Oracle n'en propose pas)
```

| Étape | Contenu | Qui | Durée indicative |
|---|---|---|---|
| P1 | Compte OCI, région, réseau, VM | Toi, puis Claude pour Terraform | 1 demi-journée |
| P2 | Secrets dans OCI Vault | Claude (script) + toi (valeurs) | 1 demi-journée |
| P3 | Domaine et DNS | Toi | 1 heure + propagation |
| P3b | Site public de Netlify vers Oracle | Claude | 1 jour |
| P4 | Configuration de prod à jour (variables des phases J et K) | Claude | 1 jour |
| P5 | Premier déploiement, migrations, base vide | Claude + toi | 1 demi-journée |
| P6 | Connexion Google | Toi (console), Claude (essai) | 1 demi-journée |
| P7 | Connexion Microsoft | Toi (console), Claude (essai) | 1 demi-journée |
| P8 | E-mails | Toi (DNS, comptes), Claude (essai) | 1 jour + 2 semaines d'observation |
| P9 | Sauvegardes, surveillance, tâches planifiées | Claude | 1 jour |
| P10 | Stripe (clé de test, puis de production) | Toi (compte), Claude (essai) | 1 demi-journée |
| P11 | Revue de sécurité et ouverture | Claude Security + toi | 1 à 2 jours |

## P1 · Compte, région, réseau, VM

> **État au 2026-12-15** : compte Oracle Cloud ouvert (tenancy « atlaslearning », offre gratuite), région d'origine Abou Dhabi (`me-abudhabi-1`). Existant : deux réseaux vides nommés « atlas-vcn » (doublon, à supprimer), aucune VM, aucune IP réservée. **Terraform réécrit** (`deploy/infra/oci/`, mode d'emploi dans son `README.md`) : compartiment `atlas-prod`, réseau, Vault + clé HSM, VM A1 Ubuntu 24.04 au disque chiffré par cette clé, IP publique réservée, groupe dynamique et politique de lecture du Vault ; cloud-init ouvre 80/443 dans le pare-feu d'Ubuntu (fermé par défaut sur les images Oracle), installe Docker et la CLI OCI, SSH par clé seulement. Appliqué par OCI Resource Manager, sans clé d'API. `terraform validate` passe. **Premiers apply (Resource Manager, pile `atlas-oci-20261215204846`)** : compartiment, réseau, groupe dynamique, Vault, clé HSM et politique créés ; la clé avait d'abord échoué faute de DNS sur l'adresse d'un Vault neuf (corrigé : attente de 120 s) ; la VM échoue en « Out of host capacity » (compte gratuit, une seule zone à Abou Dhabi). Décision : compte passé en **Pay As You Go** (ressources gratuites inchangées), budget `atlas-monthly-1usd` (1 $/mois sur la racine, alertes à 100 % réel et prévu). Apply réussi le 2026-12-15 à 21:03 UTC (job `apply-job-20261215220210`) : **VM `atlas-prod` créée, IP publique réservée `129.151.139.61`**.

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
| `SMTP_USERNAME`, `SMTP_PASSWORD` | e-mails (OCI Email Delivery) | P8 |
| `KEYCLOAK_ADMIN_PASSWORD`, secrets clients du royaume `schools` | Keycloak | P4, `25-sso-ecoles.md` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | paiement | P10 |
| `ANTHROPIC_API_KEY` (facultatif) | aujourd'hui saisie dans `/super/ai`, chiffrée en base | — |

3. Donner à la VM le droit de lire ces secrets (groupe dynamique « instance principal » et une politique limitée à ce Vault), sans clé d'API stockée sur la machine.
4. **Fait (2026-12-15)** : `deploy/prod/init_vault_secrets.sh` (à lancer une fois depuis OCI Cloud Shell : crée les sept secrets générés, sans jamais en remplacer un) et `deploy/prod/fetch_secrets.sh` (sur la VM, par « instance principal » : lit les secrets par leur nom et écrit `/run/atlas/secrets.env`, en mémoire, lisible par root seulement). `deploy.sh` passe en mode Vault dès que `OCI_VAULT_ID` ou `/etc/atlas/vault.conf` existe : rien n'est généré dans `.env`, les royaumes Keycloak sont rendus dans `/run/atlas/keycloak-import`, le royaume de démonstration est refusé. Essayé avec un faux `oci` et un faux `docker` (`tests/test_deploy_scripts.py`). Limite à savoir : Docker garde les variables des conteneurs dans sa propre configuration sur le disque ; le chiffrement du disque par la clé du Vault (point 1) couvre ce cas.
5. Copie hors ligne de `AUTH_SECRET` et `ATLAS_SECRETS_KEY` dans ton gestionnaire de mots de passe : c'est la seule chose irrécupérable si le Vault était supprimé.

**Fini quand** : aucun secret n'apparaît dans un fichier sur le disque de la VM (`grep -r` sur `/opt/atlas` ne trouve rien), ni dans le dépôt ; un redémarrage de la VM relance l'app sans intervention ; la rotation d'un secret se fait en changeant sa valeur dans le Vault puis en relançant `deploy.sh`.

## P3 · Domaine et DNS

> **État au 2026-12-15** : le DNS de `atlaslearning.ae` est chez **IONOS** (serveurs `ns1094.ui-dns.com`, `ns1111.ui-dns.de`, `ns1083.ui-dns.org`, `ns1083.ui-dns.biz`) ; le domaine nu pointe vers `75.2.60.5` (Netlify). Le DNS d'Oracle n'est pas disponible en offre gratuite : on reste chez IONOS. À ajouter après l'apply : `A app` et `A auth` vers l'IP réservée, `CAA 0 issue "letsencrypt.org"` sur le domaine nu ; `@` et `www` ne bougent qu'en P3b.

**Ce que c'est** : faire pointer `app.atlaslearning.ae` vers la VM, sans toucher au site public.

À faire :
1. Identifier où est géré le DNS de `atlaslearning.ae` aujourd'hui (registraire `.ae` ou Netlify DNS).
2. Ajouter des enregistrements `A` vers l'IP publique de la VM : `app.atlaslearning.ae`, `auth.atlaslearning.ae` (Keycloak). Le site `atlaslearning.ae` et `www` basculent à l'étape P3b.
4. Enregistrement `CAA` autorisant `letsencrypt.org` (Caddy obtient le certificat tout seul).

**Fini quand** : `dig app.atlaslearning.ae` renvoie l'IP de la VM ; https://app.atlaslearning.ae affiche un certificat valide ; SSL Labs donne au moins A.

## P3b · Site public : de Netlify vers Oracle

Décision du 2026-12-15 : tout au même endroit, sur Oracle. Le site est un export statique (`site/out/`) : Caddy le sert depuis la VM, sans nouveau service.

À faire :
1. Caddy : `atlaslearning.ae` et `www.atlaslearning.ae` servent `/srv/site` (fichiers statiques), `www` redirigé vers le domaine nu ; en-têtes de cache longs pour `/_next/static`, courts pour les pages ; page 404 du site.
2. Publication : `.github/workflows/site.yml` ne pousse plus vers Netlify mais vers la VM. Proposition : la CI construit `site/out/`, l'envoie dans un bucket OCI Object Storage (région EAU), puis la VM le récupère et bascule le dossier d'un coup (aucune page à moitié publiée). Secrets Netlify retirés de GitHub.
3. Bascule DNS de `atlaslearning.ae` et `www` vers la VM quand la copie sur Oracle est vérifiée ; garder Netlify une semaine en secours, puis le fermer.
4. `site/README.md` et `CLAUDE.md` (section « Site vitrine ») mis à jour.

**Fini quand** : `atlaslearning.ae` est servi par la VM avec un certificat valide, en anglais et en arabe, sur ordinateur et téléphone ; une fusion dans `main` qui touche `site/` le republie en moins de 5 minutes ; Lighthouse ≥ 90 en performance et accessibilité sur la page d'accueil.

## P4 · Configuration de prod à jour

**Fait (2026-12-15)** : compose avec toutes les variables lues par le code et `.env.prod.example` à jour (domaines `atlaslearning.ae`), royaume de démonstration seulement sur demande (`ATLAS_DEMO_REALM=1`), clé Fernet générée, site public servi par Caddy avec `www` redirigé (règles essayées sur le vrai export, `Caddyfile` validé par Caddy), `Permissions-Policy`, route `/health` qui teste la base, `verify_deploy.sh` à jour (santé, royaume `schools`, CSP, site, `www`, SCIM), premier super admin par `scripts/onboard_staff.py --role super_admin`, README de déploiement réécrit. PKCE et thème de connexion Keycloak (EN/AR, sens de lecture inversé en arabe) faits aussi, vérifiés avec un vrai Keycloak (30 contrôles). Pas d'essai `docker compose up` complet : pas de Docker dans l'environnement de développement ; il se fera sur la VM (P5).

**Ce que c'est** : `deploy/prod/docker-compose.yml` date d'avant les phases J et K. Il ne transmet pas encore à l'app les réglages de connexion Google et Microsoft, de Stripe, d'inscription, du connecteur ni des e-mails SMTP.

À faire (Claude) :
1. Ajouter au service `backend` : `OIDC_GOOGLE_*`, `OIDC_MICROSOFT_*`, `OIDC_MICROSOFT_TENANT`, `SMTP_*`, `STRIPE_*`, `ATLAS_SIGNUP_OPEN`, `ATLAS_PASS_COUNTRIES`, `ATLAS_VAT_REGISTERED`, `ATLAS_BANK_DETAILS`, `CONNECTOR_PUBLIC_URL`, `CONNECTOR_ALLOWED_ORIGINS`, `RETENTION_DAYS`.
2. Règle Caddy `/.well-known/oauth-*` du connecteur (déjà décrite en J1) et en-têtes de sécurité (HSTS, `X-Content-Type-Options`, politique de contenu pour le front).
3. Retirer `GROQ_API_KEY` si plus utilisée.
4. **Keycloak gardé** (décision du 2026-12-15) — image 26.8.2 au moins ; `deploy.sh` génère `OIDC_SCHOOLS_CLIENT_SECRET` et `KC_ADMIN_CLIENT_SECRET` et rend le royaume `schools` (`keycloak/schools-realm.template.json`), importé au démarrage ; brancher une école : `scripts/kc_school_sso.py` (M2), puis l'écran IT (M3). Raison : beaucoup d'écoles et de groupes l'utilisent. Il devient le courtier qui accepte le SSO des écoles en SAML et en OIDC, avec plusieurs domaines et fournisseurs par organisation (`25-sso-ecoles.md`). Prendre la dernière version 26.x ; surveiller la mémoire de la VM (Keycloak, son Postgres et l'app sur 12 Go).
5. `make test` vert et un essai `docker compose up` complet en local avec un `.env` de démonstration.

**Fini quand** : toutes les variables lues par le code (`grep os.environ src/`) qui ont un sens en production sont soit dans le compose, soit listées comme volontairement absentes dans `README-DEPLOY.md`.

## P5 · Premier déploiement

> **État au 2026-12-15** : premier déploiement fait sur `atlas-prod` (mode Vault). `https://app.atlaslearning.ae/api/health` répond `ok` (schéma `0075`), le royaume `schools` de Keycloak répond sur `auth.atlaslearning.ae`, certificats Let's Encrypt obtenus par Caddy. Corrigé en route : image du front sur Debian (SWC ARM), polices servies par l'app (next/font/google cassé au build), dossier d'import de Keycloak lisible par son uid, commentaires de fin de ligne ignorés dans `.env`. Restent : compte super admin, contrôle complet `verify_deploy.sh` depuis l'extérieur.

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

> **État au 2026-12-15** : Zoho Mail Lite souscrit, boîte `nassim@atlaslearning.ae` créée. Restent : `yasmine@`, le groupe `contact@`, les alias `support@` et `dmarc@`, puis la bascule des MX (après création des boîtes, voir plus bas).

> **Constat du 2026-12-15** : Email Delivery était déjà configuré dans le compartiment **racine** (pas `atlas-prod`) depuis juillet 2026 : domaine `mail.atlaslearning.ae` actif (SPF « Configured »), DKIM `atlas-202607` actif (`atlas-202607._domainkey.mail.atlaslearning.ae`), expéditeur approuvé `no-reply@mail.atlaslearning.ae`. Décision : on garde l'existant ; l'utilisateur technique `atlas-smtp` reçoit `use approved-senders in tenancy` (le domaine vit à la racine).
> **Fait le 2026-12-16** : utilisateur `atlas-smtp` (adresse `ops@`, identifiants SMTP seulement), `SMTP_USERNAME`/`SMTP_PASSWORD` dans le Vault, DMARC `p=none` sur le domaine principal avec rapports vers `dmarc@`. Premier lien de connexion reçu dans Zoho avec `spf=pass`, `dkim=pass`, `dmarc=pass`. Reste : rapports DMARC du sous-domaine (`_dmarc.mail` sans `rua`), mail-tester et boîtes Gmail/Outlook, passage en `p=quarantine` après deux semaines.

**Ce que c'est** : les e-mails envoyés par l'app (lien de connexion, code, reçu AI Pass, plan de la semaine, message famille, invitation d'un collègue) et la boîte de contact.

**Décisions du 2026-12-15 :**
- **Envoi : OCI Email Delivery**, dans la région EAU choisie (le service est ouvert dans les deux régions des Émirats, Abou Dhabi et Dubaï, d'après la documentation d'Oracle). Envoi par SMTP, port 587, TLS : déjà pris en charge par le code (`SMTP_*`). L'expéditeur approuvé et la liste de suppression sont propres à la région : tout se règle dans la même région que la VM.
- **Boîte de réception : Zoho Mail Lite** (proposition, le moins cher qui soit solide). Oracle ne propose pas de messagerie. Prix public : 1 $ par utilisateur et par mois (5 Go), facturé à l'année, soit environ 12 $ par an pour une boîte ; domaine personnalisé, IMAP, application mobile, double authentification. **Une seule boîte** suffit : `contact@`, `support@` et `dmarc@` en alias gratuits. Elle remplace la redirection gratuite actuelle, qui ne permet pas de répondre depuis `contact@` et casse souvent SPF et DMARC sur les e-mails redirigés. Choisir le centre de données le plus proche à l'ouverture du compte (un centre aux Émirats n'est pas confirmé) `[À CLARIFIER]`. Plus tard, si l'équipe grandit : Microsoft 365 Business Basic, qui donne aussi un locataire Entra utile pour la vérification d'éditeur Microsoft (P7) et l'essai Copilot (J6).

**Boîtes voulues (2026-12-15)** : `nassim@atlaslearning.ae`, `yasmine@atlaslearning.ae`, `contact@atlaslearning.ae`.
- Deux vraies boîtes (Nassim, Yasmine) ; `contact@` en **groupe** qui distribue à ces deux boîtes, avec `support@` et `dmarc@` en alias du groupe ou de la boîte de Nassim. Coût en Mail Lite : 2 utilisateurs, environ 24 $ par an. Option gratuite : le plan « Forever Free » de Zoho (jusqu'à 5 utilisateurs, 5 Go, un domaine) suffit en nombre, mais sans IMAP : on lit le courrier dans le navigateur ou les applications Zoho seulement, pas dans Outlook, Apple Mail ou Gmail. `[À CLARIFIER]` vérifier dans la console Zoho que les groupes et alias sont bien inclus dans le plan choisi.
- Ordre pour ne perdre aucun message : créer le compte Zoho et prouver le domaine (TXT), créer les boîtes et le groupe, **puis** basculer les MX vers Zoho et couper la redirection gratuite actuelle ; envoyer un message de test à chaque adresse.
- Double authentification activée sur les deux boîtes.

À faire :
1. Sous-domaine d'envoi dédié : `mail.atlaslearning.ae` (protège la réputation du domaine principal). Expéditeur `Atlas Learning <no-reply@mail.atlaslearning.ae>`, réponse vers `contact@atlaslearning.ae` (groupe, lu par Nassim et Yasmine).
2. DNS :
   - **SPF** : sur `mail.atlaslearning.ae`, l'inclusion donnée par OCI Email Delivery ; sur `atlaslearning.ae`, celle de Zoho (`-all` à la fin dans les deux cas).
   - **DKIM** : clé générée par le fournisseur, enregistrement `CNAME` ou `TXT`.
   - **DMARC** : `_dmarc.atlaslearning.ae` en `p=none; rua=mailto:dmarc@atlaslearning.ae` pendant deux semaines, puis `p=quarantine`, puis `p=reject` quand les rapports sont propres.
   - **MX** de Zoho sur `atlaslearning.ae`, et suppression de la redirection gratuite actuelle.
3. OCI : créer l'expéditeur approuvé `no-reply@mail.atlaslearning.ae`, activer DKIM pour `mail.atlaslearning.ae`, générer les identifiants SMTP d'un utilisateur technique limité à l'envoi.
4. Variables : `SMTP_HOST` (point d'accès SMTP de la région, affiché dans la console), `SMTP_PORT=587`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAIL_FROM`.
5. Envoyer un exemplaire de chaque e-mail de l'app vers mail-tester.com, une boîte Gmail, une Outlook et une adresse Microsoft 365 d'école de test, en anglais et en arabe.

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
3. **Tâches planifiées** : `retention.cron` (purge, `RETENTION_DAYS`), `retention_policy.cron` (durées des conditions : comptes inactifs 24 mois, journal 12 mois), `quarantine.cron`, `refill_credits.py` le 1er du mois, `send_weekly_plan.py` et `send_family_update.py` toutes les heures, synchronisation d'annuaire si une école en a une.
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
