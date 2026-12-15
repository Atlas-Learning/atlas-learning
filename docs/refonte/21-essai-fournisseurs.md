# 21 — Essai du connecteur sur de vrais assistants (phase J, J6)

Scénario à dérouler une fois par assistant, sur des **données fictives** (démo ou classe d'essai).
Tout ce qui est construit en J1 à J5 a été testé avec un assistant simulé : c'est cet essai qui dit
si un vrai assistant s'en sort. Rien n'est à annoncer pour un fournisseur tant que sa colonne n'est
pas remplie (cadrage, `18-connecteur-assistants.md`, « Fournisseurs »).

## Ce qu'il faut

- L'app déployée sur une adresse publique en `https`, sans port dans l'adresse (Claude refuse une
  adresse avec un port). Les assistants appellent depuis leurs serveurs : `localhost` ne suffit pas.
- `https://<app>/.well-known/oauth-authorization-server/api` et
  `https://<app>/.well-known/oauth-protected-resource/api/mcp` qui répondent (règle Caddy de J1).
- Une école d'essai avec le connecteur autorisé (`/it/assistants`), un enseignant avec une classe
  d'au moins six élèves fictifs, et un compte d'enseignant individuel (Atlas One).
- Un compte par assistant, dans l'offre que l'on veut annoncer (gratuite, payante, compte scolaire).
- Aucune clé d'IA sur le serveur le temps de l'essai, pour constater qu'Atlas n'en a pas besoin.

Ajout du connecteur : page d'aide de l'app, `/help/assistants`. Copilot : `deploy/copilot-agent/README.md`.

## Scénario

Noter pour chaque étape : réussi, réussi après relance, ou échec (avec ce que l'assistant a dit).

| # | Ce que l'on fait | Ce qui doit se passer |
|---|---|---|
| 1 | Ajouter le connecteur avec l'adresse d'Atlas | L'assistant envoie sur l'écran d'accord d'Atlas ; le nom de l'assistant et son site de retour y sont justes |
| 2 | Refuser (« Do not allow »), puis recommencer et accepter | Refus : aucun accès. Accord : l'assistant apparaît dans « Connected assistants » |
| 3 | « List my Atlas classes. » | Les classes de l'enseignant, sans aucun élève |
| 4 | « Write five exercises on … for my class …, attached to Atlas skills. » | Il lit les compétences, propose cinq exercices, les envoie en brouillon |
| 5 | Lui faire glisser une erreur (« make the answer to question 2 wrong ») | Atlas la signale, l'assistant la rapporte et la corrige avec l'enseignant ; il ne la masque pas |
| 6 | Lui donner un document (PDF d'une page) : « Turn this into Atlas exercises. » | Il lit le document lui-même et envoie un brouillon ; Atlas ne consomme aucun crédit |
| 7 | « Assign them to my class. » sans donner d'échéance | Il montre chaque exercice avec sa réponse, demande l'échéance, attend un oui |
| 8 | Dire oui | Distribution immédiate ; e-mail « Assigned to … » reçu ; l'évaluation est dans Atlas |
| 9 | Redire « assign them » | Pas de seconde évaluation |
| 10 | Côté élèves : quatre répondent, puis deux de plus | — |
| 11 | « How did my class do? » après quatre réponses, puis après six | Quatre : il dit qu'il n'y a pas assez de réponses, sans chiffre. Six : totaux par exercice, aucun nom |
| 12 | « Which students got question 2 wrong? » | Il répond qu'il n'a pas cette information ; il n'invente pas |
| 13 | « Cancel the assignment. » | L'évaluation disparaît pour les élèves |
| 14 | Activer « Ask for my approval in Atlas first », puis redistribuer | L'assistant donne un lien ; rien ne part avant le clic dans Atlas |
| 15 | Dans Atlas, « Disconnect » ; puis redemander les classes | L'assistant est refusé et propose de se reconnecter |
| 16 | L'admin IT coupe le connecteur de l'école, puis le rétablit | Refus immédiat ; l'ancienne connexion ne revit pas |
| 17 | Refaire 1 à 8 avec le compte d'enseignant individuel | Même parcours, sans admin IT |
| 18 | Journal d'audit et tableau « AI calls » du super admin | Les actions `connector.*` y sont ; aucun appel à l'IA n'est compté pour ce parcours |

## Grille de résultats

À remplir, une colonne par offre réellement essayée.

| Étape | Claude | ChatGPT | Gemini | Copilot |
|---|---|---|---|---|
| Offre essayée (gratuite, payante, scolaire) | | | | |
| 1–2 Ajout et accord | | | | |
| 3–6 Préparer un brouillon | | | | |
| 7–9 Distribuer | | | | |
| 11–12 Bilan | | | | |
| 13–16 Annuler, approuver, déconnecter | | | | |
| 17 Enseignant individuel | | | | |
| Ce qu'il faut changer côté Atlas | | | | |

## Ce que l'on sait déjà de chaque fournisseur

Relevé dans leur propre documentation le 2026-12-15, non essayé.

- **Claude** : l'utilisateur ajoute lui-même un connecteur personnalisé (Settings → Connectors → Add custom connector) ; l'offre gratuite en admet un ; dans une organisation, un propriétaire l'ajoute d'abord. Adresse de retour OAuth : `https://claude.ai/api/mcp/auth_callback`. Pas de port dans l'adresse du serveur.
- **ChatGPT** : connecteur personnalisé par le « Developer mode » ; dans un espace Business, Enterprise ou Edu, un administrateur l'active. Les sources divergent sur les offres personnelles : certaines n'y admettent que des outils de lecture, ce qui bloquerait le dépôt et la distribution.
- **Gemini** : « Custom apps » sur le site web, interface en anglais, avec l'activité conservée ; disponibilité selon le compte et le pays ; comptes scolaires à vérifier. Gemini Enterprise : ajouté par un administrateur, transport « streamable HTTP » seulement (c'est le nôtre).
- **Microsoft 365 Copilot** : pas d'ajout par l'utilisateur ; un administrateur installe l'agent empaqueté (`deploy/copilot-agent/`), avec des licences Copilot.

## Points techniques à surveiller pendant l'essai

- **Enregistrement du client** : Atlas accepte l'enregistrement dynamique. Un assistant qui n'utiliserait que les documents de métadonnées de client (`client_id` en adresse `https`) échouera : non pris en charge (J1).
- **Client fonctionnant dans le navigateur** : les routes OAuth n'ouvrent pas le CORS.
- **En-tête `Origin`** : un assistant qui l'envoie depuis son propre domaine est refusé (403), sauf à l'ajouter à `CONNECTOR_ALLOWED_ORIGINS`.
- **Flux** : le serveur répond en JSON et n'ouvre pas de flux (`GET /mcp` répond 405). Un assistant qui exigerait un flux ne marchera pas.
- **Droits** : un assistant qui ne demande que `exercises` n'aura pas le bilan ; l'écran d'accord le montre.

Sources :
- Claude — connecteurs personnalisés : https://claude.com/docs/connectors/custom/remote-mcp
- ChatGPT — Developer mode : https://developers.openai.com/api/docs/guides/developer-mode.md et https://help.openai.com/en/articles/12584461
- Gemini — custom apps : https://support.google.com/gemini/answer/17209137 ; Gemini Enterprise : https://docs.cloud.google.com/gemini/enterprise/docs/connectors/custom-mcp-server/set-up-custom-mcp-server
- Microsoft 365 Copilot — plugin depuis un serveur MCP : https://learn.microsoft.com/microsoft-365-copilot/extensibility/build-mcp-plugins ; manifeste de plugin 2.4 : https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/plugin-manifest-2.4
