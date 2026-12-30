# # The API: a Serverless Container built from images in a private registry
#
# Terraform owns the container's configuration; the release workflow
# (.github/workflows/release.yml) owns which image it runs. A release pushes
# `rudd-api:<version>`, runs migrations, and points the container at the new
# tag, so Terraform ignores `image` after creating the container.
#
# Scaleway refuses to create a container whose image doesn't exist yet,
# even undeployed. So the container is created only once there's an image
# (`api_initial_image_tag` set), which is after the first release has
# pushed one (docs/deployment.md §5). Until then the registry and namespace
# are ready and the API simply doesn't exist yet.

resource "scaleway_registry_namespace" "main" {
  name        = var.name_prefix
  description = "Rudd container images"
  is_public   = false
}

resource "scaleway_container_namespace" "main" {
  name        = "rudd"
  description = "Rudd backend"
}

locals {
  api_released = var.api_initial_image_tag != ""
}

resource "scaleway_container" "api" {
  count        = local.api_released ? 1 : 0
  name         = "api"
  namespace_id = scaleway_container_namespace.main.id
  image        = "${scaleway_registry_namespace.main.endpoint}/rudd-api:${var.api_initial_image_tag}"

  # The server reads PORT (backend/src/core/config.rs).
  port = 8080

  # The smallest instance Scaleway offers: 70 mvCPU and 128 MB
  # (docs: Serverless Containers limitations). The Rust server idles at a
  # few MB. Revisit when image uploads go live: decoding a large phone
  # photo can need more than 128 MB (core/imaging.rs).
  cpu_limit = 70
  # 128 MiB, written as Scaleway stores it (rounded to whole megabytes),
  # or every plan would show a change.
  memory_limit_bytes = 134 * 1000 * 1000

  # Nothing runs while there's no traffic: Scaleway scales to zero after
  # 15 idle minutes, and the next request has a cold start of a few
  # seconds. At most one instance, which is plenty for early traffic and
  # caps the cost. Raise max_scale when needed.
  min_scale = 0
  max_scale = 1
  privacy   = "public"
  protocol  = "http1"
  timeout   = 60

  https_connections_only = true

  # /healthz never touches the database, so a sleeping serverless database
  # doesn't get a healthy container restarted (core/health.rs).
  liveness_probe {
    failure_threshold = 3
    interval          = "10s"
    timeout           = "5s"
    http {
      path = "/healthz"
    }
  }

  environment_variables = {
    RUDD_LOG_FORMAT         = "json"
    RUDD_FRONTEND_ORIGIN    = "https://${var.domain}"
    RUDD_DB_MAX_CONNECTIONS = "5"
    S3_ENDPOINT             = "https://s3.${var.region}.scw.cloud"
    S3_REGION               = var.region
    S3_BUCKET               = scaleway_object_bucket.images.name
    S3_PUBLIC_BASE_URL      = "https://images.${var.domain}"
    # Transactional Email over implicit TLS. The user is the project; the
    # password is the API key's secret (its policy allows SMTP sending).
    RUDD_MAIL_FROM = "Rudd <noreply@${var.mail_domain}>"
    SMTP_HOST      = scaleway_tem_domain.main.smtp_host
    SMTP_PORT      = tostring(scaleway_tem_domain.main.smtps_port)
    SMTP_TLS       = "tls"
    SMTP_USERNAME  = scaleway_tem_domain.main.smtps_auth_user
  }

  secret_environment_variables = {
    DATABASE_URL  = local.database_url
    S3_ACCESS_KEY = scaleway_iam_api_key.api.access_key
    S3_SECRET_KEY = scaleway_iam_api_key.api.secret_key
    SMTP_PASSWORD = scaleway_iam_api_key.api.secret_key
  }

  lifecycle {
    # Releases deploy new tags. Without this, the next apply would roll the
    # API back to the image it was created from.
    ignore_changes = [image]
  }
}

# api.<domain>, with a managed certificate. Scaleway verifies the CNAME
# when attaching, hence the switch (see variables.tf).
resource "scaleway_container_domain" "api" {
  count        = local.api_released && var.api_custom_domain_enabled ? 1 : 0
  container_id = scaleway_container.api[0].id
  hostname     = "api.${var.domain}"
}
