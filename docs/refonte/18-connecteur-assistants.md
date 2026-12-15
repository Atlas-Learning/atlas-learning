# 18 — Connecteur d'assistants (phase J) : créer dans le chat, exécuter dans Atlas

Note de décision du 2026-12-14 (« Créer dans le chat, exécuter dans Atlas ») et décisions du fondateur du même jour. Tickets : `04-plan.md`, phase J. J1 (autorisation et réglages) est livré le 2026-12-15 ; les outils ne le sont pas encore.

## Principe

L'enseignant rédige ses exercices avec l'assistant qu'il utilise déjà (Claude, ChatGPT, Gemini, Copilot ou un autre). L'assistant appelle les outils d'Atlas par le protocole MCP. Atlas contrôle les droits, vérifie, enregistre et distribue. **Atlas ne paie aucun appel à un modèle sur ce parcours** : ni clé, ni repli sur l'assistant natif (I6) si le quota de l'enseignant est épuisé.

L'assistant externe n'accède jamais à la base : il ne voit que ce que les outils renvoient.

## Décisions (2026-12-14)

1. ~~La distribution se confirme par un clic dans Atlas~~ **Révisé le 2026-12-15** : la distribution part de la conversation, sans retour dans Atlas (voir « Distribution », en fin de document). L'enseignant est responsable de ce qu'il distribue. L'approbation dans Atlas reste possible : réglage de l'enseignant, ou imposée par l'admin IT.
2. **Bilan : aucun groupe de moins de 5 élèves.** En dessous, le chiffre n'est pas renvoyé. Aucun nom, aucune copie, aucun identifiant d'élève.
3. **Deux interrupteurs** : l'admin IT de l'école autorise le connecteur (désactivé par défaut), puis chaque enseignant l'active pour lui-même s'il le veut. L'un sans l'autre ne suffit pas.
4. **Tous les fournisseurs dès le départ** : un seul serveur MCP, sans code propre à un fournisseur. Voir « Fournisseurs » pour ce que cela couvre vraiment.
5. **Les enseignants individuels y ont droit** (phase K, `19-enseignant-individuel-ai-pass.md`) : c'est le parcours qui ne consomme aucun crédit IA. Sans admin IT, l'enseignant active seul. La phase K passe avant la phase J ; le mode sans connecteur (J5) est livré avec K6 comme sortie « utiliser son propre assistant ».
6. **Les résultats restent hors mesure** : les exercices passent par les exercices d'école et les séquences (I3, I4), donc par `sequence_answer`, jamais par la maîtrise.

## Ce que l'on réutilise

| Besoin | Existant |
|---|---|
| Compétences d'une matière, sans élève | `doc_import_service.skills()` |
| Brouillon, format unique, doublons, rattachement, contrôles, erreurs par exercice | `teacher_docs.normalize / mark_duplicates / map_competencies / run_checks / publishable`, `doc_import_service.create_from_rows` — le dépôt structuré ne passe déjà par aucune IA |
| Publication en exercices d'école | `doc_import_service.publish` |
| Assignation à une classe, échéance | `sequence_service.create` |
| Droits | `can_run_checkin`, `school_items_service.can_author` |
| Journal | `log_action` |

## Ce qui est à construire

