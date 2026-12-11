output "cluster_name" {
  description = "GKE cluster name, for gcloud container clusters get-credentials."
  value       = google_container_cluster.main.name
}

output "cluster_location" {
  description = "Zone of the GKE cluster."
  value       = google_container_cluster.main.location
}
