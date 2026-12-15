# =====================================================================
# Atlas — infrastructure de production sur OCI, région EAU (P1 et P2,
# docs/refonte/23-mise-en-production.md). Tout reste dans l'offre gratuite :
#   - réseau : VCN, sous-réseau public, passerelle internet, liste de sécurité 22/80/443 ;
#   - Vault (coffre par défaut) et clé maîtresse HSM, qui chiffre aussi le disque de la VM ;
#   - VM VM.Standard.A1.Flex (Ampere), Ubuntu 24.04, IP publique RÉSERVÉE (stable pour le DNS) ;
#   - compartiment dédié « atlas-prod » ;
#   - groupe dynamique + politique : la VM lit les secrets de CE Vault, sans clé d'API sur la machine.
#
# Deux façons de l'appliquer :
#   1. Recommandé : OCI Resource Manager (console, aucune clé d'API à créer), voir README.md ;
#   2. En local : `terraform init && terraform apply` avec une clé d'API (terraform.tfvars).
#
# Les secrets eux-mêmes ne passent PAS par Terraform (ils seraient dans l'état) :
# deploy/prod/init_vault_secrets.sh les crée ensuite depuis Cloud Shell.
# =====================================================================

terraform {
  required_version = ">= 1.3"
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = ">= 5.0"
    }
    time = {
      source  = "hashicorp/time"
      version = ">= 0.9"
    }
  }
}

# Dans Resource Manager, les quatre valeurs d'authentification restent vides (null) :
# le service s'authentifie lui-même. En local, elles viennent de terraform.tfvars.
provider "oci" {
  tenancy_ocid     = var.tenancy_ocid
  user_ocid        = var.user_ocid
  fingerprint      = var.fingerprint
  private_key_path = var.private_key_path
  region           = var.region
}

# Compartiment dédié : tout Atlas y vit, et le groupe dynamique de la VM s'appuie dessus.
resource "oci_identity_compartment" "atlas" {
  compartment_id = var.parent_compartment_ocid != null && var.parent_compartment_ocid != "" ? var.parent_compartment_ocid : var.tenancy_ocid
  name           = "atlas-prod"
  description    = "Atlas Learning, production (EAU)"
  enable_delete  = false
}

locals {
  compartment = oci_identity_compartment.atlas.id
  ssh_key     = var.ssh_public_key != "" ? var.ssh_public_key : try(file(pathexpand(var.ssh_public_key_path)), "")
  name        = "atlas-prod"
}

data "oci_identity_availability_domains" "ads" {
  compartment_id = var.tenancy_ocid
}

# --- Réseau ------------------------------------------------------------------
resource "oci_core_vcn" "atlas" {
  compartment_id = local.compartment
  cidr_blocks    = ["10.0.0.0/16"]
  display_name   = "${local.name}-vcn"
  dns_label      = "atlasprod"
}

resource "oci_core_internet_gateway" "igw" {
  compartment_id = local.compartment
  vcn_id         = oci_core_vcn.atlas.id
  display_name   = "${local.name}-igw"
}

resource "oci_core_route_table" "rt" {
  compartment_id = local.compartment
  vcn_id         = oci_core_vcn.atlas.id
  display_name   = "${local.name}-rt"
  route_rules {
    destination       = "0.0.0.0/0"
    network_entity_id = oci_core_internet_gateway.igw.id
  }
}

resource "oci_core_security_list" "sl" {
  compartment_id = local.compartment
  vcn_id         = oci_core_vcn.atlas.id
  display_name   = "${local.name}-sl"

  egress_security_rules {
    destination = "0.0.0.0/0"
    protocol    = "all"
  }
  # SSH : ton adresse seulement (ssh_ingress_cidr, obligatoire).
  ingress_security_rules {
    protocol = "6"
    source   = var.ssh_ingress_cidr
    tcp_options {
      min = 22
      max = 22
    }
  }
  # HTTP (certificat Let's Encrypt et redirection) et HTTPS.
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options {
      min = 80
      max = 80
    }
  }
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options {
      min = 443
      max = 443
    }
  }
  # Messages ICMP de « fragmentation nécessaire » : sans eux, certaines connexions TLS se figent.
  ingress_security_rules {
    protocol = "1"
    source   = "0.0.0.0/0"
    icmp_options {
      type = 3
      code = 4
    }
  }
}

resource "oci_core_subnet" "public" {
  compartment_id    = local.compartment
  vcn_id            = oci_core_vcn.atlas.id
  cidr_block        = "10.0.1.0/24"
  display_name      = "${local.name}-public"
  route_table_id    = oci_core_route_table.rt.id
  security_list_ids = [oci_core_security_list.sl.id]
  dns_label         = "pub"
}

