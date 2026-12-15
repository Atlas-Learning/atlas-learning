# Infrastructure OCI de production (P1, P2)

Ce dossier crée, dans la région d'origine du compte (Abou Dhabi, `me-abudhabi-1`), tout ce qu'il
faut à Atlas, dans l'offre gratuite :

| Ressource | Nom | Pourquoi |
|---|---|---|
| Compartiment | `atlas-prod` | tout Atlas au même endroit ; la VM est reconnue par son compartiment |
| Réseau | `atlas-prod-vcn`, sous-réseau public, passerelle internet | 80 et 443 ouverts à tous, 22 à TON adresse seulement |
| Vault + clé maîtresse HSM | `atlas-prod-vault`, `atlas-prod-master` | secrets de l'app ; la clé chiffre aussi le disque de la VM |
| VM | `atlas-prod`, Ampere A1, 2 OCPU / 12 Go, Ubuntu 24.04, disque 100 Go | l'app, Keycloak, Postgres, Caddy |
| IP publique réservée | `atlas-prod-ip` | adresse stable pour le DNS, protégée contre la suppression |
| Groupe dynamique + politique | `atlas-prod-vm`, `atlas-prod-policy` | la VM lit les secrets de ce Vault, sans clé d'API sur la machine |

La VM sort prête : Docker, CLI OCI, pare-feu d'Ubuntu ouvert sur 80/443, SSH par clé seulement,
mises à jour de sécurité automatiques, `/etc/atlas/vault.conf` (identifiants non secrets du Vault).
L'app n'est pas encore déployée : c'est l'étape P5.

## Appliquer avec Resource Manager (recommandé, aucune clé d'API)

1. **Ton adresse publique** : ouvre https://ifconfig.me et note-la, au format `x.x.x.x/32`.
   Si elle change (box, voyage), on la met à jour dans la pile et on relance « Apply ».
2. **Ta clé SSH** (sur le Mac) : `ls ~/.ssh/id_ed25519.pub`, sinon `ssh-keygen -t ed25519 -C atlas-prod`.
   Copie le contenu de `~/.ssh/id_ed25519.pub` (une ligne `ssh-ed25519 AAAA…`).
3. **Le zip** (sur le Mac, depuis le dépôt à jour) :
   `git archive -o ~/Desktop/atlas-oci.zip HEAD:04_code/deploy/infra/oci`
4. **Console Oracle** → Developer Services → Resource Manager → Stacks → **Create stack** :
   - My configuration → .Zip file → `atlas-oci.zip` ; compartiment : la racine (root) ;
   - version de Terraform : la plus récente proposée (1.5.x) ;
   - variables : colle la clé SSH dans `ssh_public_key`, ton adresse dans `ssh_ingress_cidr` ;
     laisse le reste par défaut (`user_ocid`, `fingerprint`, `private_key_path` restent vides) ;
   - coche « Run apply », puis **Create**. Compter 5 à 10 minutes.
5. **Si l'apply échoue sur « Out of host capacity »** : Oracle n'a plus de place Ampere gratuite à
   cet instant. Relancer « Apply » plus tard (souvent le soir ou le matin). Rien n'est à défaire.
6. **Sorties** (onglet « Outputs » du job) : `public_ip`, `ssh`, `init_secrets_command`.

## Créer les secrets (P2)

Dans Cloud Shell (icône `>_` en haut de la console) :

1. Menu ⚙ de Cloud Shell → **Upload** → `04_code/deploy/prod/init_vault_secrets.sh` ;
2. `chmod +x init_vault_secrets.sh`, puis colle la commande `init_secrets_command` des sorties ;
3. Copie dans ton gestionnaire de mots de passe les deux secrets irrécupérables :
   ```
   for n in AUTH_SECRET ATLAS_SECRETS_KEY; do
     id=$(oci vault secret list --compartment-id <compartment_id> --name $n --query 'data[0].id' --raw-output)
     echo "$n=$(oci secrets secret-bundle get --secret-id $id --query 'data."secret-bundle-content".content' --raw-output | base64 -d)"
   done
   ```
   puis `clear` : rien ne doit rester à l'écran.

## Vérifier

- `ssh ubuntu@<public_ip>` fonctionne depuis ton adresse ; `cat ~/ATLAS-READY.txt` existe (fin du cloud-init).
- Sur la VM : `oci vault secret list --auth instance_principal --compartment-id <compartment_id> --vault-id <vault_id> --query 'data[].\"secret-name\"'`
  liste les 7 secrets (preuve que la politique et le groupe dynamique fonctionnent). Sans `--vault-id`,
  Oracle refuse (`NotAuthorizedOrNotFound`) : la politique est limitée à ce Vault.
- Depuis une autre connexion que la tienne : le port 22 ne répond pas ; 80 et 443 répondent une fois l'app lancée.

## Notes

- Les secrets ne passent jamais par Terraform (ils seraient écrits dans son état).
- Un changement d'image Ubuntu ou du cloud-init ne recrée pas la VM (`ignore_changes`).
- L'IP réservée a `prevent_destroy` : un `destroy` de la pile s'arrête dessus, volontairement.
- Groupes dynamiques : la pile les crée dans le domaine d'identité par défaut. Si Oracle refuse,
  créer le groupe `atlas-prod-vm` à la main (Identity → Domains → Default → Dynamic groups,
  règle `ALL {instance.compartment.id = '<compartment_id>'}`) et relancer « Apply ».
- En local plutôt qu'avec Resource Manager : `terraform.tfvars.example`, puis `terraform init && terraform apply`.
