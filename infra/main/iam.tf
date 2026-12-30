# # Identities and least-privilege keys
#
# Two IAM applications, each with only what it needs in this project:
#
# - **rudd-api**: the running server. It reads and writes image objects,
#   uses the database, and sends email. It can't create or delete
#   infrastructure.
# - **rudd-ci**: the release workflow (#18). It pushes images, deploys the
#   container, uploads the web app, purges the CDN, and runs migrations.
#
# Their keys end up in Terraform state (private, versioned bucket). The API
# key is injected into the container as secrets. The CI key is an output,
# for GitHub Actions secrets.

data "scaleway_account_project" "current" {}

# Whoever runs Terraform, so the bucket policies keep them in.
data "scaleway_iam_api_key" "operator" {
  access_key = var.operator_access_key
}

locals {
  project_id = data.scaleway_account_project.current.id
  # A key belongs to either a user or an application. The other field is
  # null or empty.
  operator_user = data.scaleway_iam_api_key.operator.user_id
  operator_principal = (
    local.operator_user != null && local.operator_user != ""
    ? "user_id:${local.operator_user}"
    : "application_id:${data.scaleway_iam_api_key.operator.application_id}"
  )
}

resource "scaleway_iam_application" "api" {
  name        = "rudd-api"
  description = "The Rudd API server at runtime."
}

resource "scaleway_iam_policy" "api" {
  name           = "rudd-api"
  description    = "Runtime access for the Rudd API: images, database, email."
  application_id = scaleway_iam_application.api.id
  rule {
    project_ids = [local.project_id]
    permission_set_names = [
      "ObjectStorageObjectsRead",
      "ObjectStorageObjectsWrite",
      "ObjectStorageObjectsDelete",
      "ObjectStorageBucketsRead",
      "ServerlessSQLDatabaseDataReadWrite",
      "TransactionalEmailEmailSmtpCreate",
    ]
  }
}

resource "scaleway_iam_api_key" "api" {
  application_id     = scaleway_iam_application.api.id
  default_project_id = local.project_id

  # Scaleway gives new keys a one-year expiry. Without this, Terraform sees
  # that as drift and replaces (rotates) the key on every apply, which would
  # pull the credentials out from under the running app. Rotation is a
  # deliberate step instead: see `api_key_expiry` and docs/deployment.md §6.
  lifecycle {
    ignore_changes = [expires_at]
  }
  description = "Rudd API runtime (managed by Terraform)"
}

resource "scaleway_iam_application" "ci" {
  name        = "rudd-ci"
  description = "GitHub Actions release workflow for Rudd."
}

resource "scaleway_iam_policy" "ci" {
  name           = "rudd-ci"
  description    = "Release access for Rudd CI: images, container, web app, CDN, migrations."
  application_id = scaleway_iam_application.ci.id
  rule {
    project_ids = [local.project_id]
    permission_set_names = [
      "ContainerRegistryFullAccess",
      "ContainersFullAccess",
      "ObjectStorageObjectsRead",
      "ObjectStorageObjectsWrite",
      "ObjectStorageObjectsDelete",
      "ObjectStorageBucketsRead",
      "EdgeServicesFullAccess",
      # Migrations create and alter tables. The DataReadWrite set
      # the API has can't ("permission denied for schema public").
      "ServerlessSQLDatabaseReadWrite",
    ]
  }
}

resource "scaleway_iam_api_key" "ci" {
  application_id     = scaleway_iam_application.ci.id
  default_project_id = local.project_id

  # Scaleway gives new keys a one-year expiry. Without this, Terraform sees
  # that as drift and replaces (rotates) the key on every apply, which would
  # pull the credentials out from under the running app. Rotation is a
  # deliberate step instead: see `api_key_expiry` and docs/deployment.md §6.
  lifecycle {
    ignore_changes = [expires_at]
  }
  description = "Rudd CI releases (managed by Terraform)"
}
