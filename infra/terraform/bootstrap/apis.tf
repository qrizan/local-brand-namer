locals {
  services = toset([
    "serviceusage.googleapis.com",         # enable and inspect APIs
    "cloudresourcemanager.googleapis.com", # project-level IAM
    "storage.googleapis.com",              # Terraform state bucket
    "artifactregistry.googleapis.com",     # container images
    "iam.googleapis.com",                  # Workload Identity pool and provider
    "sts.googleapis.com",                  # exchanges GitHub OIDC token for a Google token
    "iamcredentials.googleapis.com",       # short-lived credentials (WIF prerequisite)
    "billingbudgets.googleapis.com",       # budget alert and spend cap
    "aiplatform.googleapis.com",           # Vertex AI (Gemini)
    "compute.googleapis.com",              # VPC, firewall, load balancer for the platform stack
    "container.googleapis.com",            # GKE cluster and node pool
    "logging.googleapis.com",              # GKE system and workload logs
    "monitoring.googleapis.com",           # GKE system metrics
  ])
}

resource "google_project_service" "enabled" {
  for_each = local.services

  service = each.value

  # Never disable an API as a side effect of destroy: other resources in the
  # project may still depend on it. Enabled APIs cost nothing.
  disable_on_destroy = false
}
