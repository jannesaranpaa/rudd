# # Serverless SQL Database (PostgreSQL)
#
# It scales to zero when idle, which fits a new app's traffic. The API
# connects with IAM credentials: the user is the rudd-api application id and
# the password is its API key secret. That gives the database no password of
# its own to manage. Migrations need pg_trgm and citext, which Serverless SQL
# supports.

resource "scaleway_sdb_sql_database" "main" {
  name    = "rudd"
  min_cpu = 0
  max_cpu = 4
}

locals {
  # endpoint: postgres://<id>.pg.sdb.fr-par.scw.cloud:5432/rudd?sslmode=require
  database_url = replace(
    scaleway_sdb_sql_database.main.endpoint,
    "postgres://",
    "postgres://${scaleway_iam_application.api.id}:${scaleway_iam_api_key.api.secret_key}@",
  )
}
