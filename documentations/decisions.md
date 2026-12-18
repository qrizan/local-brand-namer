# Decisions

The main choices, with the options that were rejected and why. Each one was made from official documentation or from a measured result.

## Gemini on Vertex AI, with no API key

- **Chosen:** Vertex AI, called with Application Default Credentials on a laptop and Workload Identity Federation for GKE in the cluster. A `mock` provider with fixed data is used in CI, the smoke test and kind.
- **Rejected:** the Gemini API (Google AI Studio) free tier. It authenticates with an API key; its free tier data may be used to improve Google's products and read by human reviewers; Free Trial credits do not pay for it.
- **Trade-off:** a Free Trial billing account can be refused by Gemini on Vertex AI with `403`. The mock provider kept every other part of the project working when that happened.

## GKE Standard, zonal, 2 × `e2-medium`

- **Chosen:** one zonal Standard cluster in `us-central1-a`, one node pool with 2 fixed `e2-medium` nodes, 30 GB `pd-balanced` boot disks, private nodes, control plane reached only through the DNS-based endpoint.
- **Rejected:**
  - Autopilot: "GKE shuts down and replaces the node immediately and ignores any configured PodDisruptionBudgets" on drain, so the node drain test could not check the PodDisruptionBudget. This outweighed its lower cost, about $1 to $2 less per 30 hours.
  - Standard regional: the $0.10/hour cluster fee is not covered by the free tier.
  - `e2-small`: about 1.4 GiB allocatable memory per node, while the memory used by GKE system Pods was not known yet. `e2-standard-2`: twice the price, capacity not needed.
- **Trade-off:** node capacity is our problem. GKE system Pods reserve 639m to 851m of 940m CPU per node, which caused the stuck rollout and the preemption during the node drain.

## CI to Google Cloud through Workload Identity Federation, no service account

- **Chosen:** GitHub's OIDC token is exchanged for a short-lived Google token. The provider accepts only this repository and owner (numeric IDs) on `refs/heads/main`. `roles/artifactregistry.writer` is granted on the `app` repository to that identity directly.
- **Rejected:** a service account key in GitHub Secrets (a long-lived key); impersonating a service account (one more account and binding for no gain here).
- **Trade-off:** without a service account, `google-github-actions/auth` returns no access token, so the push goes through `setup-gcloud` and `gcloud auth configure-docker`. Direct federation for a Docker push is not described in the documentation; it was proven by the CI run.

## Images into kind with `kind load`

- **Chosen:** build locally, `kind load docker-image` into every node; no registry.
- **Rejected:** pulling from Artifact Registry. kind runs outside Google Cloud, so it would need a stored credential.
- **Trade-off:** registry pulls are tested only on GKE.

## The `default` network removed through Terraform

- **Chosen:** enabling the Compute Engine API created a `default` network with firewall rules open to `0.0.0.0/0` (SSH, RDP, ICMP). It was imported into Terraform with `import` blocks, then deleted by removing the code.
- **Rejected:** deleting it with `gcloud` (a change outside Terraform); leaving it (a resource without an explicit network could land in it).
- **Found:** deleting the auto-mode network also deleted its 42 subnets and 43 routes, which were not in the state.

## Project ID kept out of git

- **Chosen:** the committed `gke` overlay holds everything except the project ID. A git-ignored `gke-project` overlay adds the image registry path and `GOOGLE_CLOUD_PROJECT` on top of it.
- **Rejected:** committing the ID; a placeholder edited before each apply (the real ID sits in a tracked file during the session); reading the ID from the GKE metadata server (code change that compose and kind cannot test).
- **Trade-off:** the `gke-project` folder must be recreated on a new machine; the root README shows its content.

## Rolling update without surge

- **Chosen:** `maxSurge: 0`, `maxUnavailable: 1`, and CPU request 40m, so two app Pods fit in the 89m left on the fullest node.
- **Rejected:** strategy alone (proven to stay stuck); fewer replicas; bigger or more nodes (cost); `ScheduleAnyway` spread (undoes the node drain fix); disabling GKE system components (needs separate study).
- **Trade-off:** during an update 2 of 3 Pods serve traffic.

## `preStop` sleep before SIGTERM

- **Chosen:** `lifecycle.preStop.sleep.seconds: 20`, grace period 30 s, in the base manifest.
- **Rejected:** delaying `server.close()` in the app (code change for what Kubernetes already provides); `preStop` `exec sleep` (needs a shell in the image); load balancer connection draining (it only helps requests already running after the endpoint is removed; the failures happened before that).
- **Trade-off:** every stopping Pod stays about 20 s longer.

## One retry layer with a deadline

- **Chosen:** one retry in the app, only for `408`, `429`, `500`, `502`, `503`, `504`, `529`; 2 attempts, 1 s apart; a 25 s deadline per request; one log line per failed attempt. The SDK's own retry stays off.
- **Rejected:** the SDK's retry alone (cannot log attempts); both layers (multiplies attempts); sending the cause to the client (it stays in the log).
- **Trade-off:** a request cancelled at 25 s is still billed by Vertex AI.

## Only billable resources are torn down

- **Chosen:** at the end of each session and of the project, only the `platform` stack (cluster, nodes, load balancer) is destroyed. The `bootstrap` stack and the Vertex AI spend cap stay, so CI keeps pushing images and a GKE demo needs only `platform` and a deploy.
- **Rejected:** destroying `bootstrap` too. All images would be lost, and a deleted Workload Identity pool or provider ID cannot be reused for 30 days, so a rebuild needs `undelete` and `import` instead of a plain `apply`.
- **Trade-off:** image and state storage cost a few cents a month while `bootstrap` exists.

## BusyBox upgraded at build time

- **Chosen:** the pinned `node:26-alpine` base image still ships BusyBox `1.38.0-r9` with known CVEs, while the Alpine repository has `r13`. The runtime stage runs `apk upgrade` for `busybox`, `busybox-binsh` and `ssl_client`.
- **Rejected:** accepting the findings (a HIGH finding with a fix available); waiting for a new base image (unknown date, CI failing meanwhile).
- **Trade-off:** those three packages now come from the repository at build time, not from the pinned digest.
