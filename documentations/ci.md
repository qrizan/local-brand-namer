# CI

One GitHub Actions workflow, [.github/workflows/ci.yml](../.github/workflows/ci.yml). The flow is shown in the [root README](../README.md#delivery).

## Jobs

Every pull request and every push to `main` runs all three jobs.

| Job | Steps |
|---|---|
| `test` | `npm ci`, `npm test` on Node.js 26 |
| `terraform` | `terraform fmt -check -recursive`, then `init -backend=false` and `validate` for both stacks; no cloud credentials |
| `image` | Starts after `test` and `terraform` pass: build, scan, smoke test, and push on `main` only |

`image` in order:
1. `docker build --provenance=false`, so each push stores one image version instead of three.
2. `trivy image`, then `trivy config` on the repository and on the Kustomize-rendered manifests (the base alone has no image tag or namespace). Any finding fails the build; accepted findings are in `.trivyignore` with a reason.
3. Smoke test: run the container in mock mode and check that `POST /api/names` returns 5 names.
4. On `main` only, and only when the secrets below are set: push `us-central1-docker.pkg.dev/<PROJECT_ID>/app/local-brand-namer:<commit SHA>`. Without the secrets, for example on a fork, the push steps are skipped.

## Security

- No service account key. GitHub's OIDC token is exchanged through Workload Identity Federation. The provider accepts tokens only from this repository on `refs/heads/main`, and those tokens get `roles/artifactregistry.writer` on the `app` repository only. Both are created by the [bootstrap stack](../infra/terraform/bootstrap/README.md); why there is no service account is in [decisions](decisions.md#ci-to-google-cloud-through-workload-identity-federation-no-service-account).
- `GITHUB_TOKEN` is read-only. Only the `image` job may request an OIDC token.
- Every action is pinned to a full commit SHA, enforced by the repository setting "Require actions to be pinned to a full-length commit SHA".

## Repository secrets

Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `GCP_PROJECT_ID` | Project ID |
| `GCP_WIF_PROVIDER` | `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/providers/github-actions` |

Read the provider name, then set both:

```bash
gcloud iam workload-identity-pools providers describe github-actions --project=<PROJECT_ID> --location=global --workload-identity-pool=github --format="value(name)"
gh secret set GCP_PROJECT_ID --body "<PROJECT_ID>"
gh secret set GCP_WIF_PROVIDER --body "<PROVIDER_NAME>"
```
