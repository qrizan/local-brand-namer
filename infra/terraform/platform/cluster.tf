# Zonal GKE Standard cluster. No default node pool: initial_node_count and
# node_config are left out (supported from GKE 1.36.4-gke.1469000), and the
# nodes come from the separately managed node pool below.
#
# Master authorized networks are an IP-based firewall for the IP endpoints.
# Those endpoints are disabled below; the DNS-based endpoint is authorized
# by the IAM permission container.clusters.connect.
#trivy:ignore:GCP-0061
resource "google_container_cluster" "main" {
  name     = "platform"
  location = var.zone

  # Copied to the Compute Engine resources GKE creates (node VMs, disks),
  # so costs can be filtered by label in billing reports.
  resource_labels = {
    app = "local-brand-namer"
  }

  # Explicit network, so the cluster never lands in a "default" network.
  network         = google_compute_network.vpc.id
  subnetwork      = google_compute_subnetwork.nodes.id
  networking_mode = "VPC_NATIVE"

  # GKE Dataplane V2 (eBPF): Kubernetes NetworkPolicy is always enforced.
  # Can only be set when the cluster is created.
  datapath_provider = "ADVANCED_DATAPATH"

  # Pod IPs from the subnet's "pods" secondary range. No Services range is
  # given, so GKE assigns Service IPs from its managed range.
  ip_allocation_policy {
    cluster_secondary_range_name = google_compute_subnetwork.nodes.secondary_ip_range[0].range_name
  }

  release_channel {
    channel = "REGULAR"
  }

  # Nodes get internal IPs only.
  private_cluster_config {
    enable_private_nodes = true
  }

  # Control plane reachable only through the DNS-based endpoint, which is
  # authorized by IAM; the IP-based endpoints are off.
  control_plane_endpoints_config {
    dns_endpoint_config {
      allow_external_traffic = true
    }
    ip_endpoints_config {
      enabled = false
    }
  }

  # Lets IAM grant roles directly to Kubernetes ServiceAccounts.
  workload_identity_config {
    workload_pool = "${var.project_id}.svc.id.goog"
  }

  # Installs the Gateway API standard channel CRDs.
  gateway_api_config {
    channel = "CHANNEL_STANDARD"
  }

  # The cluster is rebuilt every session; Terraform must be able to delete it.
  deletion_protection = false
}

resource "google_container_node_pool" "main" {
  name       = "main"
  cluster    = google_container_cluster.main.id
  location   = var.zone
  node_count = 2

  node_config {
    machine_type = "e2-medium"
    image_type   = "COS_CONTAINERD"
    disk_type    = "pd-balanced"
    disk_size_gb = 30

    # Dedicated node service account; access is controlled by its IAM roles,
    # so the scope is the broad cloud-platform scope.
    service_account = google_service_account.nodes.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]

    # Pods see the GKE metadata server, which serves Workload Identity
    # tokens instead of the node's own credentials.
    workload_metadata_config {
      mode = "GKE_METADATA"
    }

    # Secure boot defaults to false; integrity monitoring defaults to true.
    shielded_instance_config {
      enable_secure_boot          = true
      enable_integrity_monitoring = true
    }
  }

  management {
    auto_repair  = true
    auto_upgrade = true
  }

  # Upgrades add one new node before removing an old one.
  upgrade_settings {
    max_surge       = 1
    max_unavailable = 0
  }

  # Nodes need their roles before they start, or image pulls and log
  # writes fail during creation.
  depends_on = [
    google_project_iam_member.nodes_default,
    google_artifact_registry_repository_iam_member.nodes_reader,
  ]
}
