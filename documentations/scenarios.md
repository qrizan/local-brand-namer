# Scenarios

Each scenario follows the same loop: run it, observe the symptom, find the root cause from events and logs, fix it in one pull request with a version tag, then run it again. The first version of the manifests was kept simple on purpose, so the scenarios would show what it lacked.

kind ran the app in mock mode (no cloud). GKE ran it behind a Gateway load balancer, in mock mode at first and in vertex mode for the Vertex AI failure test.

## Summary

| Scenario | Where | Symptom | Fix | Tag |
|---|---|---|---|---|
| First deploy | kind | Trivy findings in the manifests | Read-only root filesystem, non-root UID 10001; scan the rendered manifests | — |
| First deploy | GKE | Rate limit never decreased behind the load balancer | `TRUST_PROXY_HOPS=2` | `v0.6` |
| First deploy | GKE | Rollout stuck, new Pod `Pending` (`Insufficient cpu`) | `maxSurge: 0`, `maxUnavailable: 1`, CPU request 40m | `v0.6` |
| Scaling | kind | `kubectl scale` undone by the next `apply` | `replicas: 3` in the manifest; requests and limits | `v0.1` |
| Scaling | GKE | Same behaviour; `apply` restored 3 Pods | The kind fix held, no change | — |
| Rolling update | kind | `Connection refused` for about 5 s | `/healthz`, readiness probe, SIGTERM handler | `v0.2` |
| Rolling update | GKE | 12 of 319 requests failed (`503`, timeouts) | `preStop` sleep 20 s | `v0.7` |
| Failed deploy | kind | Broken deploy reported after about 10 minutes | `progressDeadlineSeconds: 120` | `v0.3` |
| ConfigMap change | kind | Running Pods kept the old value | `configMapGenerator` (hash in the name) | `v0.4` |
| Node drain | kind | 2 Pods evicted at once; replicas piled on one node | PodDisruptionBudget, `topologySpreadConstraints` | `v0.5` |
| Node drain | GKE | 217/217 `200`; app Pod preempted by system Pods | Recorded as a known limitation | — |
| Vertex AI failure | GKE | Wrong model and revoked IAM both retried 3 times; only the last error logged | Retry only temporary errors, 25 s deadline, one log line per attempt | `v0.8` |
| Terraform drift | GKE | Cluster label changed with `gcloud` | `terraform plan` shows it, `apply` reverts it | — |
| Platform lost | GKE | Rebuild took about 19.5 minutes; destroy steps typed by hand | `scripts/destroy.sh` | `v0.9` |

## GKE scenarios in detail

### Rate limit behind the load balancer

- **Symptom:** through the Gateway, the `ratelimit-remaining` header stayed at 29; the app logged `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`.
- **Root cause:** without Express `trust proxy`, `req.ip` is the Google front end that opened the connection, not the client. The load balancer appends `CLIENT_IP,LOAD_BALANCER_IP` to `X-Forwarded-For`, so the client is 2 hops back.
- **Fix:** `TRUST_PROXY_HOPS` (default `0`), set to `2` in the GKE overlay; the app logs `req.ip` per request.
- **Proof:** `req.ip` showed the client IP in every Pod and the counter went down.

### Rollout stuck on CPU

- **Symptom:** `ProgressDeadlineExceeded`; the second new Pod `Pending` with `Insufficient cpu` and a topology spread mismatch.
- **Root cause:** GKE system Pods request 639m to 851m of the 940m allocatable CPU on each `e2-medium` node, leaving 89m in the worst case. The default rolling update adds a Pod before removing one, and the spread rule placed it on the full node.
- **Fix:** `maxSurge: 0`, `maxUnavailable: 1` (alone it still got stuck, because the controller removed an old Pod on the other node) and CPU request 50m → 40m, so two app Pods fit in 89m.

```bash
kubectl describe node <NODE>                              # Allocated resources
kubectl get events -n local-brand-namer --field-selector reason=FailedScheduling
```

### Requests failing during a rolling update

