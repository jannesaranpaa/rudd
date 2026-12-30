# Deployment

How Rudd's production environment on Scaleway is created and changed. The
architecture is in [`architecture.md` §9](architecture.md#9-deployment-scaleway).
This document is the runbook.

Everything is **Terraform** in [`infra/`](../infra). Nothing is created by
hand in the Scaleway console. The one exception is the DNS records, which
live at Cloudflare and are added by hand from a Terraform output (§4).

## 1. What exists

| Piece | Resource | Address |
|-------|----------|---------|
| Web app | Object Storage bucket `rudd-jssa-site` (website mode) behind Edge Services | `https://rudd.jssa.fi` |
| Catalog images | Bucket `rudd-jssa-images` (`catalog/` public, `user/` private) behind Edge Services | `https://images.rudd.jssa.fi` |
| API | Serverless Container `api` (scales to zero), images in private registry `rudd-jssa` | `https://api.rudd.jssa.fi` |
| Database | Serverless SQL Database `rudd` (PostgreSQL, scales to zero) | IAM-authenticated, TLS |
| Email | Transactional Email domain, on the `essential` plan (300 emails a month included, no commitment) | sends from `mail.rudd.jssa.fi` |
| Identities | IAM applications `rudd-api` (runtime) and `rudd-ci` (releases), least privilege | |
| Terraform state | Private, versioned bucket `rudd-jssa-tfstate` | |

Why email uses `mail.rudd.jssa.fi`: the app itself is at `rudd.jssa.fi`,
which is a CNAME to Edge Services. DNS doesn't allow other records (SPF,
DKIM) on a name that has a CNAME, so mail needs its own name.

### What costs money

Every resource is billed by Scaleway's pricing at the time of use. Check
<https://www.scaleway.com/en/pricing/> before applying.

- **Edge Services**: a monthly plan (`starter`). This is the one fixed cost.
- **Serverless Containers and Serverless SQL**: billed for actual use. Both
  **scale to zero**, so an idle app costs close to nothing. The trade-off is
  a cold start of a few seconds on the first request after idling.
- **Object Storage and the Container Registry**: storage and traffic.
- **Transactional Email**: the `essential` plan, with 300 emails a month
  included and messages beyond that billed. The plan is a per-project
  subscription that Terraform can't manage. It was activated with
  `scw tem offer-subscriptions update name=essential` and can be cancelled
  at any time.
- **IAM**: free.

## 2. Credentials

Terraform runs with **your** key from the git-ignored `.env.prod`
(`SCW_ACCESS_KEY`, `SCW_SECRET_KEY`, `SCW_DEFAULT_ORGANIZATION_ID`,
`SCW_DEFAULT_PROJECT_ID`). The `just infra*` recipes load it, map it to the
`AWS_*` variables the S3 state backend expects, and pass your access key to
Terraform. Your key's owner is written into the bucket policies:
Scaleway bucket policies deny everyone they don't list, including the
owner.

Check `terraform output operator_principal` (or the plan) before applying.
It must be you.

## 3. First-time setup

```bash
# 1. The state bucket (local state, one resource). Once only.
just infra-bootstrap init
just infra-bootstrap plan
just infra-bootstrap apply

# 2. Everything else, with state in that bucket.
just infra init
just infra plan        # review: 28 resources on the first run (the API container comes with the first release)
just infra apply
```

`infra/bootstrap/terraform.tfstate` stays on your machine (gitignored). If
it's ever lost, re-import the bucket:
`just infra-bootstrap import scaleway_object_bucket.state fr-par/rudd-jssa-tfstate`.

## 4. DNS at Cloudflare

```bash
just infra output -json dns_records
```

Create every listed record in the Cloudflare dashboard for `jssa.fi`, with
the **proxy off ("DNS only", grey cloud)**. Scaleway issues the TLS
certificates and needs to see its own endpoints.

| Record | Purpose |
|--------|---------|
| `CNAME rudd.jssa.fi` | Web app → Edge Services |
| `CNAME images.rudd.jssa.fi` | Catalog images → Edge Services |
| `CNAME api.rudd.jssa.fi` | API → Serverless Container (listed after the first release) |
| `TXT mail.rudd.jssa.fi` | Email SPF |
| `TXT <dkim>.mail.rudd.jssa.fi` | Email DKIM |
| `MX mail.rudd.jssa.fi` | Email bounces |
| `TXT _dmarc…` (if listed) | Email DMARC |

Edge Services and Transactional Email check the records on their own
schedule, and certificates and domain verification follow within minutes
to hours.

### Attaching the API domain

This happens after the first release (§5), once the container exists.
Scaleway refuses to attach `api.rudd.jssa.fi` until the CNAME exists. Once
it does:

```bash
just infra apply -var api_custom_domain_enabled=true
```

Then make it permanent: set `api_custom_domain_enabled = true` as the
default in `infra/main/variables.tf` and commit the change.

## 5. Releases

The release workflow (#18) uses the **`rudd-ci`** key, not yours:

```bash
just infra output -json ci_credentials   # → GitHub Actions secrets
```

A release builds and pushes `rudd-api:<version>` to the registry, runs
`rudd migrate` against the database, deploys that tag to the container
(`api_image_tag`), uploads the web app to the site bucket, and purges the
CDN.

**The API container is created by the first release.** Scaleway won't
create a container for an image that doesn't exist yet, so until then
there's a registry and a namespace but no container. That's also when the
`api.rudd.jssa.fi` record appears in `dns_records`.

## 6. Changing infrastructure

1. Edit `infra/` on a feature branch.
2. `just infra-check` (also in CI, the `workflows` job): formatting and
   validation, no credentials needed.
3. `just infra plan`, and put the summary in the PR.
4. After review and merge, `just infra apply`.

Plans need production access, so they run locally rather than in CI. The
state bucket is versioned: any earlier state can be restored from its
version history.

### Rotating the API keys

Scaleway gives the `rudd-api` and `rudd-ci` keys a one-year expiry
(`just infra output api_key_expiry`). Terraform deliberately ignores the
expiry, so keys aren't rotated by accident. Rotate them before they expire:

```bash
just infra apply -replace=scaleway_iam_api_key.api   # new DB URL and S3 keys roll out with the container
just infra apply -replace=scaleway_iam_api_key.ci    # then update the GitHub Actions secrets
```
