variable "project_id" {
  description = "GCP project ID. Set with TF_VAR_project_id; never commit the real value."
  type        = string
}

variable "region" {
  description = "Default region for regional resources."
  type        = string
  default     = "us-central1"
}
