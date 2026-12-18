# Local Brand Namer

A small web app that suggests business names for the Indonesian market. The user describes a business (product, target buyers, price segment, character, naming style, language register) and gets 5 name ideas, each with a short explanation, a note, and 6 practical scores, plus 5 variations of any chosen name. The UI and prompts are in Indonesian.

![Demo Local Brand Namer](screenshots/demo.png)

This is a learning project. The app was moved from Cloudflare to Google Cloud to practise Terraform, Kubernetes, and GCP. It is not a production service. Results, test scenarios, and design decisions are in [documentations/](documentations/README.md).

## Status

| Part | State |
|---|---|
| App on Vertex AI (Gemini) | Done. Runs locally with Node.js or Docker Compose. |
| GCP foundation (Terraform `bootstrap`) | Done. See [infra/terraform/bootstrap/README.md](infra/terraform/bootstrap/README.md). |
| CI (GitHub Actions, push to Artifact Registry) | Done. See [CI](#ci). |
| Kubernetes on kind | Done. See [Run on kind](#run-on-kind). |
| GKE | Done. The cluster is created per session from [infra/terraform/platform/README.md](infra/terraform/platform/README.md) and destroyed at the end; the app runs in vertex mode behind a Gateway. See [Run on GKE](#run-on-gke). |

## Features

- 5 name ideas per request, each with a description, a note, and scores (1–10) for memorability, pronounceability, business relevance, target fit, positioning fit, and uniqueness
- 5 variations of a chosen name
- Structured JSON output from the model (`responseSchema`), validated and normalized again on the server
- Two LLM providers behind one function: `mock` (fixed data, no network, no credentials) and `vertex` (Gemini on Vertex AI)
- Environment variables validated at startup; the server refuses to start on a bad configuration
- One retry, 1 s later, only for temporary LLM errors (HTTP 408, 429, 500, 502, 503, 504, 529); a 25 s deadline per request, under the 30 s load balancer timeout; one log line per failed attempt
- Rate limiting on `/api`: 30 requests per 15 minutes per IP, counted in each Pod's memory, so with 3 replicas one client can get up to 3 × 30
- No API keys: Vertex AI is called with Application Default Credentials locally and Workload Identity Federation for GKE in the cluster

## Limitations

- Names are starting ideas only. Trademark, domain, and social media availability are not checked.
- No legal checks (trademark or IP registration).
- Scores are the model's heuristic judgement, not market research.
- Output quality has not been evaluated. Gemini thinking level defaults to `LOW`, the cheapest supported level; it can be changed with `LLM_THINKING_LEVEL`.

## Tech stack

- Vanilla JavaScript, [Vite](https://vite.dev), [Tailwind CSS v4](https://tailwindcss.com), [daisyUI](https://daisyui.com)
- [Node.js](https://nodejs.org) 26, [Express](https://expressjs.com) 4, [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit)
- [Google Gen AI SDK](https://github.com/googleapis/js-genai) (`@google/genai`) with Vertex AI, model `gemini-3.8-flash`
- `node:test` for unit tests
- Docker, Docker Compose
- Kubernetes, Kustomize, [kind](https://kind.sigs.k8s.io)
- Terraform (Google provider)
- GitHub Actions, [Trivy](https://trivy.dev)

## Project structure

```text
local-brand-namer/
├── index.html, index.js, style.css   # frontend (built by Vite into dist/)
├── server.js                         # Express: serves dist/ and the API
├── utils.js                          # input validation, response validation, retry
├── lib/
│   ├── config.js                     # environment validation
│   ├── llm.js                        # generateJson(): mock and vertex providers
│   ├── schemas.js                    # response schemas for structured output
│   └── handlers.js                   # /api/names and /api/variations logic
├── prompts/index.js                  # system prompts
├── test/                             # unit tests (node:test)
├── Dockerfile                        # multi-stage build, non-root runtime
├── docker-compose.yml                # mock and vertex profiles
├── mise.toml                         # pinned CLI versions (kind, kubectl, terraform, trivy)
├── .trivyignore                      # accepted scanner findings, each with a reason
├── .github/workflows/ci.yml          # CI: test, scan, smoke test, push image
├── deploy/kind/cluster.yaml          # local kind cluster: 1 control plane, 2 workers
├── deploy/k8s/base/                  # Kustomize base: Namespace, ConfigMap, Deployment, Service, PodDisruptionBudget
├── deploy/k8s/overlays/local/        # kind: locally built image, mock provider
├── deploy/k8s/overlays/gke/          # GKE: image from Artifact Registry, vertex provider, Gateway
├── infra/terraform/bootstrap/        # APIs, state bucket, Artifact Registry, CI identity, budget
├── infra/terraform/platform/         # VPC, GKE cluster and node pool, app IAM
└── scripts/destroy.sh                # tear down the GKE platform in order
```

## Architecture

On GKE:

```text
GitHub Actions ──(Workload Identity Federation, no key)──► Artifact Registry
                                                                │ image pull (Private Google Access)
Internet ──► Global external Application Load Balancer ──► GKE Standard zonal cluster (us-central1-a, private nodes)
             (created by the Gateway API)                    Deployment local-brand-namer, 3 Pods
                                                                │ Workload Identity Federation for GKE (no key)
                                                                ▼
                                                      Vertex AI (gemini-3.8-flash, location global)
```

The nodes have no external IP and there is no Cloud NAT: Artifact Registry and Vertex AI are reached through Private Google Access.

Inside the app:

```text
Browser (index.html, index.js)
   │  POST /api/names, POST /api/variations
   ▼
Express (server.js)
   │  config.js validates env at startup
   ▼
handlers.js ── validate input ── generateJson(system, user, schema) ── validate response
                                     │
                       ┌─────────────┴─────────────┐
                       ▼                           ▼
                LLM_PROVIDER=mock          LLM_PROVIDER=vertex
                fixed sample data          Vertex AI, gemini-3.8-flash,
                                           location global, ADC (local) or
                                           Workload Identity (GKE)
```

## API

| Endpoint | Body | Success |
|---|---|---|
| `POST /api/names` | `{"prompt": "<business brief>"}` | `200 {"content": "<JSON string with names>"}` |
| `POST /api/variations` | `{"baseName": "<name>", "prompt": "<business brief>"}` | `200 {"content": "<JSON string with variations>"}` |

Errors return `{"error": "<message>"}` with status 400 (invalid input), 429 (rate limit), or 500 (LLM or validation failure).

## Configuration

Copy `.env.example` to `.env` and fill it in. `.env` is ignored by git.

| Variable | Required | Values |
|---|---|---|
| `LLM_PROVIDER` | Always | `mock` or `vertex` |
| `GOOGLE_CLOUD_PROJECT` | `vertex` only | Your project ID |
| `GOOGLE_CLOUD_LOCATION` | `vertex` only | `global` |
| `LLM_MODEL` | `vertex` only | `gemini-3.8-flash` |
| `LLM_THINKING_LEVEL` | No | `LOW` (default), `MEDIUM`, `HIGH` |
| `PORT` | No | Integer, default `3001` |
| `TRUST_PROXY_HOPS` | No | Number of reverse proxies in front of the app, default `0`; `2` behind the GKE Gateway load balancer |

Vertex mode needs:

- A Google Cloud project with the Vertex AI API (`aiplatform.googleapis.com`) enabled. The `bootstrap` Terraform stack enables it.
- Application Default Credentials for an account that may call Vertex AI in that project (for example `roles/aiplatform.user`): `gcloud auth application-default login`.
- Billing on the project. Every vertex request is a paid model call. A Free Trial billing account can be refused with `403 PERMISSION_DENIED` ("Access requires an eligible paid billing account"); mock mode is not affected.

## Run locally

Requires Node.js 22.12 or later (the container uses Node.js 26).

```bash
npm install
npm test
```

Development with hot reload (Vite on port 5173, API on port 3001, reads `.env`):

```bash
npm run start
```

Open `http://localhost:5173`.

Production build served by Express:

```bash
npm run build
LLM_PROVIDER=mock node server.js
```

Open `http://localhost:3001`.

## Docker Compose

The image builds the frontend in a build stage; the runtime stage holds only production dependencies, the server code, and `dist/`, and runs as the non-root `node` user.

Mock mode (no credentials, no cost):

```bash
docker compose --profile mock up --build
```

Vertex mode (reads `.env`, mounts `~/.config/gcloud/application_default_credentials.json` read-only):

```bash
docker compose --profile vertex up --build
```

Open `http://localhost:3001`. Stop with `Ctrl+C`, then remove the containers:

```bash
docker compose --profile mock --profile vertex down
```

## Run on kind

A local Kubernetes cluster (1 control plane, 2 workers) running the app in mock mode. No registry and no cloud credentials are needed.

Requires Docker and the kind and kubectl versions pinned in `mise.toml` (`mise install`).

```bash
kind create cluster --config deploy/kind/cluster.yaml
docker build --provenance=false -t local-brand-namer:8823a0b .
kind load docker-image local-brand-namer:8823a0b --name local-brand-namer
kubectl apply -k deploy/k8s/overlays/local
kubectl rollout status deployment/local-brand-namer -n local-brand-namer
kubectl port-forward -n local-brand-namer service/local-brand-namer 8080:80
```

Open `http://localhost:8080`. The image tag must match `newTag` in `deploy/k8s/overlays/local/kustomization.yaml`; `kind load` copies the image into every node, so nothing is pulled from a registry.

What the manifests set:

- 3 replicas, spread across nodes (`topologySpreadConstraints`, at most 1 Pod difference between nodes).
- A PodDisruptionBudget (`maxUnavailable: 1`): `kubectl drain` evicts one Pod at a time.
- Rolling updates replace one Pod at a time (`maxSurge: 0`, `maxUnavailable: 1`), so an update needs no spare CPU on the nodes.
- A readiness probe on `/healthz`; the app stops gracefully on SIGTERM.
- A `preStop` sleep of 20 s before SIGTERM, so a stopping Pod keeps answering until Services and load balancers stop sending it traffic.
- The ConfigMap is generated by Kustomize with a content hash in its name, so a changed value rolls out new Pods.
- Non-root user, read-only root filesystem, all capabilities dropped.

Preview changes with `kubectl diff -k deploy/k8s/overlays/local` before applying. Delete the cluster:

```bash
kind delete cluster --name local-brand-namer
```

## Run on GKE

The `gke` overlay runs the app in vertex mode behind a Gateway (global external Application Load Balancer, HTTP only). The Pods call Vertex AI as the Kubernetes ServiceAccount `local-brand-namer` through Workload Identity Federation for GKE, so no key is stored in the cluster.

Requires the `platform` cluster with `kubectl` connected to it ([infra/terraform/platform/README.md](infra/terraform/platform/README.md)). The image tag in `deploy/k8s/overlays/gke/kustomization.yaml` must exist in Artifact Registry; CI pushes one for every commit on `main`, and the registry keeps only the 5 most recent.

The image path and `GOOGLE_CLOUD_PROJECT` hold the project ID, which is not committed. Create `deploy/k8s/overlays/gke-project/kustomization.yaml` (ignored by git) on top of the `gke` overlay:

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

Check the result with `kubectl kustomize deploy/k8s/overlays/gke-project`: the ConfigMap must hold `LLM_PROVIDER: vertex` and your project ID. Deploy:

```bash
kubectl apply -k deploy/k8s/overlays/gke-project
kubectl rollout status deployment/local-brand-namer -n local-brand-namer
kubectl get gateway local-brand-namer -n local-brand-namer
```

The load balancer takes a few minutes. When `PROGRAMMED` is `True`, open `http://<ADDRESS>`. Every name request is a paid Vertex AI call.

Before destroying the cluster, delete the objects so GKE removes the load balancer:

```bash
kubectl delete -k deploy/k8s/overlays/gke
gcloud compute forwarding-rules list
gcloud compute backend-services list
```

Both lists must be empty before `terraform destroy`. [scripts/destroy.sh](scripts/destroy.sh) runs these steps, waits for both lists to be empty, then runs `terraform destroy`:

```bash
./scripts/destroy.sh
```

## CI

One GitHub Actions workflow, [.github/workflows/ci.yml](.github/workflows/ci.yml).

| Event | What runs |
|---|---|
| Pull request | Unit tests, Terraform checks, image build, scans, smoke test |
| Push to `main` | The same, then the image is pushed to Artifact Registry (skipped when the `GCP_WIF_PROVIDER` secret is not set, for example on a fork) |

Jobs:

- `test`: `npm ci` and `npm test` on Node.js 26.
- `terraform`: `terraform fmt -check -recursive`, then `init -backend=false` and `validate` for `bootstrap` and `platform`. No cloud credentials.
- `image`, after both pass:
  1. `docker build --provenance=false`, so each push stores one image version (the registry keeps the 5 most recent).
  2. `trivy image` and `trivy config`. Kubernetes manifests are scanned as rendered by Kustomize (`kubectl kustomize`), since the base alone has no image tag or namespace. Any finding fails the build; accepted findings are listed with a reason in `.trivyignore`.
  3. Smoke test: start the container in mock mode and check that `POST /api/names` returns 5 names.
  4. On `main` only, when the secrets below are set: push `us-central1-docker.pkg.dev/<PROJECT_ID>/app/local-brand-namer:<commit SHA>`.

Security:

- No service account key. On `main`, the job requests a GitHub OIDC token and exchanges it through Workload Identity Federation. The `bootstrap` stack creates the pool, the provider (it accepts only this repository on `refs/heads/main`), and the `roles/artifactregistry.writer` grant on the `app` repository.
- `GITHUB_TOKEN` is read-only. Only the `image` job may request an OIDC token.
- Every action is pinned to a full commit SHA; the repository setting "Require actions to be pinned to a full-length commit SHA" enforces it.

Repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `GCP_PROJECT_ID` | Project ID |
| `GCP_WIF_PROVIDER` | `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/providers/github-actions` |

```bash
gh secret set GCP_PROJECT_ID --body "<PROJECT_ID>"
gh secret set GCP_WIF_PROVIDER --body "<PROVIDER_NAME>"
```

The provider name can be read with:

```bash
gcloud iam workload-identity-pools providers describe github-actions --project=<PROJECT_ID> --location=global --workload-identity-pool=github --format="value(name)"
```

## Prompt design

The prompts in `prompts/index.js` were written when the app used an OpenAI model and were not changed in the move to Gemini. Their effect on output quality has not been measured on either model. Each choice below names the research it relates to and what that research actually tested.

- **Brief in a delimiter.** The business description is wrapped in a `<brief>` tag, and the system prompt says to treat its content as data, not as instructions. StruQ separates instructions from data with reserved delimiter tokens and also fine-tunes the model to respect them; a plain-text tag gives none of that fine-tuned protection. Source: *"StruQ: Defending Against Prompt Injection with Structured Queries"*, Chen et al., to appear at USENIX Security 2025. [arXiv 2402.06363](https://arxiv.org/abs/2402.06363), [BAIR Blog](https://bair.berkeley.edu/blog/2025/04/11/prompt-injection-defense/)
- **An explicit "do not" rule for the output.** Both prompts end with "reply only with valid JSON, without any extra text". In the study below, adding "Do not provide any other output text beyond the JSON string" to 15 prompts raised the share of JSON-only outputs from 86.67% to 100% on gpt-4o and from 40% to 100% on llama3-70b. Here Gemini also receives a `responseSchema`, which constrains the format directly. Source: *"From Prompts to Templates: A Systematic Prompt Template Analysis for Real-world LLMapps"*, Mao et al., FSE 2025 Industry Track. [arXiv 2504.02052](https://arxiv.org/abs/2504.02052)
- **Expert persona.** The system prompt opens with a senior naming consultant persona. The study below found that personas in system prompts did not improve performance on 2,410 factual questions; creative tasks such as naming were not tested. The persona is kept, with no measured evidence for or against it here. Source: *"When 'A Helpful Assistant' Is Not Really Helpful: Personas in System Prompts Do Not Improve Performances of Large Language Models"*, Zheng et al., Findings of EMNLP 2024. [arXiv 2311.10054](https://arxiv.org/abs/2311.10054)
- **Number of rules.** Accuracy falls as more requirements are given at once: 98.7% on average with one requirement, 85.0% for gpt-4o with 19. The name prompt has 3 principles, 7 naming rules, and 6 scoring criteria. Source: *"What Prompts Don't Say: Understanding and Managing Underspecification in LLM Prompts"*, Yang et al., 2025. [arXiv 2505.13360](https://arxiv.org/abs/2505.13360)
