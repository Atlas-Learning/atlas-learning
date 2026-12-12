# Console d'administration des comptes (super admin) — F2b

Transposition à Atlas de la référence « Console d'administration des comptes clients » fournie
le 2026-12-12. La console montre le compte tel qu'il est dans Atlas (mêmes données que
l'application) ; elle sert à **mettre en place** un compte et à **corriger sa configuration**.
Elle est réservée au super admin Atlas ; tout autre rôle reçoit 403.

## Les trois niveaux et leurs identifiants

| Référence | Atlas | Identifiant court |
| --- | --- | --- |
| Organisation (district, réseau) | `organization` (groupe scolaire, école seule, district) | `O-` + 8 caractères |
| Équipe (une école) | `school` | `S-` + 8 caractères |
| Personne | `app_user` (enseignant, élève, parent, staff) | `U-` + 8 caractères |

L'identifiant court est dérivé de l'UUID (8 premiers caractères hexadécimaux, en majuscules). Il
se copie depuis chaque fiche et se recopie dans le CRM : c'est le lien entre la console et la
relation commerciale. La recherche l'accepte, avec ou sans tiret.

## Ce qui est livré

- **Recherche** : nom d'organisation ou d'école, domaine, e-mail, identifiant court. Sans
  requête, toutes les organisations.
- **Organisation** : licence (sièges utilisés / sièges, étape, offre, dates du pilote ;
  sièges modifiables), domaine et connexion (domaine modifiable, fournisseurs SSO configurés),
  écoles rattachées (création de plusieurs écoles à la fois, une par ligne, collage d'une
  colonne de tableur), administrateurs (admin IT, groupe scolaire : ajout par e-mail, retrait),
  consignes pour le support (contact désigné, notes), historique.
- **École** : fiche (nom, pays), effectifs (élèves, enseignants), réglages en lecture (message
  famille, import IA), admins école et coordinateurs (ajout, retrait), classes (ouvertes dans
  les vues enseignant, F2), enseignants, historique.
- **Personne** : identité, origine du compte (annuaire de l'école ou ajout manuel), rôles et
  portées (retrait des rôles client), classes enseignées, compte élève, verrouillage /
  déverrouillage, activité.
- Création d'une organisation (nom, type, domaine, écoles).

## Garde-fous

- Accès nominatif, réservé au super admin, **tracé** : chaque modification écrit une entrée
  `console.*` ou `role.*` dans le journal d'audit, visible en phrases par l'admin IT de l'école.
- **Action sensible** : changer le domaine d'une organisation qui en a déjà un demande une
  confirmation explicite (« j'ai vérifié avec l'école »), parce que cela peut couper la connexion
  de ses utilisateurs (409 `sensitive` sans confirmation).
- Un **domaine déjà détenu** par une autre organisation bloque l'ajout.
- Rôles attribuables depuis la console : admin IT et groupe scolaire (organisation), admin école
  et coordinateur (école). Jamais les rôles du staff Atlas (super admin, admin pédagogique,
  admin linguistique) : ils passent par `scripts/onboard_staff.py`. Les rôles enseignant et
  élève viennent des rosters.
- Un compte porté par l'annuaire de l'école ne se réactive pas depuis la console : c'est
  l'annuaire qui décide. Un super admin ne se verrouille pas, ni soi-même.
- Pas de mot de passe dans Atlas (connexion par l'IdP de l'école ou lien à usage unique) : rien
  à réinitialiser ; la double authentification relève de l'IdP.
- Aucun résultat d'élève dans la console : des comptes, des rôles, des effectifs.

## Décisions du 2026-12-12

- La console passe **avant** les devoirs maison (F3).
- Dans une classe, le super admin **agit comme l'enseignant** (lancer un check-in, marquer une
  leçon) ; chaque ouverture reste journalisée (F2).
- **Pas de motif d'accès** ni d'accès temporaire de 8 h : l'accès reste ouvert au super admin,
  tracé.

## Hors périmètre (pas dans Atlas)

Abonnements, factures, avoirs, moyens de paiement, fiscalité : Atlas ne facture pas dans
l'application, la relation commerciale vit dans le CRM et le contrat. Commandes d'impression et
modèles publiés : sans objet (les curriculums et mini-leçons ont leurs écrans). Pas encore :
historique des entrées et sorties des membres d'une école, export de listes, suppression /
restauration d'organisation ou d'école (procédure technique), transfert de propriété.