# --- Vault et clé maîtresse (P2) ---------------------------------------------
# Coffre « par défaut » (partagé, gratuit) ; clé AES-256 en module matériel (HSM),
# dans les versions de clé HSM gratuites.
resource "oci_kms_vault" "atlas" {
  compartment_id = local.compartment
  display_name   = "${local.name}-vault"
  vault_type     = "DEFAULT"
}

# L'adresse de gestion d'un Vault neuf met une à deux minutes à exister dans le DNS d'Oracle :
# sans cette attente, la création de la clé échoue (« no such host », premier apply du 2026-12-15).
resource "time_sleep" "vault_dns" {
  depends_on      = [oci_kms_vault.atlas]
  create_duration = "120s"
}

resource "oci_kms_key" "master" {
  depends_on          = [time_sleep.vault_dns]
  compartment_id      = local.compartment
  display_name        = "${local.name}-master"
  management_endpoint = oci_kms_vault.atlas.management_endpoint
  protection_mode     = "HSM"
  key_shape {
    algorithm = "AES"
    length    = 32
  }
}

# --- Droits (le domaine d'identité par défaut, région d'origine) --------------
resource "oci_identity_dynamic_group" "vm" {
  compartment_id = var.tenancy_ocid
  name           = "${local.name}-vm"
  description    = "VM de production Atlas (lecture des secrets de son Vault)"
  # Toute instance du compartiment atlas-prod, qui ne contient que la VM de production.
  matching_rule = "ALL {instance.compartment.id = '${local.compartment}'}"
}

resource "oci_identity_policy" "atlas" {
  compartment_id = var.tenancy_ocid
  name           = "${local.name}-policy"
  description    = "Atlas : la VM lit les secrets de son Vault ; le stockage en bloc chiffre avec la clé maîtresse"
  statements = [
    "Allow dynamic-group ${oci_identity_dynamic_group.vm.name} to read secret-family in compartment id ${local.compartment} where target.vault.id = '${oci_kms_vault.atlas.id}'",
    "Allow service blockstorage to use keys in compartment id ${local.compartment} where target.key.id = '${oci_kms_key.master.id}'",
  ]
}

# --- VM ----------------------------------------------------------------------
data "oci_core_images" "ubuntu" {
  compartment_id           = local.compartment
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "24.04"
  shape                    = "VM.Standard.A1.Flex"
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_instance" "atlas" {
  compartment_id      = local.compartment
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[var.availability_domain_index].name
  display_name        = local.name
  shape               = "VM.Standard.A1.Flex"

  shape_config {
    ocpus         = var.instance_ocpus
    memory_in_gbs = var.instance_memory_gbs
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.public.id
    assign_public_ip = false # l'IP publique est réservée plus bas, pour survivre à la VM
    hostname_label   = "atlas"
  }

  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu.images[0].id
    boot_volume_size_in_gbs = var.boot_volume_gbs
    kms_key_id              = oci_kms_key.master.id # disque chiffré par NOTRE clé (données de mineurs)
  }

  metadata = {
    ssh_authorized_keys = local.ssh_key
    user_data = base64encode(templatefile("${path.module}/cloud-init.yaml", {
      app_domain     = var.app_domain
      auth_domain    = var.auth_domain
      site_domain    = var.site_domain
      vault_id       = oci_kms_vault.atlas.id
      compartment_id = local.compartment
    }))
  }

  # La politique doit exister avant que le disque soit chiffré par la clé.
  depends_on = [oci_identity_policy.atlas]

  lifecycle {
    # Une nouvelle image Ubuntu ou un cloud-init modifié ne doivent pas recréer la VM de production.
    ignore_changes = [source_details[0].source_id, metadata]
  }
}

# --- IP publique réservée ------------------------------------------------------
data "oci_core_vnic_attachments" "atlas" {
  compartment_id = local.compartment
  instance_id    = oci_core_instance.atlas.id
}

data "oci_core_private_ips" "atlas" {
  vnic_id = data.oci_core_vnic_attachments.atlas.vnic_attachments[0].vnic_id
}

resource "oci_core_public_ip" "atlas" {
  compartment_id = local.compartment
  display_name   = "${local.name}-ip"
  lifetime       = "RESERVED"
  private_ip_id  = data.oci_core_private_ips.atlas.private_ips[0].id
  lifecycle {
    prevent_destroy = true # le DNS pointe dessus
  }
}
