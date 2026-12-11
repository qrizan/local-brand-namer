# Custom-mode VPC: no subnets are created automatically. The default route
# to the internet gateway is kept (delete_default_routes_on_create = false),
# because Private Google Access needs it to reach Google APIs; without
# Cloud NAT or external IPs, nodes still cannot reach the public internet.
resource "google_compute_network" "vpc" {
  name                    = "platform"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
}

# One subnet for the nodes. Pods get IPs from the "pods" secondary range
# (VPC-native cluster). Service IPs come from the GKE-managed range, so no
# secondary range is declared for them. Private Google Access lets nodes
# without external IPs pull images from Artifact Registry and call Vertex AI.
resource "google_compute_subnetwork" "nodes" {
  name                     = "nodes"
  region                   = var.region
  network                  = google_compute_network.vpc.id
  ip_cidr_range            = "10.10.0.0/24"
  private_ip_google_access = true

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.20.0.0/21"
  }

  # VPC Flow Logs, billed per GiB generated. A 5-minute interval merges each
  # flow into one entry per interval instead of one every 5 seconds;
  # sampling and metadata keep the provider defaults.
  log_config {
    aggregation_interval = "INTERVAL_5_MIN"
    flow_sampling        = 0.5
    metadata             = "INCLUDE_ALL_METADATA"
  }
}
