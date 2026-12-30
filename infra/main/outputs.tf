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
      { type = "TXT", name = var.mail_domain, value = scaleway_tem_domain.main.spf_value, purpose = "email SPF" },
      # dkim_name and dmarc_name are already full names (with a trailing dot).
      { type = "TXT", name = trimsuffix(scaleway_tem_domain.main.dkim_name, "."), value = scaleway_tem_domain.main.dkim_config, purpose = "email DKIM" },
      { type = "MX", name = var.mail_domain, value = trimsuffix(scaleway_tem_domain.main.mx_config, "."), purpose = "email bounces" },
    ],
    # The API's record exists once the container does (first release, #18).
    local.api_released ? [
      { type = "CNAME", name = "api.${var.domain}", value = replace(scaleway_container.api[0].public_endpoint, "/^https?:\\/\\//", ""), purpose = "API (Serverless Container)" },
    ] : [],
    scaleway_tem_domain.main.dmarc_name == "" ? [] : [
      { type = "TXT", name = trimsuffix(scaleway_tem_domain.main.dmarc_name, "."), value = scaleway_tem_domain.main.dmarc_config, purpose = "email DMARC" },
    ],
  )
}

output "registry_endpoint" {
  description = "Push the API image here (docs/deployment.md)."
  value       = scaleway_registry_namespace.main.endpoint
}

output "container_id" {
  description = "The API container, once the first release has created it."
  value       = local.api_released ? scaleway_container.api[0].id : null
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
  description = "Secrets of the GitHub `production` environment, which the release workflow uses (`just release-setup`)."
  sensitive   = true
  value = {
    access_key = scaleway_iam_api_key.ci.access_key
    secret_key = scaleway_iam_api_key.ci.secret_key
    # Migrations run as the CI application, which may change the schema.
    database_url = replace(
      scaleway_sdb_sql_database.main.endpoint,
      "postgres://",
      "postgres://${scaleway_iam_application.ci.id}:${scaleway_iam_api_key.ci.secret_key}@",
    )
  }
}

output "release_settings" {
  description = "Variables of the GitHub `production` environment, which the release workflow uses (`just release-setup`)."
  value = {
    SCW_DEFAULT_ORGANIZATION_ID = data.scaleway_account_project.current.organization_id
    SCW_DEFAULT_PROJECT_ID      = local.project_id
    SCW_DEFAULT_REGION          = var.region
    RUDD_REGISTRY               = scaleway_registry_namespace.main.endpoint
    RUDD_CONTAINER_NAMESPACE_ID = basename(scaleway_container_namespace.main.id)
    RUDD_SITE_BUCKET            = scaleway_object_bucket.site.name
    RUDD_SITE_PIPELINE_ID       = module.site_cdn.pipeline_id
    RUDD_SITE_URL               = "https://${var.domain}"
    RUDD_API_URL                = "https://api.${var.domain}"
  }
}

output "operator_principal" {
  description = "Who the bucket policies keep access for, besides the apps. Check it before applying."
  value       = local.operator_principal
}

output "api_key_expiry" {
  description = "When the runtime and CI keys expire. Rotate them before this (docs/deployment.md §6)."
  value = {
    api = scaleway_iam_api_key.api.expires_at
    ci  = scaleway_iam_api_key.ci.expires_at
  }
}
