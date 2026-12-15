output "public_ip" {
  value       = oci_core_public_ip.atlas.ip_address
  description = "IP publique réservée : cible des enregistrements DNS A (app., auth., puis le site)."
}

output "ssh" {
  value = "ssh ubuntu@${oci_core_public_ip.atlas.ip_address}"
}

output "compartment_id" {
  value = local.compartment
}

output "vault_id" {
  value = oci_kms_vault.atlas.id
}

output "master_key_id" {
  value = oci_kms_key.master.id
}

output "init_secrets_command" {
  description = "À coller dans Cloud Shell, depuis 04_code/deploy/prod (P2)."
  value       = "OCI_VAULT_ID=${oci_kms_vault.atlas.id} OCI_COMPARTMENT_ID=${local.compartment} OCI_KEY_ID=${oci_kms_key.master.id} ./init_vault_secrets.sh"
}
