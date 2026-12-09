resource "google_artifact_registry_repository" "app" {
  repository_id = "app"
  location      = var.region
  format        = "DOCKER"

  # Policies take effect only when dry run is off; set explicitly.
  cleanup_policy_dry_run = false

  # Keep the 5 most recent image versions for rollback.
  # A version matching both KEEP and DELETE is kept.
  cleanup_policies {
    id     = "keep-5-most-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 5
    }
  }

  # Delete every other version, tagged or untagged.
  cleanup_policies {
    id     = "delete-others"
    action = "DELETE"
    condition {
      tag_state = "ANY"
    }
  }

  depends_on = [google_project_service.enabled]
}
