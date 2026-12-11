variable "project_id" {
  description = "GCP project ID. Set in terraform.tfvars (git-ignored) or TF_VAR_project_id; never commit the real value."
  type        = string
}

variable "region" {
  description = "Default region for regional resources."
  type        = string
  default     = "us-central1"
}

variable "billing_account" {
  description = "Billing account ID for the budget. Set in terraform.tfvars (git-ignored) or TF_VAR_billing_account; never commit the real value."
  type        = string
}

variable "github_repository_id" {
  description = "Numeric ID of the GitHub repository allowed to use WIF. Set in terraform.tfvars or TF_VAR_github_repository_id."
  type        = string
}

variable "github_repository_owner_id" {
  description = "Numeric ID of the GitHub repository owner. Set in terraform.tfvars or TF_VAR_github_repository_owner_id."
  type        = string
}
