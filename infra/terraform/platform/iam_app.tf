locals {
  # The app's Kubernetes ServiceAccount, created by the gke overlay.
  app_namespace       = "local-brand-namer"
  app_service_account = "local-brand-namer"
}

data "google_project" "this" {}

# Workload Identity Federation for GKE, direct access: the role goes to the
# Kubernetes ServiceAccount itself, with no Google service account in
# between. Referencing the cluster's workload pool also makes this binding
# wait until the cluster (and its pool) exists.
resource "google_project_iam_member" "app_vertex" {
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "principal://iam.googleapis.com/projects/${data.google_project.this.number}/locations/global/workloadIdentityPools/${google_container_cluster.main.workload_identity_config[0].workload_pool}/subject/ns/${local.app_namespace}/sa/${local.app_service_account}"
}
