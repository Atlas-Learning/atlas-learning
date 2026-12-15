# Agent « Atlas Learning » pour Microsoft 365 Copilot

Paquet à installer par l'administrateur d'un tenant Microsoft 365 (phase J, J6). Il déclare un agent
dont la seule action est le serveur MCP d'Atlas (`https://<app>/api/mcp`). Aucun code propre à
Microsoft côté serveur : c'est le même point d'entrée que pour Claude, ChatGPT ou Gemini.

**État : préparé, jamais installé sur un vrai tenant.** Les schémas suivent la documentation de
Microsoft relevée le 2026-12-15 (manifeste d'application 1.22, agent déclaratif 1.6, manifeste de
plugin 2.4 avec le type `RemoteMCPServer`). À valider avec l'outil de Microsoft avant tout envoi à
une école : voir « À vérifier ».

## Contenu

| Fichier | Rôle |
|---|---|
| `manifest.json` | l'application Microsoft 365 : nom, éditeur, icônes, agent déclaré |
| `declarativeAgent.json` | l'agent : consignes, amorces de conversation, action |
| `ai-plugin.json` | l'action : le serveur MCP d'Atlas et la référence du coffre OAuth |
| `color.png`, `outline.png` | dessinées par le script (192 px et 32 px) |

Les champs `{{APP_DOMAIN}}`, `{{OAUTH_REFERENCE_ID}}` et `{{APP_ID}}` sont remplis par le script.

## Marche à suivre

1. **Créer le client OAuth côté Atlas** (sur le serveur de production) :

   ```bash
   .venv/bin/python scripts/register_oauth_client.py --name "Microsoft 365 Copilot" \
     --redirect https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect
   ```

   Il affiche le `client_id` et les adresses d'autorisation et de jeton. Il n'y a pas de secret.

2. **Enregistrer ce client dans le portail développeur de Microsoft** (Teams Developer Portal →
   Tools → OAuth client registration) : adresse de base `https://<app>`, `client_id` de l'étape 1,
   adresses d'autorisation et de jeton, droits `exercises results`, PKCE activé. Le portail rend une
   **référence** : c'est `--oauth-ref`.

3. **Construire le paquet** :

   ```bash
   .venv/bin/python scripts/build_copilot_agent.py --domain app.atlaslearning.ae --oauth-ref <référence>
   ```

   Garder l'identifiant d'application affiché : il se repasse avec `--app-id` à chaque mise à jour.

4. **L'administrateur du tenant** dépose l'archive (centre d'administration Microsoft 365 → Agents,
   ou Teams → Apps → Upload a custom app pour un essai) et la rend disponible aux enseignants.

5. **Côté Atlas**, l'admin IT de l'école autorise les assistants connectés (`/it/assistants`) ; chaque
   enseignant les active pour son compte. À la première utilisation, l'agent envoie l'enseignant sur
   l'écran d'accord d'Atlas.

## À vérifier sur un vrai tenant

- [ ] Le paquet passe la validation de Microsoft (Agents Toolkit, ou l'envoi lui-même). Les versions
      de schéma bougent : ajuster `$schema` et `version` si la validation le demande.
- [ ] Le coffre OAuth accepte un client **sans secret** avec PKCE. S'il exige un secret, il faudra
      ajouter des clients confidentiels au serveur d'autorisation d'Atlas (non pris en charge
      aujourd'hui, `src/rbac/connector.py`).
- [ ] L'adresse de retour utilisée par Microsoft est bien celle de l'étape 1 ; sinon l'enregistrer
      à nouveau avec la bonne (`--redirect` est répétable).
- [ ] La découverte dynamique des outils (`run_for_functions: ["*"]`, `functions: []`) est admise
      dans Copilot ; sinon lister les dix outils dans `functions` et `run_for_functions`.
- [ ] Copilot envoie bien `resource` et accepte la découverte (`/.well-known/oauth-protected-resource`).
- [ ] Licence nécessaire côté école (Q37).

Scénario d'essai complet : `docs/refonte/21-essai-fournisseurs.md`.
