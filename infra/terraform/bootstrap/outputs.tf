output "state_bucket" {
  description = "Bucket that will hold the remote state (bootstrap and platform)."
  value       = google_storage_bucket.tfstate.name
}
