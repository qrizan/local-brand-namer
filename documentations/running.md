# Running the app

From a laptop with no cloud account (mock mode) up to GKE. The infrastructure itself is built with the runbooks in [infra/terraform/bootstrap](../infra/terraform/bootstrap/README.md) and [infra/terraform/platform](../infra/terraform/platform/README.md).

## Configuration

Copy `.env.example` to `.env`. `.env` is ignored by git.

| Variable | Required | Values |
|---|---|---|
| `LLM_PROVIDER` | Always | `mock` or `vertex` |
| `GOOGLE_CLOUD_PROJECT` | `vertex` only | Your project ID |
| `GOOGLE_CLOUD_LOCATION` | `vertex` only | `global` |
| `LLM_MODEL` | `vertex` only | `gemini-3.8-flash` |
| `LLM_THINKING_LEVEL` | No | `LOW` (default), `MEDIUM`, `HIGH` |
| `PORT` | No | Integer, default `3001` |
| `TRUST_PROXY_HOPS` | No | Reverse proxies in front of the app, default `0`; `2` behind the GKE Gateway |

The server validates these at startup and refuses to start on a bad value.

Vertex mode also needs:
- the Vertex AI API enabled (the `bootstrap` stack does this);
- Application Default Credentials for an account allowed to call Vertex AI (`roles/aiplatform.user`): `gcloud auth application-default login`;
- billing on the project. Every request is a paid model call, and a Free Trial billing account can be refused (see [known limitations](README.md#known-limitations)).

## API

| Endpoint | Body | Success |
|---|---|---|
| `POST /api/names` | `{"prompt": "<business brief>"}` | `200 {"content": "<JSON string with names>"}` |
| `POST /api/variations` | `{"baseName": "<name>", "prompt": "<business brief>"}` | `200 {"content": "<JSON string with variations>"}` |
| `GET /healthz` | — | `200 {"status": "ok"}`, without calling the model |

Errors return `{"error": "<message>"}` with `400` (invalid input), `429` (rate limit), or `500` (model or validation failure).

## Local

Requires Node.js 22.12 or later (the container uses Node.js 26).

```bash
npm install
npm test
npm run start
```

`npm run start` runs Vite on port 5173 and the API on port 3001, and reads `.env`. Open `http://localhost:5173`.

Production build served by Express:

```bash
npm run build
LLM_PROVIDER=mock node server.js
```

Open `http://localhost:3001`.

## Docker Compose

```bash
docker compose --profile mock up --build
```

`--profile vertex` instead reads `.env` and mounts `~/.config/gcloud/application_default_credentials.json` read-only. Open `http://localhost:3001`. Remove the containers with:

```bash
docker compose --profile mock --profile vertex down
```

## kind

A local cluster in mock mode, with no registry and no cloud credentials. Requires Docker and the tools pinned in `mise.toml` (`mise install`).

```bash
kind create cluster --config deploy/kind/cluster.yaml
docker build --provenance=false -t local-brand-namer:8823a0b .
kind load docker-image local-brand-namer:8823a0b --name local-brand-namer
kubectl apply -k deploy/k8s/overlays/local
kubectl rollout status deployment/local-brand-namer -n local-brand-namer
kubectl port-forward -n local-brand-namer service/local-brand-namer 8080:80
```

Open `http://localhost:8080`. The image tag must match `newTag` in `deploy/k8s/overlays/local/kustomization.yaml`. Delete the cluster with `kind delete cluster --name local-brand-namer`.

What the manifests set (the failures behind each setting are in [scenarios](scenarios.md)):

| Setting | Why |
|---|---|
| 3 replicas, at most 1 Pod difference between nodes | Losing one node does not take down most Pods |
| PodDisruptionBudget `maxUnavailable: 1` | `kubectl drain` evicts one Pod at a time |
| Rolling update `maxSurge: 0`, `maxUnavailable: 1`, CPU request 40m | An update needs no spare CPU on small nodes |
| Readiness probe on `/healthz` | A Pod gets traffic only after the server listens |
| `preStop` sleep 20 s | A stopping Pod keeps serving until the load balancer stops sending it traffic |
| ConfigMap from `configMapGenerator` | A changed value rolls out new Pods |
| Non-root UID, read-only root filesystem, all capabilities dropped | Least privilege |

## GKE

Requires the `platform` cluster and `kubectl` connected to it ([platform runbook](../infra/terraform/platform/README.md)). The image tag in `deploy/k8s/overlays/gke/kustomization.yaml` must exist in Artifact Registry, which keeps only the 5 most recent images.

The project ID is not committed. Create `deploy/k8s/overlays/gke-project/kustomization.yaml` (ignored by git) on top of the `gke` overlay:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../gke
configMapGenerator:
  - name: local-brand-namer
    behavior: merge
    literals:
      - GOOGLE_CLOUD_PROJECT=<PROJECT_ID>
images:
  - name: local-brand-namer
    newName: us-central1-docker.pkg.dev/<PROJECT_ID>/app/local-brand-namer
```

Check it with `kubectl kustomize deploy/k8s/overlays/gke-project`: the ConfigMap must hold `LLM_PROVIDER: vertex` and your project ID. Deploy:

```bash
kubectl apply -k deploy/k8s/overlays/gke-project
kubectl rollout status deployment/local-brand-namer -n local-brand-namer
kubectl get gateway local-brand-namer -n local-brand-namer
```

When `PROGRAMMED` is `True`, open `http://<ADDRESS>`. The first requests can still fail for a few minutes. Every name request is a paid Vertex AI call.

## Tear down

```bash
./scripts/destroy.sh
```

The script removes the app and its load balancer, then destroys the `platform` stack; `bootstrap` is not touched. Details: [platform runbook](../infra/terraform/platform/README.md#destroy).
