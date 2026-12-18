# Local Brand Namer on Google Cloud: project notes

What was built, how it was tested, and what was learned while moving a small Node.js app from Cloudflare to GKE with Terraform. How to run it is in the [root README](../README.md); this folder explains the results.

- [Scenarios](scenarios.md): what was broken on purpose on kind and GKE, what happened, and what was fixed
- [Decisions](decisions.md): the main choices and the options that were rejected

## Result

- The platform is code: `terraform apply` builds the network, the GKE cluster, and the IAM; `kubectl apply -k` deploys the app; [scripts/destroy.sh](../scripts/destroy.sh) tears it down without leftovers.
- Rebuild test: from `terraform apply` to the first `200` through the load balancer took about 19.5 minutes: Terraform 8 min 17 s; connecting `kubectl`, deploying, and the time between commands about 6 min; the load balancer answering `200` about 5 min after the Gateway was created. Destroy took about 9.5 minutes.
- No keys anywhere: CI pushes images and the Pods call Vertex AI through Workload Identity Federation.
- 9 scenarios, 13 runs: 6 on kind and 7 on GKE. 5 problems found on GKE were fixed and retested there.

## What runs where

| Part | Created by | Lifetime |
|---|---|---|
| APIs, Terraform state bucket, Artifact Registry, CI identity, budget | `infra/terraform/bootstrap` | Whole project |
| Vertex AI spend cap | Budget API (`curl`); Terraform has no support | Whole project |
| VPC, GKE cluster and node pool, app IAM | `infra/terraform/platform` | One working session |
| Load balancer, NEGs, health check, firewall rule | GKE Gateway controller, from the Gateway object | One working session |
| Deployment, Service, PodDisruptionBudget, Gateway | `kubectl apply -k` | One working session |

## Foundation (bootstrap)

Container images in Artifact Registry, tagged with the commit SHA. CI pushes one image per commit on `main`:

![Artifact Registry images](screenshots/01-ar-repo-images.png)

Cleanup policies are set to keep the 5 most recent images and delete the others. The screenshot above still shows 8: the policies are applied by a background job that runs periodically, and Google documents that changes take effect within about a day ([cleanup policy overview](https://docs.cloud.google.com/artifact-registry/docs/repositories/cleanup-policy-overview)). Whether the job later removed the older 3 was not checked.

![Artifact Registry cleanup policies](screenshots/02-ar-cleanup-policy.png)

Access is granted on the repository, not on the project: CI gets Artifact Registry Writer on `app` only.

![Artifact Registry permissions](screenshots/03-ar-permissions.png)

The Workload Identity Federation provider accepts GitHub tokens only from this repository (by numeric ID) and only for `refs/heads/main`:

![Workload Identity Federation provider](screenshots/04-wif-provider.png)

A monthly budget with alerts for the project, and a spend cap that blocks Vertex AI when it passes its limit:

![Budgets and spend cap](screenshots/05-budgets.png)

Terraform state for both stacks lives in one versioned bucket, under the `bootstrap/` and `platform/` prefixes:

![Terraform state bucket](screenshots/06-state-bucket.png)

## CI

Every pull request runs unit tests, Terraform `fmt` and `validate`, the image build, Trivy scans of the image, the Terraform code and the rendered Kubernetes manifests, and a smoke test in mock mode. A push to `main` also pushes the image:

![CI run on main](screenshots/07-ci-run.png)

## Logs after the cluster is gone

Container logs and load balancer logs are kept in Cloud Logging after the cluster is deleted. The two screenshots below were taken after the last destroy.

The app's retry log during the wrong-model test: one attempt, `404`, no retry:

![App log in Cloud Logging](screenshots/50-log-retry.png)

Load balancer `503` responses with `failed_to_connect_to_backend` during the rolling update test before the fix. The first 12 rows (22:35:46 to 22:36:18) are that test; the later rows are from deleting the app before a destroy.

![Load balancer 503 logs](screenshots/51-log-lb-503.png)

## Cost

| Item | Rate |
|---|---|
| Cluster management fee | $0.10/hour, covered by the GKE free tier for one zonal cluster |
| 2 × `e2-medium` nodes, `us-central1` | $0.067/hour |
| Gateway forwarding rule | $0.025/hour |
| Boot disks, VPC Flow Logs ($0.25/GiB) | Not measured per hour |
| Gemini 3.8 Flash | $1.5 / $7.5 per 1M input/output tokens from 1 Jan 2027; the rate before that date was not recorded |

The platform was created only for working sessions and destroyed at the end of each. The budget page above shows the month's gross cost (credits excluded on purpose).

## Known limitations

- HTTP only, no domain and no TLS; the load balancer IP changes on every rebuild.
- The rate limiter counts in each Pod's memory: with 3 replicas one client can get up to 3 × 30 requests per 15 minutes.
- On 2 × `e2-medium`, GKE system Pods reserve 639m to 851m of the 940m CPU per node. During a node drain, app Pods can be preempted by system Pods; users saw no errors in the test, but the app ran on 2 of 3 Pods until the node came back.
- After the Gateway reports `PROGRAMMED`, requests can still fail for a few minutes (connection reset, then `502`). The cause was not investigated.
- A Free Trial billing account can be refused by Gemini on Vertex AI with `403` ("eligible paid billing account"); it happened on 10 Dec and once more on 17 Dec.
