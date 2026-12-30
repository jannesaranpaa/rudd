# # Edge Services: CDN and TLS for the web app and the catalog images
#
# Each site is a pipeline of stages: head → DNS (custom domain) → TLS
# (managed certificate) → cache → backend (an Object Storage bucket).
#
# - **Web app** at <domain> uses the site bucket in website mode, so
#   unknown paths fall back to index.html. Hashed assets are cached long.
#   index.html and the service worker are uploaded with no-cache (#18).
# - **Catalog images** at images.<domain> use the images bucket. Only
#   catalog/ is publicly readable, so user/ photos can't leak through the
#   CDN.

resource "scaleway_edge_services_plan" "main" {
  name = var.edge_plan
}

module "site_cdn" {
  source      = "./modules/edge_site"
  name        = "rudd-web"
  fqdn        = var.domain
  bucket_name = scaleway_object_bucket.site.name
  region      = var.region
  is_website  = true
  # Most of the site is content-hashed and immutable. Origin headers decide,
  # and this short fallback applies only when none is set.
  fallback_ttl = 300
  depends_on   = [scaleway_edge_services_plan.main]
}

module "images_cdn" {
  source       = "./modules/edge_site"
  name         = "rudd-images"
  fqdn         = "images.${var.domain}"
  bucket_name  = scaleway_object_bucket.images.name
  region       = var.region
  is_website   = false
  fallback_ttl = 86400
  depends_on   = [scaleway_edge_services_plan.main]
}