- **Autorisation OAuth** pour un client externe : aujourd'hui Atlas n'a que des jetons de session d'une heure issus du SSO (`src/rbac/auth.py`). Il faut un consentement, des jetons limités aux outils du connecteur, une révocation par l'enseignant et par l'admin IT, l'enregistrement dynamique des clients et les métadonnées de découverte. `[À CLARIFIER]` Q33 : serveur d'autorisation dans l'API, ou Keycloak (`deploy/prod/docker-compose.keycloak.yml`).
- **Point d'entrée MCP** : transport HTTP « streamable », sans état (l'ancien transport SSE est refusé par Gemini Enterprise). `[À CLARIFIER]` Q34 : SDK officiel (Python ≥ 3.10, la CI est en 3.9) ou point d'entrée écrit à la main dans FastAPI.
- **Demande de distribution** : table nouvelle (brouillon, classe, échéance, clé d'idempotence, auteur, version du contenu, date), écran de confirmation, reçu.
- **Bilan agrégé** : nouvelle fonction ; `sequence_service.detail` renvoie des prénoms et ne doit jamais être exposé au connecteur.
- **Réglages** : `school.assistant_connector_enabled` (admin IT), activation par enseignant, écran « Assistants connectés » avec la liste des connexions et « Déconnecter ».
- **Mode sans connecteur** (voir plus bas).

## Outils exposés

| Outil | Renvoie | Ne renvoie jamais |
|---|---|---|
| `list_classes` | classes de l'enseignant : nom, matière, niveau | élèves, effectifs nominaux |
| `list_skills` | compétences de la matière de la classe, formats acceptés | — |
| `submit_draft` | brouillon créé, erreurs exploitables par exercice (champ manquant, option absente, réponse recalculée différente, doublon, non rattaché) | correction générée |
| `get_draft` / `update_draft` | état du brouillon après correction | — |
| `assign_draft` | reçu : distribuée tout de suite, ou en attente d'approbation avec un lien ; rejouée, renvoie la même assignation | — |
| `get_assignment`, `cancel_assignment` | reçu : état, classe, échéance, nombre d'exercices, assistant, version, date | élèves, effectif |
| `get_results_summary` | par exercice et pour la classe : effectif, part de réussite, période ; signal « exercice suspect » (I5) | nom, identifiant, réponse d'un élève, groupe de moins de 5 |

Atlas signale les erreurs ; il ne les corrige pas (pas d'appel à un modèle).

## Fournisseurs

Un seul serveur sert tous les clients MCP. Ce qui varie, c'est ce que chaque fournisseur laisse faire à ses utilisateurs — état relevé le 2026-12-14, à revérifier avant chaque annonce commerciale :

| Assistant | Qui ajoute le connecteur | Offre gratuite |
|---|---|---|
| Claude | l'utilisateur lui-même | oui, un connecteur personnalisé |
| Gemini (application) | l'utilisateur, sur le web, en anglais pour l'instant ; selon le compte et le pays | oui d'après l'aide de Google `[À CLARIFIER]` comptes scolaires |
| Gemini Enterprise / Business | un administrateur | — |
| ChatGPT | l'utilisateur ou l'administrateur selon l'offre ; les actions d'écriture sont documentées pour Business, Enterprise et Edu | `[À CLARIFIER]` non confirmé pour l'offre gratuite |
| Microsoft 365 Copilot | un administrateur du tenant, par un agent déclaratif ou Copilot Studio | non : licence Copilot, sources contradictoires sur le détail |

Conséquences :

- **Copilot demande un livrable de plus** : un agent empaqueté que l'admin du tenant installe. Ce n'est pas du code de serveur, mais c'est un paquet à produire, à tester et à maintenir.
- **Les offres gratuites ne sont pas toutes couvertes par MCP.** Pour tenir la décision 5, il faut le mode sans connecteur.
- **Ne rien promettre par fournisseur sur le site** tant que le parcours complet n'a pas été joué sur son offre réelle (critères de la note).

## Mode sans connecteur

Pour tout assistant qui ne sait pas appeler un outil, ou dont l'offre l'interdit :

1. Atlas donne une consigne à copier (compétences de la classe, format attendu).
2. L'enseignant la colle dans son assistant, puis colle la réponse dans Atlas.
3. Même brouillon, mêmes contrôles, même confirmation.
4. Pour le bilan : un bouton « Copier le bilan pour mon assistant » donne le même texte agrégé que `get_results_summary`.

C'est le dépôt structuré existant avec un presse-papiers ; il couvre tous les fournisseurs, gratuits compris, sans rien installer.

## Invariants touchés

- **Invariant 2** : à reformuler quand J4 sera livré. Atlas n'appelle toujours aucun modèle, mais des agrégats tirés de réponses d'élèves partent vers l'assistant de l'enseignant. `[À CLARIFIER]` Q36, relecture juridique (PDPL, hébergement hors des Émirats du fournisseur).
- **Décision 8 de la phase I** (« aucun entraînement sur ce que l'école dépose ») : Atlas ne peut pas la garantir pour l'assistant de l'école ; cela relève du contrat de l'école avec son fournisseur. À écrire sur la page conformité.
- **Invariant 5** : le bilan suit la même règle que la projection, sans nom ni identifiant.
- **Invariant 7** : chaque outil a son test d'accès croisé entre écoles.
- **Invariant 10** : « 0 € d'inférence pour Atlas » est un argument de coût ; aucune promesse de gain.

## Critères de lancement (note, page 2)

| Contrôle | Test |
|---|---|
| Aucun appel génératif | Parcours complet sans clé, `src/imports/ai.py` et `src/llm/client.py` bloqués et surveillés : zéro tentative, tâches différées comprises |
| Validation humaine | Un exercice incomplet renvoie une erreur exploitable et ne part jamais ; l'enseignant valide dans la conversation, ou dans Atlas s'il (ou son école) l'a demandé (révisé le 2026-12-15) |
| Droits et confidentialité | Classe non autorisée refusée ; bilan sans nom, sans copie, sans groupe de moins de 5 |
| Distribution fiable | Même demande rejouée deux fois : une seule assignation, reçu avec auteur, version et date |

Hors périmètre : tutorat IA natif, génération autonome de rapports.

## Autorisation (J1, livré le 2026-12-15)

Le serveur d'autorisation vit dans l'API (Q33). Il suit la spécification d'autorisation MCP du 2025-11-25 (OAuth 2.1).

| Élément | Choix |
|---|---|
| Adresse du serveur MCP | `<app>/api/mcp` (`CONNECTOR_PUBLIC_URL` pour une autre adresse publique de l'API) |
| Découverte | `/.well-known/oauth-protected-resource/…` et `/.well-known/oauth-authorization-server/…`, à la racine du domaine (Caddy les envoie à l'API) ; un refus 401 du connecteur porte l'adresse du premier |
| Clients | enregistrement dynamique (RFC 7591), clients publics sans secret ; adresse de retour en `https`, ou `http` vers `localhost` seulement, comparée à l'identique |
| Accord | écran `/connect/authorize` dans Atlas : nom déclaré par l'assistant, site de retour toujours affiché, droits demandés, « Allow » ou « Do not allow » |
| Droits | `exercises` (classes, compétences, brouillons, demande de distribution) ; `results` (bilan agrégé, J4) : accord distinct |
| Jetons | opaques, en empreinte seulement en base ; accès une heure ; renouvellement tournant sur 30 jours ; liés à l'adresse du serveur MCP |
| Cloisonnement | un jeton du connecteur n'ouvre que les routes du connecteur ; toute autre route répond 403 |
| Révocation | par l'enseignant (une connexion, ou tout en coupant son interrupteur), par l'admin IT ou la direction (une connexion, ou toute l'école), par l'assistant lui-même ; effet à la requête suivante |
| Vol | un code présenté deux fois, ou un ancien jeton de renouvellement rejoué, coupe la connexion |

Les deux accords (admin IT de l'école, enseignant) sont vérifiés à l'émission d'un jeton et à chaque requête. Un enseignant individuel (Atlas One) n'a pas d'admin IT : il décide seul. Un enseignant de plusieurs écoles n'utilise le connecteur que pour les classes des écoles qui l'ont autorisé.

Non couvert, à revoir en J6 : documents de métadonnées de client (`client_id` en adresse `https`), client fonctionnant entièrement dans un navigateur (CORS).

## Point d'entrée MCP (J2, livré le 2026-12-15)

`POST <app>/api/mcp`, transport « Streamable HTTP » de la spécification du 2025-11-25, sans état : un message JSON-RPC par requête, réponse en JSON, jamais de flux ni de session (`GET` et `DELETE` répondent 405). Versions acceptées : 2025-11-25, 2025-06-18, 2025-03-26. Un en-tête `Origin` d'un autre site est refusé (`CONNECTOR_ALLOWED_ORIGINS` pour en admettre). 600 appels par heure et par connexion.

Outils livrés : `list_classes`, `list_skills`, `submit_draft`, `get_draft`, `update_draft` (J2), `assign_draft`, `get_assignment`, `cancel_assignment` (J3). Reste `get_results_summary` (J4).

- Une erreur d'usage (classe inconnue, compétence inventée, brouillon clos) revient comme résultat d'outil en erreur, en anglais, pour que l'assistant se corrige. Une classe ou un brouillon d'un autre enseignant reçoit la même réponse qu'un identifiant inconnu.
- Chaque exercice d'un brouillon porte `errors` (ce qui empêche de publier, par champ) et `warnings` (doublon, compétence devinée d'après l'énoncé, arabe absent). Atlas ne corrige rien : une réponse qu'il recalcule autrement est signalée avec la valeur calculée, et laissée telle quelle.
- Le brouillon est un dépôt ordinaire (`doc_import`, méthode `connector`) : l'enseignant le relit, le corrige et le publie sur l'écran des dépôts, comme un fichier déposé.

## Distribution (J3, livré le 2026-12-15)

Décision du fondateur du 2026-12-15, qui révise la décision 1 : **le moins de friction possible**. L'enseignant fait tout depuis son assistant ; il est responsable de ce qu'il distribue, comme de tout ce qu'il donne à sa classe.

Parcours : l'enseignant demande un exercice (ou donne un document à son assistant, qui le lit lui-même), dit « distribue-le », l'assistant demande la classe et l'échéance, montre les exercices avec leurs réponses, puis appelle `assign_draft`. La matière vient de la classe.

| Règle | Mise en œuvre |
|---|---|
| Par défaut, la distribution part tout de suite | `assign_draft` publie les exercices prêts (exercices d'école, privés à l'enseignant) et crée la séquence pour la classe |
| Seuls les exercices sans erreur partent | mêmes contrôles que le brouillon ; aucun exercice prêt : refus, avec la marche à suivre |
| Rejouée, une seule assignation | clé d'idempotence par enseignant : celle de l'assistant (`request_id`), sinon brouillon + classe |
| L'enseignant est prévenu | e-mail à chaque distribution directe, avec le lien « voir ou annuler » |
| Annulation | par l'assistant (`cancel_assignment`) ou dans Atlas |
| Reçu | `connector_assignment` : auteur, assistant, classe, échéance, nombre d'exercices, version du contenu (empreinte), dates ; journal d'audit `connector.assign` |
| Hors mesure | ce sont des séquences de l'enseignant (`sequence_answer`), jamais la maîtrise |
| Approbation dans Atlas, sur demande | réglage de l'enseignant (`/teacher/connector`) ou de l'admin IT (`/it/assistants`) : la demande attend sur `/connect/assignments/<id>`, où l'enseignant voit les exercices et leurs réponses |

Ce que cela change : Atlas ne peut plus prouver qu'un humain a relu avant une distribution directe ; il sait seulement que l'assistant a appelé l'outil. Les consignes données à l'assistant lui demandent de montrer chaque exercice avec sa réponse et d'attendre un oui explicite, mais c'est l'assistant qui les applique. L'écran d'accord et l'e-mail disent à l'enseignant qu'il est responsable de ce qui est distribué. À faire valider par l'avocat (`20-a-faire-hors-code.md`).

## Bilan agrégé (J4, livré le 2026-12-15)

`get_results_summary` rend, pour une distribution faite par un assistant : le nombre d'élèves qui ont répondu, la part de bonnes réponses (globale et par exercice), la période, et pour chaque exercice un éventuel signal « peut-être fautif » (le motif seul). `list_assignments` permet de retrouver une distribution dans une nouvelle conversation.

- **Seuil de 5** : sous 5 répondants, aucun chiffre ne sort, pas même le nombre exact ; un exercice à moins de 5 réponses n'a pas de chiffre.
- **Pas de recoupement** : ni l'effectif de la classe, ni le nombre d'élèves ayant terminé ne sortent ; leur différence avec les répondants désignerait un petit groupe.
- **Aucun élève** : ni nom, ni identifiant, ni réponse donnée. La fonction ne passe pas par `sequence_service.detail`.
- **Réglage d'école** : `school.connector_results`, autorisé par défaut ; l'admin IT le coupe sur `/it/assistants`, et plus aucun chiffre ne sort pour l'école.
- **Droit** : `results`. Depuis le 2026-12-15, il est accordé avec `exercises` par défaut : un seul écran d'accord pour tout.

Limite connue : avec exactement 5 répondants et 0 % ou 100 % de réussite, le total dit la réponse de chacun des cinq. C'est la limite ordinaire d'un seuil d'effectif ; le relever est une décision produit.

## Mode sans connecteur (J5, livré le 2026-12-15)

Pour un assistant qui ne sait pas se connecter, ou dont l'offre l'interdit : rien à installer, aucun réglage d'école requis.

1. **Copier la consigne** (« Your imports » → « With your own AI assistant ») : le format attendu et les compétences de la matière. Ni élève, ni nom d'école.
2. **Coller la réponse** de l'assistant : Atlas en extrait le tableau d'exercices (seul, dans un bloc de code, ou entouré de phrases) et crée un dépôt de méthode `pasted`. Mêmes contrôles, même écran de relecture qu'un brouillon venu du connecteur.
3. **Publier et distribuer dans Atlas**, comme pour un fichier déposé.
4. **Copier le bilan** : sur une évaluation, « Copy the summary for my assistant » donne le même texte agrégé que `get_results_summary` (seuil de 5, aucun élève). Coupé si l'école a coupé le bilan pour les assistants.

Aucun appel à un modèle côté Atlas, aucun crédit IA consommé.
