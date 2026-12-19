# Project notes

Results, resources, costs, and limits of running Local Brand Namer on GKE. How to run it is in [Running the app](running.md); the failures behind these results are in [Scenarios](scenarios.md), and the choices in [Decisions](decisions.md).

## Results

| What | Result |
|---|---|
| Rebuild from code to the first `200` | About 19.5 min, of which Terraform 8 min 17 s ([breakdown](scenarios.md#platform-lost)) |
| Tear down with `scripts/destroy.sh` | About 9.5 min, no `platform` resource or load balancer left |
| Stored keys | None: CI and the Pods use Workload Identity Federation |
| Failure scenarios | 9 scenarios, 13 runs (6 on kind, 7 on GKE); 5 problems found on GKE were fixed and retested there |

## Resource lifecycle

```mermaid
flowchart TB
  subgraph boot["infra/terraform/bootstrap: permanent"]
    b1["APIs"]
    b2[("Terraform state bucket")]
    b3[("Artifact Registry: app")]
    b4["Workload Identity pool for GitHub"]
    b5["Monthly budget alerts"]
  end
  cap["Vertex AI spend cap<br/>Budget API, outside Terraform"]
  subgraph plat["infra/terraform/platform: one working session"]
    p1["VPC and subnet"] --> p2["GKE cluster and node pool"]
    p3["IAM for nodes and app"]
  end
  subgraph k8s["kubectl apply -k: one working session"]
    k1["Deployment, Service, PodDisruptionBudget"]
    k2["Gateway, HTTPRoute"] --> k3["Load balancer, NEGs, health check, firewall rule<br/>created by GKE, not Terraform"]
  end
  boot --> plat --> k8s
```

Only the two lower layers are torn down after a session. The spend cap is created outside Terraform ([how](../infra/terraform/bootstrap/README.md#vertex-ai-spend-cap-outside-terraform)).

## Foundation

Container images in Artifact Registry, tagged with the commit SHA. CI pushes one image per commit on `main`:

![Artifact Registry images](screenshots/01-ar-repo-images.png)

Cleanup policies keep the 5 most recent images and delete the others. The screenshot above still shows 8: the policies run as a periodic background job, and changes take effect within about a day ([cleanup policy overview](https://docs.cloud.google.com/artifact-registry/docs/repositories/cleanup-policy-overview)). Whether the older 3 were removed later was not checked.

![Artifact Registry cleanup policies](screenshots/02-ar-cleanup-policy.png)

CI gets Artifact Registry Writer on the `app` repository only, not on the project:

![Artifact Registry permissions](screenshots/03-ar-permissions.png)

The Workload Identity Federation provider accepts GitHub tokens only from this repository (by numeric ID) and only for `refs/heads/main`:

![Workload Identity Federation provider](screenshots/04-wif-provider.png)

A monthly budget with alerts, and a spend cap that blocks Vertex AI when it passes its limit:

![Budgets and spend cap](screenshots/05-budgets.png)

Terraform state for both stacks is in one versioned bucket, under the `bootstrap/` and `platform/` prefixes:

![Terraform state bucket](screenshots/06-state-bucket.png)

## CI

A push to `main` runs every check and then pushes the image ([CI](ci.md)):

![CI run on main](screenshots/07-ci-run.png)

## Logs after the cluster is gone

Cloud Logging keeps container and load balancer logs after the cluster is deleted. Both screenshots were taken after the last destroy.

App log during the wrong-model test: one attempt, `404`, no retry.

![App log in Cloud Logging](screenshots/50-log-retry.png)

Load balancer `503` with `failed_to_connect_to_backend` during the rolling update test before the fix. The first 12 rows (22:35:46 to 22:36:18) are that test; the later rows come from deleting the app before a destroy.

![Load balancer 503 logs](screenshots/51-log-lb-503.png)

## Cost

| Item | Rate |
|---|---|
| Cluster management fee | $0.10/hour, covered by the GKE free tier for one zonal cluster |
| 2 × `e2-medium` nodes, `us-central1` | $0.067/hour |
| Gateway forwarding rule | $0.025/hour |
| Boot disks, VPC Flow Logs ($0.25/GiB) | Not measured per hour |
| Gemini 3.8 Flash | $1.5 / $7.5 per 1M input/output tokens from 1 Jan 2027; the earlier rate was not recorded |

The budget screenshot shows gross cost, because credits are excluded on purpose.

## Known limitations

| Limitation | Effect |
|---|---|
| HTTP only, no domain, no TLS | The load balancer IP changes on every rebuild |
| Rate limit counted in each Pod's memory | With 3 replicas one client can get up to 3 × 30 requests per 15 minutes |
| GKE system Pods reserve 639m to 851m of the 940m CPU per `e2-medium` node | During a node drain an app Pod was preempted; users saw no errors, but the app ran on 2 of 3 Pods until the node came back ([node drain](scenarios.md#node-drain-on-gke)) |
| Requests fail for a few minutes after the Gateway reports `PROGRAMMED` (connection reset, then `502`) | Cause not investigated |
| A Free Trial billing account can be refused by Vertex AI with `403` ("eligible paid billing account") | Refused on 10 Dec; on 17 Dec calls worked again, and one call was refused again that day; mock mode is not affected |
