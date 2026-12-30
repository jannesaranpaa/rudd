# # Object Storage: the web app and the images
#
# Scaleway bucket policies are **exclusive**: once a bucket has a policy,
# only the principals it lists can use the bucket, and that includes the
# owner. Each policy therefore names the operator (whoever runs Terraform),
# the applications that need access, and anonymous readers only where
# content is public.

locals {
  site_bucket   = "${var.name_prefix}-site"
  images_bucket = "${var.name_prefix}-images"
  owners        = [local.operator_principal, "application_id:${scaleway_iam_application.ci.id}"]
}

# ── Web app: the static build, served by Edge Services at <domain> ──

resource "scaleway_object_bucket" "site" {
  name = local.site_bucket
  tags = { app = "rudd", purpose = "web-app" }
}

# Website mode: "/" serves index.html. Every other unknown path also
# serves index.html, because the app routes in the browser (/diary, /me…).
resource "scaleway_object_bucket_website_configuration" "site" {
  bucket = scaleway_object_bucket.site.name
  index_document {
    suffix = "index.html"
  }
  error_document {
    key = "index.html"
  }
}

resource "scaleway_object_bucket_policy" "site" {
  bucket = scaleway_object_bucket.site.name
  policy = jsonencode({
    Version = "2023-04-17"
    Statement = [
      {
        Sid       = "OwnersManageTheSite"
        Effect    = "Allow"
        Principal = { SCW = local.owners }
        Action    = ["s3:*"]
        Resource  = [local.site_bucket, "${local.site_bucket}/*"]
      },
      {
        Sid       = "EveryoneReadsTheSite"
        Effect    = "Allow"
        Principal = "*"
        Action    = ["s3:GetObject"]
        Resource  = ["${local.site_bucket}/*"]
      },
    ]
  })
}

# ── Images: public catalog/ via Edge Services, private user/ via presigned URLs ──

resource "scaleway_object_bucket" "images" {
  name = local.images_bucket
  tags = { app = "rudd", purpose = "images" }
}

resource "scaleway_object_bucket_policy" "images" {
  bucket = scaleway_object_bucket.images.name
  policy = jsonencode({
    Version = "2023-04-17"
    Statement = [
      {
        Sid       = "OwnersManageImages"
        Effect    = "Allow"
        Principal = { SCW = local.owners }
        Action    = ["s3:*"]
        Resource  = [local.images_bucket, "${local.images_bucket}/*"]
      },
      {
        Sid       = "ApiReadsAndWritesImages"
        Effect    = "Allow"
        Principal = { SCW = "application_id:${scaleway_iam_application.api.id}" }
        Action    = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"]
        Resource  = [local.images_bucket, "${local.images_bucket}/*"]
      },
      {
        # Only catalog images are public. user/ is reachable solely through
        # presigned URLs signed by the API (docs/architecture.md §3.7).
        Sid       = "EveryoneReadsCatalogImages"
        Effect    = "Allow"
        Principal = "*"
        Action    = ["s3:GetObject"]
        Resource  = ["${local.images_bucket}/catalog/*"]
      },
    ]
  })
}
