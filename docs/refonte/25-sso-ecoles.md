# 25 — SSO des écoles : ce qui est couvert, ce qui manque (2026-12-15)

Demande du fondateur, le 2026-12-15 : s'assurer qu'Atlas accepte tous les protocoles de connexion (SAML, OIDC, OpenID), un ou plusieurs fournisseurs d'identité, un ou plusieurs domaines par organisation, et tout ce qui peut freiner la mise en place du SSO d'une école. Décision du même jour : **Keycloak est gardé**, parce que beaucoup d'écoles et de groupes scolaires l'utilisent.

## 1. Ce que fait le code aujourd'hui (vérifié dans `src/rbac/oidc.py`, `src/rbac/identity.py`, `src/models/org.py`)

| Besoin | État | Détail |
|---|---|---|
| OpenID Connect (OIDC) | ✅ | Flux « code d'autorisation », jeton d'identité vérifié par signature (RS256, ES256), `iss`, `aud`, `exp`, `nonce` |
| Google (comptes perso et Workspace) | ✅ | Fournisseur prédéfini |
| Microsoft (tout locataire Entra et comptes perso) | ✅ | `OIDC_MICROSOFT_TENANT=common` |
| UAE PASS | ✅ | Fournisseur prédéfini (staging et production) |
| Un fournisseur OIDC quelconque (Keycloak, Okta, ADFS en OIDC…) | ⚠️ **un seul** | Le fournisseur « generic » est lu dans les variables d'environnement : **un seul pour toute la plateforme**, ajouté par un redéploiement |
| Lien par e-mail et code à 6 chiffres | ✅ | Enseignants individuels (K3) |
| Identité liée par émetteur + sujet, e-mail seulement s'il est garanti | ✅ | Protège contre la prise de compte par un locataire Microsoft quelconque (K1) |
| Annuaires (rosters) | ✅ | Google Workspace, OneRoster, Wonde, CSV |
| **SAML 2.0** | ❌ | Aucun code SAML |
| **Fournisseur d'identité propre à chaque école** | ❌ | Pas de configuration par organisation ; l'école ne peut pas brancher son Keycloak, son ADFS ou son Okta sans intervention d'Atlas et redéploiement |
| **Plusieurs fournisseurs dans une même organisation** (ex. : enseignants sur Entra, élèves sur Google) | ❌ | Pas de lien fournisseur ↔ organisation |
| **Plusieurs domaines par organisation** (groupe scolaire, `school.ae` + `school.edu.ae`) | ❌ | `organization.domain` : un seul domaine, unique |
| **Orientation par l'e-mail** (« tapez votre e-mail, on vous envoie vers votre école ») | ❌ | L'utilisateur doit savoir sur quel bouton cliquer |
| **Preuve de propriété d'un domaine** (enregistrement DNS) | ❌ | Le domaine est saisi par le super admin, sans vérification |
| Connexion lancée depuis le portail de l'école (SAML « IdP-initiated », tuile dans le portail) | ❌ | — |
| Création automatique de compte à la première connexion (« JIT ») | ❌ | Les comptes viennent de l'annuaire ou d'une invitation ; à rendre réglable par école (M5) |
| SCIM (création et suppression de comptes poussées par l'IdP) | ❌ | Les annuaires (OneRoster, Wonde, Google) couvrent le besoin aujourd'hui |
| Déconnexion globale (« single logout ») | ❌ | La session Atlas expire seule |
| LDAP / Active Directory sur site | ❌ | Seulement via un IdP qui le fédère |
| Clever, ClassLink (écoles de programme américain) | ⚠️ | Possibles en OIDC, mais seulement comme fournisseur « generic » unique |

**Conclusion** : Atlas couvre bien les grands fournisseurs grand public et éducation (Google, Microsoft, UAE PASS), mais pas encore le cas d'une école ou d'un groupe qui arrive avec **son propre** fournisseur d'identité, en SAML ou en OIDC, avec plusieurs domaines. C'est précisément le cas des groupes scolaires sous Keycloak, ADFS, Okta ou Azure AD B2C.

## 2. Architecture proposée : Keycloak comme courtier d'identité

On ne réécrit pas SAML dans l'app. Le Keycloak d'Atlas (déjà dans `deploy/prod`, version 26) devient le **courtier** entre Atlas et les fournisseurs des écoles :

```
École A (Keycloak, OIDC) ─┐
École B (ADFS, SAML) ─────┼──► Keycloak d'Atlas (royaume « schools ») ──► Atlas (un seul fournisseur OIDC)
Groupe C (Okta, SAML) ────┤        Organisations = écoles, domaines, fournisseurs liés
École D (LDAP sur site) ──┘
Google, Microsoft, UAE PASS, lien par e-mail : inchangés, en direct dans Atlas
```

- Keycloak accepte en amont : **OIDC, SAML 2.0, LDAP / Active Directory, Kerberos**. Atlas ne voit que de l'OIDC, déjà en place et vérifié.
- **Organisations de Keycloak 26** : chaque école ou groupe y est une organisation, avec un ou plusieurs domaines et un ou plusieurs fournisseurs liés. Sur la page de connexion, l'utilisateur tape son e-mail et Keycloak l'envoie vers le fournisseur de son domaine.
- Point à vérifier : dans Keycloak 26.0 à 26.7, un fournisseur lié ne peut être rattaché qu'à un seul domaine de l'organisation ; un article tiers dit que 26.8 range le choix du fournisseur par domaine. **Prendre la dernière version 26.x et vérifier ce point dans sa documentation** `[À CLARIFIER]`. À défaut, le module libre « home IdP discovery » oriente par domaine.

Côté Atlas, l'organisation de l'utilisateur vient de l'attribut « organisation » que Keycloak met dans le jeton, rapproché de l'organisation Atlas ; jamais du seul e-mail.

## 3. Tickets (phase M, proposée)

**M1 · Plusieurs domaines par organisation** (2 jours)
- Table `organization_domain` (domaine, organisation, vérifié le, méthode), migration aller-retour ; `organization.domain` reste lu le temps de la transition.
- Rattachement des enseignants individuels (K11), console super admin, `client_org_for` : tous les domaines.
- Preuve de propriété : enregistrement `TXT` `_atlas-verify.<domaine>` affiché dans la console ; un domaine non vérifié ne déclenche ni rattachement ni orientation.
- Fini quand : un groupe avec deux domaines voit ses enseignants des deux domaines rattachés ; un domaine non prouvé n'a aucun effet. Test d'accès croisé.

**M2 · Keycloak courtier en production** — **Livré le 2026-12-15.** Fournisseur `schools` dans Atlas (`src/rbac/oidc.py`), garde-fou au retour du courtier (`src/rbac/school_sso.py` : e-mail garanti, organisation annoncée, domaine prouvé par CETTE organisation, compte membre de l'organisation, vérifié avant tout rattachement d'identité), royaume versionné `deploy/prod/keycloak/schools-realm.template.json` (rendu par `deploy.sh`), client d'administration `src/rbac/keycloak_admin.py`, outil `scripts/kc_school_sso.py` (OIDC ou SAML 2.0, correspondances d'attributs SAML usuelles). Essai réel : `e2e/kc_broker.js` contre Keycloak 26.8.2 — une école en OIDC, une en SAML, refus d'un domaine sans SSO (7 contrôles). Appris en route : Keycloak 26.8 minimum (orientation réglée sur le domaine de l'organisation : `identityProviderAlias` + `autoRedirect`) ; le compte de service doit porter la portée `kc-admin-api` ; Atlas recharge les clés de signature d'un IdP sur une clé inconnue (rotation : sans cela, toutes les connexions échouaient jusqu'au redémarrage) ; un compte sans classe arrive sur `/waiting` au lieu d'être renvoyé sans un mot sur la page de connexion. PKCE (S256) **ajouté le 2026-12-15** : Atlas l'envoie à Google, Microsoft, au courtier des écoles et au fournisseur du déploiement, avec un vérificateur dérivé de la clé du serveur et du `nonce` signé (rien à garder entre le départ et le retour) ; le client `atlas-schools` l'exige dans le royaume (une demande sans défi est refusée : contrôle dans `e2e/kc_broker.js`). Coupé pour UAE PASS, Clever et ClassLink, qui ne le documentent pas. Page de connexion du courtier aux couleurs d'Atlas, en anglais et en arabe (`deploy/prod/keycloak/themes/atlas`).

