# platform

The GKE platform for this project. It is created at the start of a working session and destroyed at the end, so it only costs money while it runs.

| File | Creates |
|---|---|
| `network.tf` | Custom-mode VPC `platform`; subnet `nodes` (`10.10.0.0/24`) with Private Google Access, secondary range `pods` (`10.20.0.0/21`) and VPC Flow Logs |
| `iam_nodes.tf` | Service account `gke-nodes` with `roles/container.defaultNodeServiceAccount` and `roles/artifactregistry.reader` on the `app` repository |
| `cluster.tf` | Zonal GKE Standard cluster `platform` in `us-central1-a` (Regular channel, private nodes, DNS-based control plane endpoint only, Dataplane V2, Workload Identity, Gateway API) and node pool `main` (2 × `e2-medium`, 30 GB `pd-balanced`) |
| `iam_app.tf` | `roles/aiplatform.user` for the Kubernetes ServiceAccount `local-brand-namer/local-brand-namer` through Workload Identity Federation for GKE |

Values in angle brackets are placeholders. Never commit real IDs.

## Prerequisites

- The `bootstrap` stack is applied. It enables the APIs (Compute Engine, Kubernetes Engine, Logging, Monitoring) and owns the state bucket and the `app` repository.
- Terraform and Trivy at the versions pinned in `mise.toml`, and Application Default Credentials, as described in the bootstrap README.
- `kubectl` and the `gke-gcloud-auth-plugin`. `kubectl` runs the plugin to get a token from your gcloud login. If gcloud was installed with apt:

```bash
sudo apt-get install google-cloud-cli-gke-gcloud-auth-plugin
```

With the archive installation, use `gcloud components install gke-gcloud-auth-plugin` instead ([install the plugin](https://cloud.google.com/kubernetes-engine/docs/how-to/cluster-access-for-kubectl#install_plugin)).

## Variables

Put the project ID in `infra/terraform/platform/terraform.tfvars`. Terraform loads it automatically and `.gitignore` excludes `*.tfvars`. Confirm the file is ignored first:

```bash
git check-ignore -v infra/terraform/platform/terraform.tfvars
```

```hcl
project_id = "<PROJECT_ID>"
```

`region` (`us-central1`) and `zone` (`us-central1-a`) have defaults.

## Initialize

The state lives in the bootstrap bucket under the `platform` prefix:

```bash
terraform -chdir=infra/terraform/platform init -backend-config="bucket=<PROJECT_ID>-tfstate"
```

## Checks before every apply

Remove any old `platform.tfplan` first, because Trivy also scans it.

```bash
terraform -chdir=infra/terraform/platform fmt -check
terraform -chdir=infra/terraform/platform validate
trivy config infra/terraform/platform
terraform -chdir=infra/terraform/platform plan -out=platform.tfplan
```

A fresh build plans `8 to add`. Read the plan, then apply exactly that plan and delete the file:

```bash
terraform -chdir=infra/terraform/platform apply platform.tfplan
rm infra/terraform/platform/platform.tfplan
```

## Connect

The control plane has no IP endpoint. `kubectl` reaches it through the DNS-based endpoint, authorized by IAM:

```bash
gcloud container clusters get-credentials platform --location=us-central1-a --dns-endpoint
```

## Verify

```bash
kubectl get nodes -o wide
kubectl get nodes -o custom-columns=NAME:.metadata.name,CPU:.status.allocatable.cpu,MEMORY:.status.allocatable.memory
gcloud container clusters describe platform --location=us-central1-a --format="yaml(networkConfig.datapathProvider)"
gcloud compute firewall-rules list
```

Expected: two `Ready` nodes with no external IP, about `940m` CPU allocatable per node, `ADVANCED_DATAPATH`, and the GKE-created firewall rules `gke-platform-<hash>-all` and `-vms`.

## Destroy

Delete every Kubernetes object that created a load balancer (Gateway, Service of type `LoadBalancer`) before destroying. GKE creates those load balancers, not Terraform, so `terraform destroy` does not know about them.

```bash
terraform -chdir=infra/terraform/platform destroy
```

[scripts/destroy.sh](../../../scripts/destroy.sh) does both for this project's app: it deletes the `gke` overlay objects, waits until no forwarding rule or backend service is left, then runs `terraform destroy`.

## Things to know

- **Cost per hour while it runs:** two `e2-medium` nodes at $0.03350571/hour each in `us-central1`, their boot disks, and VPC Flow Logs at $0.25/GiB. The cluster management fee is covered by the GKE free tier for one zonal cluster per billing account.
- **No default node pool.** The cluster sets neither `initial_node_count` nor `node_config`, which requires GKE 1.36.4-gke.1469000 or later. The nodes come from `google_container_node_pool.main`.
- **Boot disks are 30 GB.** `pd-balanced` counts against the regional `SSD_TOTAL_GB` quota. With the 100 GB default, three nodes during a surge upgrade would need 300 GB.
- **Trivy GCP-0061 (no master authorized networks) is ignored inline in `cluster.tf`.** Authorized networks filter the IP-based endpoints, which are disabled.
- **The Workload Identity binding in `iam_app.tf` must match the Kubernetes ServiceAccount** the app runs as: namespace `local-brand-namer`, name `local-brand-namer`.
