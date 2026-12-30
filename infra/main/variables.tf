variable "region" {
  description = "Scaleway region for everything."
  type        = string
  default     = "fr-par"
}

variable "name_prefix" {
  description = "Prefix for globally unique names (buckets, registry)."
  type        = string
  default     = "rudd-jssa"
}

variable "domain" {
  description = "The app's domain. The API is api.<domain>, images images.<domain>."
  type        = string
  default     = "rudd.jssa.fi"
}

variable "mail_domain" {
  description = <<-EOT
    Domain Rudd sends email from. It can't be `domain` itself: that name is
    a CNAME to Edge Services, and DNS doesn't allow other records (SPF,
    DKIM) next to a CNAME.
  EOT
  type        = string
  default     = "mail.rudd.jssa.fi"
}

variable "operator_access_key" {
  description = <<-EOT
    Access key of the person or app running Terraform (SCW_ACCESS_KEY,
    passed by `just infra`). Its owner is written into the bucket policies,
    because a Scaleway bucket policy denies everyone it doesn't list,
    including the bucket owner.
  EOT
  type        = string
}

variable "api_image_tag" {
  description = "Tag of the API image to run. Empty until the first release pushes an image (#18), and the container is only created once it's set."
  type        = string
  default     = ""
}

variable "api_custom_domain_enabled" {
  description = <<-EOT
    Attach api.<domain> to the container. Scaleway checks the CNAME when
    attaching, so turn this on only after the DNS record exists
    (docs/deployment.md).
  EOT
  type        = bool
  default     = false
}

variable "edge_plan" {
  description = "Edge Services subscription plan."
  type        = string
  default     = "starter"
}