- **Symptom:** `kubectl rollout restart` under about 2.6 requests per second: 12 of 319 failed (3 × `503`, 9 client timeouts). Load balancer logs: 12 × `503` `failed_to_connect_to_backend`.
- **Root cause:** the app closed its port within 1 s of SIGTERM, but the Pod was detached from the load balancer's network endpoint group about 13 s later. Kubernetes removes endpoints at the same time as it stops the Pod, not before. On kind (kube-proxy) the gap was not visible.
- **Fix:** `lifecycle.preStop.sleep.seconds: 20`, so the Pod keeps serving until the load balancer stops sending traffic. Grace period stays at 30 s.
- **Proof:** retest 441/441 `200`; node drain 217/217 `200`.

```bash
gcloud logging read 'resource.type="http_load_balancer" AND httpRequest.status=503' --format="table(timestamp,httpRequest.status,jsonPayload.statusDetails)"
```

### Node drain on GKE

- **Result:** 217/217 requests `200` during `kubectl drain` with the PodDisruptionBudget and the `preStop` sleep.
- **Finding:** the remaining node had 49m CPU free, while the evicted Pods needed 205m. GKE system Pods (priority up to 2,000,000,000) preempted an app Pod (priority 0). The app ran on 2 of 3 Pods and `kube-dns` on 1 of 2 until `kubectl uncordon`. Not fixed; it needs bigger nodes or fewer system components.

### Vertex AI failure

Two failures, one at a time: a model name that does not exist (`404`), and the app's IAM role removed with `terraform plan -destroy -target=...` (`403`).

- **Symptom:** the client got `500` after 3.85 s (`404`) and 2.65 s (`403`). According to the code, the app called Vertex AI 3 times per request, but only the last error was in the log.
- **Root cause:** the app retried every error twice, including errors that cannot change on retry, and logged nothing per attempt.
- **Fix:** retry once, after 1 s, only for `408`, `429`, `500`, `502`, `503`, `504`, `529`; a 25 s deadline per request (under the load balancer's 30 s timeout) passed to the SDK as an abort signal; one log line per failed attempt.
- **Proof:** with the wrong model on GKE: one attempt, `500` in 1.50 s, log `llm attempt 1/2 failed status 404 after 1056 ms`.
- **IAM timing:** after removing the role, calls still succeeded 62 s later and failed at 2 min 5 s; after restoring it, they failed at 22 s and succeeded at 75 s. Google documents IAM changes as "typically 2 minutes, potentially 7 minutes or longer".

### Terraform drift

```bash
gcloud container clusters update platform --location=us-central1-a --update-labels=app=drift
terraform -chdir=infra/terraform/platform plan -out=drift.tfplan
terraform -chdir=infra/terraform/platform apply drift.tfplan
terraform -chdir=infra/terraform/platform plan
```

`plan` showed `~ update in-place` with `"app" = "drift" -> "local-brand-namer"` in `resource_labels`, `effective_labels` and `terraform_labels`; after `apply`, `No changes`. The change was reverted, not adopted, because the code is the source of truth. An existing label key was changed on purpose: since Google provider 5.0, labels are non-authoritative, so a new key added outside Terraform does not show in `plan`.

### Platform lost

Everything was destroyed, then rebuilt from the repository only.

| Step | Time |
|---|---|
| `terraform apply` (8 resources) | 8 min 17 s (cluster 5 min 31 s, node pool 1 min 28 s) |
| `get-credentials`, `kubectl apply -k`, rollout, waiting for the next command | about 6 min |
| Gateway created → `PROGRAMMED` | 2 min 7 s |
| `PROGRAMMED` → first `200` | about 3 min (3 × connection reset, 1 × `502`) |
| **Total to first `200`** | **about 19.5 min** |

Manual steps found: the destroy order was typed by hand (now `scripts/destroy.sh`); the git-ignored overlay with the project ID exists only on the owner's machine; the load balancer IP changes on every rebuild; nothing waits for the first `200`. The last three are accepted.
