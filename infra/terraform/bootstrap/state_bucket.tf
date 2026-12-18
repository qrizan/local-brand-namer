# Google-managed encryption is accepted: CMEK keys cannot be deleted and
# a lost key makes the state unreadable. State holds no secrets.
# No usage logs: they need a separate log bucket. Config changes are already
# recorded in Admin Activity audit logs, which Google recommends over usage logs.
#trivy:ignore:GCP-0066
#trivy:ignore:GCP-0077
resource "google_storage_bucket" "tfstate" {
  name     = "${var.project_id}-tfstate"
  location = var.region

  # Final teardown: destroy may delete the bucket and the objects in it.
  # While the project was in use this was "PREVENT", so no plan could delete it.
  deletion_policy = "DELETE"
  force_destroy   = true

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  # Every state write creates a new object version; old ones allow recovery.
  versioning {
    enabled = true
  }

  # Keep the 10 most recent noncurrent versions; delete older ones.
  lifecycle_rule {
    condition {
      num_newer_versions = 10
      with_state         = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }

  depends_on = [google_project_service.enabled]
}
