# Local Brand Namer

A web app that suggests business names for the Indonesian market. The user describes a business and gets 5 name ideas, each with an explanation and 6 scores, plus 5 variations of any chosen name. The UI and prompts are in Indonesian.

![Demo Local Brand Namer](screenshots/demo.png)

The app runs on GKE and calls Gemini on Vertex AI. All infrastructure is Terraform and deployments use Kustomize.

> [!NOTE]
> This is a learning project for building cloud infrastructure, not a production service. The app is kept small on purpose so the work stays on the infrastructure: networking, identity, CI, deployment, and failures caused on purpose. An app this size would not need a Kubernetes cluster; a single container on a serverless platform would be enough.

## Architecture

```mermaid
flowchart LR
  user(["Browser"]) -->|"HTTP :80"| lb

  subgraph gcp["Google Cloud project"]
    lb["Global external Application Load Balancer<br/>(created by the GKE Gateway)"]
    subgraph gke["GKE Standard cluster, us-central1-a<br/>private nodes, no Cloud NAT"]
      pods["Deployment local-brand-namer<br/>3 Pods"]
    end
    ar[("Artifact Registry app<br/>us-central1")]
    vertex["Vertex AI<br/>gemini-3.8-flash, location global"]
  end

  lb --> pods
  pods -->|"Workload Identity Federation for GKE<br/>Private Google Access"| vertex
  ar -.->|"image pull, Private Google Access"| gke
  gha["GitHub Actions"] -->|"Workload Identity Federation<br/>push on main"| ar
```

- CI and the Pods get short-lived tokens through Workload Identity Federation; no key is stored anywhere.
- The nodes have no external IP and there is no Cloud NAT. Artifact Registry and Vertex AI are reached through Private Google Access.
- Two Terraform stacks: `bootstrap` is permanent, `platform` (VPC, cluster, app IAM) exists only during a working session. See [resource lifecycle](documentations/README.md#resource-lifecycle).

## Request path

```mermaid
sequenceDiagram
  participant B as Browser
  participant LB as Load balancer
  participant S as Express (Pod)
  participant V as Vertex AI

  B->>LB: POST /api/names {"prompt"}
  LB->>S: X-Forwarded-For: client, load balancer
  S->>S: rate limit, validate input
  S->>V: generateContent with responseSchema (25 s deadline)
  alt 408, 429, 500, 502, 503, 504, 529
    S->>V: one retry after 1 s
  end
  V-->>S: JSON
  S->>S: validate and normalize
  S-->>B: 200 {"content"}
```

- **Rate limit:** 30 requests per 15 minutes per client IP on `/api`. On GKE, `TRUST_PROXY_HOPS=2` makes Express read the client IP 2 hops back in `X-Forwarded-For`.
- **Retry:** only temporary errors, once. The 25 s deadline stays under the load balancer's 30 s timeout. Every failed attempt is logged.
- **Mock provider:** `LLM_PROVIDER=mock` returns fixed data with no network and no credentials. CI, kind, and local development use it.

## Delivery

```mermaid
flowchart LR
  ev["Pull request<br/>or push to main"] --> test["test<br/>npm test"]
  ev --> tf["terraform<br/>fmt, validate"]
  test --> img["image<br/>build, Trivy scans,<br/>smoke test in mock mode"]
  tf --> img
  img -->|"main only"| push["push to Artifact Registry<br/>tag = commit SHA"]
  push --> tag["pull request:<br/>newTag in overlays/gke"]
  tag --> deploy["kubectl apply -k<br/>(run by hand)"]
```

CI has no access to the cluster, which exists only during working sessions, so the deploy is run by hand. Details: [CI](documentations/ci.md).

## Quick start

Mock mode needs no cloud account:

```bash
docker compose --profile mock up --build
```

Open `http://localhost:3001`. Vertex mode, kind, and GKE are in [Running the app](documentations/running.md).

## Documentation

| Document | Content |
|---|---|
| [Running the app](documentations/running.md) | Configuration, API, local, Docker Compose, kind, GKE, tear down |
| [CI](documentations/ci.md) | Jobs, security, repository secrets |
| [infra/terraform/bootstrap](infra/terraform/bootstrap/README.md) | Runbook for the permanent foundation: APIs, state bucket, registry, CI identity, budget, spend cap |
| [infra/terraform/platform](infra/terraform/platform/README.md) | Runbook for the GKE platform: VPC, cluster, node pool, app IAM |
| [Project notes](documentations/README.md) | Results, resource lifecycle, console screenshots, cost, known limitations |
| [Scenarios](documentations/scenarios.md) | Failures caused on purpose on kind and GKE, root causes, fixes |
| [Decisions](documentations/decisions.md) | Main choices and rejected options |

## Repository layout

```text
├── index.html, index.js, style.css   frontend, built by Vite into dist/
├── server.js                         Express: serves dist/ and the API
├── utils.js                          input and response validation, retry
├── lib/                              config validation, LLM providers, schemas, handlers
├── prompts/index.js                  system prompts
├── test/                             unit tests (node:test)
├── Dockerfile                        multi-stage build, non-root runtime
├── docker-compose.yml                mock and vertex profiles
├── mise.toml                         pinned CLI versions (kind, kubectl, terraform, trivy)
├── .trivyignore                      accepted scanner findings, each with a reason
├── .github/workflows/ci.yml          CI
├── deploy/kind/cluster.yaml          local cluster: 1 control plane, 2 workers
├── deploy/k8s/base/                  Namespace, ConfigMap, Deployment, Service, PodDisruptionBudget
├── deploy/k8s/overlays/local/        kind: local image, mock provider
├── deploy/k8s/overlays/gke/          GKE: registry image, vertex provider, Gateway
├── infra/terraform/bootstrap/        permanent foundation
├── infra/terraform/platform/         GKE platform
└── scripts/destroy.sh                tear down the platform in order
```

## Prompts

`prompts/index.js` holds one system prompt for names and one for variations.

- The business description is wrapped in a `<brief>` tag, and the system prompt tells the model to treat it as data, not instructions. This is not a complete defence against prompt injection.
- The output format is enforced by `responseSchema` and checked again on the server: a missing or non-numeric score becomes 5, and scores are rounded and clamped to 1–10.
- Output quality has not been evaluated. Thinking level defaults to `LOW`.

## Limitations of the results

- Names are starting ideas. Trademark, domain, and social media availability are not checked.
- Scores are the model's judgement, not market research.

Platform limitations are in [known limitations](documentations/README.md#known-limitations).

## Tech stack

Vanilla JavaScript, Vite, Tailwind CSS v4, daisyUI · Node.js 26, Express 4, express-rate-limit · Google Gen AI SDK (`@google/genai`) · `node:test` · Docker, Docker Compose · Kubernetes, Kustomize, kind, GKE · Terraform (Google provider) · GitHub Actions, Trivy
