# Pool for identities from outside GCP. A deleted pool ID cannot be reused
# for about 30 days (soft delete).
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"

  depends_on = [google_project_service.enabled]
}

# Trusts OIDC tokens issued by GitHub Actions, only for this repository on main.
resource "google_iam_workload_identity_pool_provider" "github_actions" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  # Copy token claims into attributes; conditions and IAM bindings use them.
  attribute_mapping = {
    "google.subject"                = "assertion.sub"
    "attribute.repository_id"       = "assertion.repository_id"
    "attribute.repository_owner_id" = "assertion.repository_owner_id"
    "attribute.ref"                 = "assertion.ref"
  }

  # Numeric IDs cannot be reused after a rename or delete, unlike names.
  attribute_condition = <<-EOT
    assertion.repository_id == "${var.github_repository_id}" &&
    assertion.repository_owner_id == "${var.github_repository_owner_id}" &&
    assertion.ref == "refs/heads/main"
  EOT
}
