# # Transactional Email: verification and password-reset mail (#19, #20)
#
# DNS for jssa.fi is at Cloudflare, so records are added there by hand
# (outputs.tf lists them) and Scaleway checks them on its own schedule.
# Creating the domain accepts Scaleway's Transactional Email terms of
# service (`accept_tos`), which is a deliberate choice for this project.

resource "scaleway_tem_domain" "main" {
  name       = var.mail_domain
  accept_tos = true
  autoconfig = false
}
