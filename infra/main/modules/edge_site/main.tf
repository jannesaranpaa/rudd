# One Edge Services pipeline serving an Object Storage bucket at a custom
# domain with a managed certificate: head → DNS → TLS → cache → backend.

terraform {
  required_providers {
    scaleway = { source = "scaleway/scaleway" }
  }
}

variable "name" {
  type = string
}
variable "fqdn" {
  description = "The custom domain, e.g. rudd.jssa.fi."
  type        = string
}
variable "bucket_name" {
  type = string
}
variable "region" {
  type = string
}
variable "is_website" {
  description = "Use the bucket's website endpoint (index and error documents)."
  type        = bool
}
variable "fallback_ttl" {
  description = "Seconds to cache responses that have no Cache-Control header."
  type        = number
}

resource "scaleway_edge_services_pipeline" "this" {
  name = var.name
}

resource "scaleway_edge_services_backend_stage" "this" {
  pipeline_id = scaleway_edge_services_pipeline.this.id
  s3_backend_config {
    bucket_name   = var.bucket_name
    bucket_region = var.region
    is_website    = var.is_website
  }
}

resource "scaleway_edge_services_cache_stage" "this" {
  pipeline_id      = scaleway_edge_services_pipeline.this.id
  backend_stage_id = scaleway_edge_services_backend_stage.this.id
  fallback_ttl     = var.fallback_ttl
}

resource "scaleway_edge_services_tls_stage" "this" {
  pipeline_id         = scaleway_edge_services_pipeline.this.id
  cache_stage_id      = scaleway_edge_services_cache_stage.this.id
  managed_certificate = true
}

resource "scaleway_edge_services_dns_stage" "this" {
  pipeline_id  = scaleway_edge_services_pipeline.this.id
  tls_stage_id = scaleway_edge_services_tls_stage.this.id
  fqdns        = [var.fqdn]
}

resource "scaleway_edge_services_head_stage" "this" {
  pipeline_id   = scaleway_edge_services_pipeline.this.id
  head_stage_id = scaleway_edge_services_dns_stage.this.id
}

output "pipeline_id" {
  value = scaleway_edge_services_pipeline.this.id
}

output "cname_target" {
  description = "Where the custom domain's CNAME must point."
  # default_fqdn is filled in by Scaleway just after creation, so it can be
  # empty in state right after the first apply. It's always
  # <pipeline-id>.svc.edge.scw.cloud.
  value = coalesce(
    scaleway_edge_services_dns_stage.this.default_fqdn,
    "${scaleway_edge_services_pipeline.this.id}.svc.edge.scw.cloud",
  )
}
