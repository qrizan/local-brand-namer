variable "project_id" {
  description = "GCP project ID. Set in terraform.tfvars (git-ignored) or TF_VAR_project_id; never commit the real value."
  type        = string
}

variable "region" {
  description = "Region for the subnet."
  type        = string
  default     = "us-central1"
}

variable "zone" {
  description = "Zone for the zonal GKE cluster and its nodes."
  type        = string
  default     = "us-central1-a"
}
