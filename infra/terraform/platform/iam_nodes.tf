# Dedicated service account for GKE nodes instead of the Compute Engine
# default service account. It gets only what nodes need.
resource "google_service_account" "nodes" {
  account_id   = "gke-nodes"
  display_name = "GKE nodes"
}

# Minimum role for a node service account: write logs and metrics,
# read cluster configuration.
resource "google_project_iam_member" "nodes_default" {
  project = var.project_id
  role    = "roles/container.defaultNodeServiceAccount"
  member  = "serviceAccount:${google_service_account.nodes.email}"
}

# The app repository belongs to the bootstrap stack. Reading it here makes
# plan fail early if it does not exist.
data "google_artifact_registry_repository" "app" {
  location      = var.region
  repository_id = "app"
}

# Nodes pull images from the app repository only.
resource "google_artifact_registry_repository_iam_member" "nodes_reader" {
  location   = data.google_artifact_registry_repository.app.location
  repository = data.google_artifact_registry_repository.app.name
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${google_service_account.nodes.email}"
}
