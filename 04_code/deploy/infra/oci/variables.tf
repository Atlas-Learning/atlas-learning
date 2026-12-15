# --- Authentification --------------------------------------------------------
# Resource Manager : laisser user_ocid, fingerprint et private_key_path vides ; tenancy_ocid et
# region sont remplis par le service. En local : voir terraform.tfvars.example.
variable "tenancy_ocid" { type = string }
variable "user_ocid" {
  type    = string
  default = null
}
variable "fingerprint" {
  type    = string
  default = null
}
variable "private_key_path" {
  type    = string
  default = null
}
variable "region" {
  type        = string
  description = "Région d'origine du compte (l'offre gratuite n'existe que là) : me-abudhabi-1."
  default     = "me-abudhabi-1"
}
variable "parent_compartment_ocid" {
  type        = string
  description = "Compartiment parent du compartiment atlas-prod. Vide = racine du compte."
  default     = ""
}

# --- VM ----------------------------------------------------------------------
# Plafond de l'offre gratuite A1 relevé dans ce dépôt : 2 OCPU / 12 Go au total (à revérifier
# sur la page « Always Free Resources » d'Oracle au moment de l'apply).
variable "instance_ocpus" {
  type    = number
  default = 2
}
variable "instance_memory_gbs" {
  type    = number
  default = 12
}
variable "boot_volume_gbs" {
  type        = number
  description = "Disque de démarrage (l'offre gratuite couvre 200 Go de stockage en bloc au total)."
  default     = 100
}
variable "availability_domain_index" {
  type        = number
  description = "0 par défaut. Si Oracle répond « Out of host capacity », réessayer plus tard (une seule zone en EAU)."
  default     = 0
}
variable "ssh_public_key" {
  type        = string
  description = "Contenu de ta clé publique SSH (ssh-ed25519 AAAA…). Prioritaire sur ssh_public_key_path."
  default     = ""
}
variable "ssh_public_key_path" {
  type        = string
  description = "En local seulement : chemin de la clé publique SSH."
  default     = "~/.ssh/id_ed25519.pub"
}
variable "ssh_ingress_cidr" {
  type        = string
  description = "Seule adresse autorisée en SSH, au format x.x.x.x/32 (ton adresse publique)."
  validation {
    condition     = can(cidrhost(var.ssh_ingress_cidr, 0)) && var.ssh_ingress_cidr != "0.0.0.0/0"
    error_message = "Donne ton adresse publique en /32 : le SSH ouvert à tout internet est refusé."
  }
}

# --- Domaines ----------------------------------------------------------------
variable "app_domain" {
  type    = string
  default = "app.atlaslearning.ae"
}
variable "auth_domain" {
  type    = string
  default = "auth.atlaslearning.ae"
}
variable "site_domain" {
  type    = string
  default = "atlaslearning.ae"
}
