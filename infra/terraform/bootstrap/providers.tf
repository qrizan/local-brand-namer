provider "google" {
  project = var.project_id
  region  = var.region

  # Required for google_billing_budget when using user ADC (D-15).
  billing_project       = var.project_id
  user_project_override = true
}
