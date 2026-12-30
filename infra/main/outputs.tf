# # Outputs
#
# `dns_records` is the checklist for Cloudflare (docs/deployment.md). Set
# every record to "DNS only" (grey cloud): Edge Services and Scaleway issue
# the certificates, and Cloudflare's proxy would get in the way.

output "dns_records" {
  description = "Records to create in Cloudflare for jssa.fi."
  value = concat(
    [
      { type = "CNAME", name = var.domain, value = module.site_cdn.cname_target, purpose = "web app (Edge Services)" },
      { type = "CNAME", name = "images.${var.domain}", value = module.images_cdn.cname_target, purpose = "catalog images (Edge Services)" },
      { type = "CNAME", name = "api.${var.domain}", value = scaleway_container.api.domain_name, purpose = "API (Serverless Container)" },
      { type = "TXT", name = var.mail_domain, value = scaleway_tem_domain.main.spf_config, purpose = "email SPF" },
      { type = "TXT", name = "${scaleway_tem_domain.main.dkim_name}.${var.mail_domain}", value = scaleway_tem_domain.main.dkim_config, purpose = "email DKIM" },
      { type = "MX", name = var.mail_domain, value = scaleway_tem_domain.main.mx_config, purpose = "email bounces" },
    ],
    scaleway_tem_domain.main.dmarc_name == "" ? [] : [
      { type = "TXT", name = "${scaleway_tem_domain.main.dmarc_name}.${var.mail_domain}", value = scaleway_tem_domain.main.dmarc_config, purpose = "email DMARC" },
    ],
  )
}

output "registry_endpoint" {
  description = "Push the API image here (docs/deployment.md)."
  value       = scaleway_registry_namespace.main.endpoint
}

output "container_id" {
  value = scaleway_container.api.id
}

output "site_bucket" {
  value = scaleway_object_bucket.site.name
}

output "edge_pipeline_ids" {
  description = "For purging the CDN after a release."
  value       = { site = module.site_cdn.pipeline_id, images = module.images_cdn.pipeline_id }
}

output "smtp" {
  description = "SMTP settings for the API's email sending (#19)."
  value = {
    host = scaleway_tem_domain.main.smtp_host
    port = scaleway_tem_domain.main.smtps_port
    user = scaleway_tem_domain.main.smtps_auth_user
  }
}

output "ci_credentials" {
  description = "Scaleway key for GitHub Actions secrets (SCW_ACCESS_KEY / SCW_SECRET_KEY)."
  sensitive   = true
  value = {
    access_key = scaleway_iam_api_key.ci.access_key
    secret_key = scaleway_iam_api_key.ci.secret_key
    project_id = local.project_id
  }
}

output "operator_principal" {
  description = "Who the bucket policies keep access for, besides the apps. Check it before applying."
  value       = local.operator_principal
}
