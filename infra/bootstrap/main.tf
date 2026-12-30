# # Bootstrap: the Terraform state bucket
#
# The main stack (../main) keeps its state in Object Storage, but that
# bucket can't be created by the stack that stores its state in it. This
# tiny stack creates only the state bucket. Its own state is a local file
# (gitignored), holding a single resource. If it's ever lost, the bucket
# can be re-imported:
#   terraform import scaleway_object_bucket.state fr-par/rudd-jssa-tfstate
#
# Apply it once, before the main stack: `just infra-bootstrap apply`.

terraform {
  required_version = ">= 1.10"
  required_providers {
    scaleway = {
      source  = "scaleway/scaleway"
      version = "~> 2.96"
    }
  }
}

# Credentials and project come from SCW_* environment variables (.env.prod).
provider "scaleway" {
  region = "fr-par"
}

variable "state_bucket" {
  description = "Name of the bucket that holds Terraform state. Bucket names are global across Scaleway."
  type        = string
  default     = "rudd-jssa-tfstate"
}

resource "scaleway_object_bucket" "state" {
  name = var.state_bucket

  # Private (the default), and versioned, so any earlier state can be
  # restored after a bad apply. State contains secrets (API keys, DB
  # credentials).
  versioning {
    enabled = true
  }

  # Keep 90 days of history, then let old state versions expire.
  lifecycle_rule {
    enabled = true
    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }

  tags = { app = "rudd", purpose = "terraform-state" }

  lifecycle {
    prevent_destroy = true
  }
}

output "state_bucket" {
  value = scaleway_object_bucket.state.name
}
