# # Rudd production infrastructure on Scaleway
#
# Everything the app runs on, declared here (docs/architecture.md §9,
# docs/deployment.md). Nothing is created by hand in the console.
#
# State lives in the bucket created by ../bootstrap. Run Terraform through
# the `just infra` recipe, which loads credentials from the git-ignored
# .env.prod.

terraform {
  required_version = ">= 1.10"
  required_providers {
    scaleway = {
      source  = "scaleway/scaleway"
      version = "~> 2.96"
    }
  }

  # Scaleway Object Storage speaks S3. The AWS-specific checks don't apply,
  # and credentials come from AWS_* variables (mapped from SCW_* by `just`).
  backend "s3" {
    bucket                      = "rudd-jssa-tfstate"
    key                         = "main.tfstate"
    region                      = "fr-par"
    endpoints                   = { s3 = "https://s3.fr-par.scw.cloud" }
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }
}

provider "scaleway" {
  region = var.region
}