Spécification d'origine de M2 (3 jours)
- Royaume `schools` provisionné par fichier (export de configuration versionné, sans secret), thème Atlas EN/AR sur la page de connexion et de choix par e-mail.
- Atlas le déclare comme un fournisseur à part (`OIDC_SCHOOLS_*`, à côté de Google, Microsoft, UAE PASS), plutôt que le « generic » unique.
- Mappage de l'attribut organisation vers l'organisation Atlas ; refus si l'organisation n'existe pas chez Atlas.
- Fini quand : une école de test en SAML (Keycloak de test jouant l'IdP SAML) et une en OIDC se connectent, chacune dans sa propre organisation, sans redéploiement.

**M3 · Mise en place du SSO par l'IT de l'école** — **Livré le 2026-12-15.** Ce qui est en place :
- table `organization_sso` (migration 0068) : une connexion par protocole et par organisation, alias de fournisseur dans Keycloak, domaine prouvé orienté, statut `draft` → `tested` → `active`, dernier refus. Aucun secret : celui du client OIDC part directement dans Keycloak, il n'est ni gardé, ni renvoyé, ni journalisé (test dédié) ;
- service `src/onboarding/school_sso_setup.py` et routes `src/api/routers/school_sso.py` : IT `/admin/school-sso` (lire, enregistrer, essayer, activer, désactiver, retirer), super admin `/console/organizations/{id}/school-sso` ;
- écran IT > Sign-in, carte « Your school's own sign-in » : valeurs à saisir chez le fournisseur (SAML : identifiant d'entité, ACS, métadonnées d'Atlas, format du NameID, attributs ; OIDC : URI de retour, portées), métadonnées par URL ou fichier XML, découverte OIDC + identifiant et secret du client ;
- l'essai : adresse signée valable 15 minutes, ouverte dans un nouvel onglet, qui force le fournisseur de l'école (`kc_idp_hint`) même avant l'activation et préremplit l'e-mail de l'IT. Il ne compte que si c'est CE compte qui revient, avec le bon domaine et la bonne organisation ; sinon la raison s'affiche (« Last test refused (…) ») ;
- « Activate » reste grisé tant que l'essai n'a pas réussi ; activer oriente le domaine vers le fournisseur dans Keycloak, désactiver le retire, modifier une connexion active coupe l'orientation jusqu'au nouvel essai ;
- la page de connexion d'Atlas ne propose le SSO de l'école (`/auth/school-sso`) qu'une fois la connexion ACTIVE pour ce domaine (ferme le `[À CLARIFIER]` de M4) ;
- `scripts/kc_school_sso.py` passe par le même service (la connexion apparaît dans l'écran de l'IT) ; `--activate-without-test` existe pour l'équipe Atlas, journalisé ;
- vérifié avec un vrai Keycloak 26.8.2 (`e2e/kc_broker.js`, 10 contrôles) : un IT branche son école OIDC dans l'écran, l'essaie, l'active ; un enseignant de chaque école (OIDC, SAML) entre ensuite par la page de connexion d'Atlas.
- `[À CLARIFIER]` le critère « moins de 30 minutes sans l'équipe Atlas » se mesure avec un vrai IT d'école (`07-tests-beta.md`).

Spécification d'origine de M3 (4 jours)
- Écran IT « Connexion » : choisir le protocole (SAML ou OIDC), coller l'URL des métadonnées SAML ou de découverte OIDC (ou téléverser le fichier XML), choisir les domaines prouvés, essayer la connexion avant d'activer.
- Atlas affiche ce que l'IT doit saisir chez lui : URL de retour (ACS), identifiant d'entité, certificat, attributs attendus (e-mail, prénom, identifiant stable).
- Atlas crée le fournisseur dans Keycloak par son API d'administration (compte de service limité au royaume `schools`).
- Fini quand : un IT de test branche un IdP SAML seul, sans l'équipe Atlas, en moins de 30 minutes ; le bouton « Activer » reste grisé tant que l'essai n'a pas réussi.

**M4 · Orientation par l'e-mail sur la page de connexion d'Atlas** — **Livré le 2026-12-15** : champ « Your school e-mail », vérification `/auth/school-sso` (oui ou non, limitée par adresse IP), `login_hint` vers le courtier qui oriente selon le domaine ; un domaine sans SSO reste sur Atlas avec une explication. Depuis M3, le SSO n'est proposé que pour un domaine dont la connexion est active.

Spécification d'origine de M4 (1 jour)
- Champ « Votre e-mail d'école » : domaine connu et prouvé → fournisseur de l'école ; sinon, Google, Microsoft, UAE PASS et lien par e-mail comme aujourd'hui.
- Garde-fou : jamais d'orientation automatique pour un domaine public (gmail.com, outlook.com…).

**M5 · Réglages par organisation** — **Livré le 2026-12-15.** Ce qui est en place :
- table `organization_sign_in_policy` (migration 0069), service `src/onboarding/sign_in_policy.py`, routes `src/api/routers/sign_in_policy.py` : IT `GET|PUT /admin/sign-in-policy`, super admin `/console/organizations/{id}/sign-in-policy` ; carte « Sign-in rules for your school » dans IT > Sign-in (EN/AR) ;
- **annuaire rattaché** : locataires Entra (`tid`, GUID) et domaines Google Workspace (`hd`, parmi les domaines prouvés). Un compte d'un domaine de l'école qui arrive par Microsoft ou Google depuis un autre annuaire est refusé (`school_directory`), même avec un e-mail « vérifié ». Dans le locataire rattaché, l'e-mail (ou, à défaut, l'UPN) est garanti par l'école elle-même : les locataires qui n'émettent pas `xms_edov` fonctionnent ;
- **moyens de connexion autorisés** (SSO de l'école, Google, Microsoft, UAE PASS, lien par e-mail) pour les comptes membres de l'école ET porteurs d'un de ses domaines prouvés ; un parent à l'adresse personnelle et l'équipe Atlas ne sont pas concernés. Garde-fou : il reste au moins un moyen réellement utilisable sur le serveur (le SSO de l'école ne compte que s'il est actif). Refus : `school_provider`, aussi sur les liens par e-mail (direction de département, groupe, parents) ;
- **création de compte à la première connexion** : désactivée par défaut ; si l'IT l'active, compte ENSEIGNANT seulement (jamais d'administration), pour les domaines choisis, dans l'école choisie, et seulement par un moyen autorisé et depuis l'annuaire rattaché s'il y en a un ; journalisée (`jit` dans `auth.sso_login`, `app_user.created_via`).
- **signal « personnel » exigé** (décision du 2026-12-15, élèves et personnel sur le même domaine ; migration 0071) : le compte n'est créé que si l'annuaire de l'école dit « personnel ». Microsoft en direct : rôle d'application Entra (claim `roles`, « Teacher » par défaut), attribué par l'admin et signé par Microsoft. Courtier des écoles : `eduPersonAffiliation` (`staff`, `faculty`, `employee` par défaut ; forme « staff@école » acceptée), sous ses noms courts et OID, ou rôles relayés. Google ne transmet aucun rôle : seulement par un « domaine réservé au personnel » coché par l'IT. Dans Keycloak, chaque nom d'attribut source a son propre attribut (deux mappeurs FORCE vers le même attribut s'effaceraient) ; ce n'est pas le cas du prénom, du nom et de l'e-mail, que Keycloak ne vide jamais quand une variante est absente (vérifié avec un vrai Keycloak, nom court et nom long d'ADFS, contrôle gardé dans `e2e/kc_broker.js`), et ces attributs sont déclarés en lecture et écriture réservées aux administrateurs (`ensure_locked_attributes`) : l'utilisateur ne peut pas les modifier à la revue du profil. Vérifié avec un vrai Keycloak : un élève qui injecte « staff » dans ce formulaire est bloqué, un témoin sans injection va jusqu'au refus d'Atlas, l'attribut reste celui de l'école. L'IT voit la liste des comptes créés ainsi et peut les désactiver (sessions fermées) ou les réactiver. Reste un risque côté école : si son IT donne le rôle « personnel » à tous, des élèves auraient un compte enseignant sans classe, donc sans accès aux données d'élèves ;
- **lien de portail** : `/api/sso/portal/{organisation}`, à poser dans le portail de l'école (Entra My Apps, application personnalisée Google). Il lance une connexion ordinaire (état et nonce signés) vers le fournisseur de l'école : SSO de l'école actif (`kc_idp_hint`), sinon Microsoft (`domain_hint`), sinon Google (`hd`). `[À CLARIFIER]` la vraie connexion « IdP-initiated » SAML (assertion non sollicitée) n'est pas acceptée : le client du courtier est en OIDC, et une assertion non sollicitée ouvre la porte aux attaques par rejeu ; le lien de portail rend le même service à l'utilisateur ;
- tests : `tests/test_sign_in_policy.py` (7, dont l'isolation entre organisations) ; `e2e/kc_broker.js` vérifie le lien de portail avec un vrai Keycloak.

Spécification d'origine de M5 (3 jours)
- Cas visé (précision du fondateur, 2026-12-15) : une école qui gère toutes ses identités par Google Education ou par Microsoft Entra ID.
- Rattachement à l'annuaire, plus sûr que le domaine de l'e-mail : l'organisation enregistre son locataire Entra (`tid` du jeton Microsoft) ou son domaine Workspace (`hd` du jeton Google) ; un compte de ses domaines n'entre comme membre que si le jeton vient de CET annuaire.
- Création de compte à la première connexion : oui ou non (aujourd'hui toujours non) ; rôle par défaut si oui (enseignant seulement, jamais admin).
- Fournisseurs autorisés pour l'organisation (ex. : obliger le SSO de l'école, interdire le lien par e-mail pour ses comptes).
- Connexion lancée depuis le portail de l'école (SAML IdP-initiated) si l'IT l'active.

**M6 · SCIM 2.0** — **Livré le 2026-12-15.** Ce qui est en place :
- `/api/scim/v2` (`src/api/routers/scim.py`, `src/onboarding/scim.py`, migration 0074) : `ServiceProviderConfig`, `ResourceTypes`, `Schemas`, `Users` et `Groups` (liste avec filtre `attribut eq "valeur"` et pages, création, lecture, PUT, PATCH, DELETE), réponses et erreurs au format SCIM (`application/scim+json`, `scimType`). Les formes d'Entra ID (`"op": "Replace"`, `"value": "False"` en chaîne, filtre `userName eq`) et d'Okta (PATCH sans chemin) sont prises en charge ;
- jeton propre à l'école, créé et révoqué par son IT (carte « Accounts pushed by your directory (SCIM) » dans IT > Rosters, EN/AR) ; seule son empreinte est gardée, il n'est montré qu'une fois ; un jeton de session ne sert à rien ici, et un jeton d'école ne voit que son organisation ;
- `userName` = e-mail d'un domaine prouvé de l'école ; un compte d'une autre organisation n'est jamais repris (409) ; un compte déjà créé par l'annuaire OneRoster dans l'école est simplement rattaché ;
- rôle : enseignant seulement, dans l'école choisie par l'IT, si l'annuaire dit « personnel » (groupe désigné par l'IT, ou `userType` Teacher/Staff/Faculty/Employee) ; retiré quand ce signal disparaît, mais seulement s'il avait été donné par SCIM ; jamais un rôle d'administration ; les élèves restent fournis par l'annuaire OneRoster ou Google Classroom ;
- jamais de suppression : `active=false` et `DELETE` désactivent le compte et ferment ses sessions, les données restent jusqu'à la purge prévue ;
- garde-fou : au-delà de 10 désactivations dans l'heure ET de 20 % des comptes poussés, les suivantes sont retenues ; l'IT les confirme ou les écarte (même principe que `pending_deactivations` de l'annuaire) ;
- tests : `tests/test_scim.py` (6, dont l'isolation entre écoles) ; essai à la main sur l'API qui tourne, par le proxy du front : compte poussé, groupe « Teachers », rôle enseignant donné.
- `[À CLARIFIER]` les outils de validation d'Entra (SCIM Validator) et d'Okta (tests Runscope) sont des services extérieurs : à passer une fois Atlas en ligne (`07-tests-beta.md`).

Spécification d'origine de M6 (3 jours)
- Point d'entrée SCIM (`/scim/v2/Users`, `/Groups`) par organisation, jeton propre à l'école, créé et révoqué par son IT. Création, mise à jour et désactivation de comptes poussées par l'IdP (Entra, Okta, Keycloak, Google via un connecteur).
- Mêmes garde-fous que les annuaires : aucune suppression de données d'élève sans la purge prévue, désactivations en masse retenues pour confirmation (comme `pending_deactivations`).
- Fini quand : l'outil de validation SCIM d'Entra et celui d'Okta passent ; accès croisé entre écoles refusé.

**M7 · Déconnexion globale** — **Livré le 2026-12-15.** Ce qui est en place :
- `POST /oauth/{schools|generic}/backchannel-logout` (`src/api/routers/sso_logout.py`), déjà déclaré dans le royaume `schools` : jeton OIDC Back-Channel Logout 1.0 validé (signature par les clés du courtier, émetteur, audience, `iat` de moins de 10 minutes, `jti` à usage unique, événement de déconnexion, `sub` ou `sid`, jamais de `nonce`) ; réponse sans cache ;
- la session Atlas garde le `sid` du courtier (`auth_session.idp_sid`, migration 0070) : un `sid` ferme cette session-là, un `sub` seul ferme toutes les sessions de cette identité ;
- les jetons d'accès déjà émis pour ce compte sont refusés aussitôt (`app_user.tokens_not_before`), sans attendre leur heure de validité ; les autres appareils renouvellent simplement leur jeton ;
- dans l'autre sens, « Sign out » et « Sign out everywhere » ferment aussi la session du courtier (API d'administration de Keycloak), au mieux : une panne du courtier n'empêche jamais la déconnexion d'Atlas ;
- la déconnexion SAML (SLO) d'une école arrive par Keycloak, qui la relaie en back-channel : même chemin ;
- vérifié avec un vrai Keycloak 26.8.2 (`e2e/kc_broker.js`, 14 contrôles, dont les deux sens) et `tests/test_backchannel_logout.py` (11 tests : rejeu, jeton déguisé, mauvaise audience, mauvais émetteur, jeton ancien, clé étrangère).
- Le royaume `schools` attribue maintenant la portée `basic` (claims `sub`, `auth_time`) au client d'Atlas, comme Keycloak 26 le prévoit.
- `[À CLARIFIER]` la session chez le fournisseur de l'école elle-même (ADFS, Entra…) reste ouverte quand on se déconnecte d'Atlas : la fermer demande une redirection du navigateur jusqu'à l'école, que beaucoup d'écoles ne souhaitent pas (elle déconnecte aussi leur messagerie et leur portail). Google et Microsoft en direct n'annoncent pas de déconnexion en back-channel : sans objet pour eux.

Spécification d'origine de M7 (1 jour)
- Déconnexion lancée par l'IdP (OIDC « back-channel logout », SAML « single logout » via Keycloak) : la session Atlas de l'utilisateur est fermée.
- Déconnexion lancée dans Atlas : elle ferme aussi la session Keycloak de l'utilisateur.

**M8 · Clever et ClassLink** — **Livré le 2026-12-15.** Ce qui est en place :
- deux fournisseurs prédéfinis, à côté de Google et Microsoft (`src/rbac/oidc.py`), activés par `OIDC_CLEVER_CLIENT_ID|SECRET` et `OIDC_CLASSLINK_CLIENT_ID|SECRET`, avec un bouton chacun sur la page de connexion ;
- **Clever** : OIDC conforme (découverte `https://clever.com/.well-known/openid-configuration`, id_token signé), claims `district` et `user_type`. Il faut que Clever active l'OIDC sur l'application Atlas (demande au support Clever) ;
- **ClassLink** : OAuth2, identité par `https://nodeapi.classlink.com/v2/my/info` (champs `TenantId`, `UserId`, `SourcedId`, `Email`, `FirstName`, `Role`), ramenés aux noms OIDC ; le sujet porte le tenant (`TenantId:UserId`). `[À CLARIFIER]` noms de champs, portées (`profile oneroster` par défaut) et valeurs de `Role` à confirmer avec un compte développeur ClassLink ; tout est réglable par variable d'environnement ;
- **rattachement à l'école** (réglages M5, migration 0072) : district Clever et tenant ClassLink. Ni l'un ni l'autre ne garantit l'e-mail : un compte n'entre que si son district (ou tenant) est celui que l'école propriétaire du domaine a rattaché ; un autre district est refusé (`school_directory`) ;
- **rapprochement OneRoster** : dans un tenant ClassLink rattaché, le `SourcedId` désigne le compte que la synchronisation OneRoster a créé (`app_user.external_ref`), même sans e-mail (élèves) ; jamais d'un autre tenant ;
- **création à la première connexion** : le signal « personnel » vient de `user_type` (Clever : teacher, staff, school_admin, district_admin) et de `Role` (ClassLink : Teacher, Staff, administrateurs) ;
- **lien de portail** : Clever avec `district_id` (saute le choix du district), ClassLink ;
- tests : `tests/test_edu_providers.py` (6). Pas d'essai réel possible sans comptes Clever et ClassLink : voir `07-tests-beta.md`.

Spécification d'origine de M8 (1 jour)
- Fournisseurs prédéfinis (OIDC), comme Google et Microsoft, pour les écoles de programme américain ; rapprochement avec leurs annuaires OneRoster déjà pris en charge.

**M9 · LDAP et Active Directory sur site** — **Livré le 2026-12-15.** Ce qui est en place :
- troisième choix dans IT > Sign-in : « LDAP or Active Directory on your premises ». L'IT donne l'adresse du serveur (LDAPS exigé, ou LDAP + StartTLS ; LDAP en clair seulement pour un essai local hors production), le type d'annuaire (Active Directory ou autre LDAP), un compte de lecture et son mot de passe, la base des comptes, et au besoin un filtre LDAP (« seulement ces personnes ») et l'attribut qui dit personnel ou élève (`employeeType`…) ;
- Keycloak crée une fédération en LECTURE SEULE (`src/rbac/keycloak_admin.py`, `ensure_ldap`), après avoir testé la connexion et le compte de lecture ; un mauvais mot de passe est refusé et rien n'est créé. Le mot de passe part directement dans Keycloak (jamais dans Atlas) ; les réglages non secrets sont dans `organization_sso.settings` (migration 0073) ;
- rattachement à l'école : un mappeur fixe de la fédération pose `atlas_org` (l'organisation Atlas) sur chaque compte de l'annuaire ; cet attribut est verrouillé dans Keycloak et lu par Atlas comme l'organisation annoncée (`src/rbac/school_sso.py`). Un annuaire d'une école ne peut donc pas faire entrer un compte du domaine d'une autre (test) ;
- même parcours que les autres connexions : essai par l'IT avec son mot de passe habituel, puis « Activate » ; désactiver coupe la fédération (plus aucune connexion par l'annuaire), retirer la supprime ;
- identifiants sans collision dans le royaume partagé du courtier (trouvé par l'essai réel : l'IT « itadmin » d'une école OIDC bloquait l'« itadmin » de l'annuaire LDAP d'une autre école) : les comptes d'un annuaire prennent leur adresse complète (`userPrincipalName` pour Active Directory, `mail` sinon), et ceux d'un fournisseur d'école sont préfixés par l'alias de l'école (`${ALIAS}.${NAMEID}` en SAML, `${ALIAS}.${CLAIM.sub}` en OIDC) ;
- création à la première connexion : l'attribut choisi (`employeeType = staff`) devient le signal « personnel » (`affiliation`), lu dans l'annuaire à chaque connexion ;
- vérifié avec un vrai Keycloak 26.8.2 et un vrai annuaire LDAP (`e2e/kc_broker.js`, 27 contrôles) : mauvais mot de passe refusé, comptes lus, essai de l'IT, activation, connexion d'un enseignant avec son mot de passe d'annuaire, compte enseignant créé pour le personnel, élève refusé ; `tests/test_school_sso_setup.py`.
- `[À CLARIFIER]` l'annuaire de l'école doit être joignable depuis Keycloak : port 636 ouvert aux seules adresses de sortie d'Atlas (`ATLAS_EGRESS_IPS`, affichées à l'IT), ou un tunnel ; à définir dans `23-mise-en-production.md` (adresse de sortie fixe sur Oracle). Certificat LDAPS signé par une autorité publique, sinon son certificat à ajouter au magasin de Keycloak (`useTruststoreSpi=always`).

Spécification d'origine de M9 (1 jour)
- Par la fédération d'utilisateurs de Keycloak (lecture seule), pour une école sans IdP en ligne ; configuration guidée dans l'écran IT de M3.

Décision du 2026-12-15 : **tout ce qui figure dans le tableau du §1 comme non couvert doit l'être**. Aucun ticket de M1 à M9 n'est optionnel.

Ordre proposé : M1 → M2 → M4 → M3 → M5 → M7 → M8 → M9 → M6. M1 et M2 suffisent pour accueillir un groupe sous Keycloak ou SAML, avec l'équipe Atlas qui fait la configuration ; M3 rend l'école autonome.

## 4. Essais à faire avant d'annoncer le SSO à une école

- [ ] Keycloak d'une école (OIDC) et ADFS ou un IdP SAML de test, via le courtier.
- [ ] Microsoft Entra d'un locataire d'école avec consentement administrateur.
- [ ] Google Workspace for Education avec applications tierces restreintes par l'administrateur.
- [ ] Un groupe à deux domaines et deux fournisseurs (enseignants sur Entra, élèves sur Google).
- [ ] Un utilisateur dont l'adresse change d'un domaine à l'autre : le compte suit l'identité, pas l'e-mail.
