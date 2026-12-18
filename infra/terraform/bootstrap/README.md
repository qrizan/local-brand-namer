# bootstrap

Permanent GCP foundation for this project. It is created once and kept; only the `platform` stack is destroyed after each working session.

| File | Creates |
|---|---|
| `apis.tf` | Required APIs |
| `state_bucket.tf` | GCS bucket for Terraform state (versioned, delete-protected) |
| `artifact_registry.tf` | Docker repository `app`; keeps the 5 newest image versions |
| `wif_github.tf` | Workload Identity pool `github` and provider `github-actions` (one repository, `main` only) |
| `iam_ci.tf` | `roles/artifactregistry.writer` on `app` for that repository |
| `budget.tf` | Monthly budget alert at 50/90/100% (alerts only, no cap) |

Values in angle brackets are placeholders. Never commit real IDs.

## Prerequisites

- A GCP project with a billing account linked. Both are managed with `gcloud`, not Terraform.
- Your account has Owner on the project and permission to create budgets on the billing account (for example Billing Account Administrator).
- The `gcloud` CLI and the GitHub CLI `gh`.
- Terraform and Trivy at the versions pinned in `mise.toml` at the repo root. Activate mise in your shell, then:

```bash
mise install
```

- Application Default Credentials. Terraform uses these, not your `gcloud auth login` session:

```bash
gcloud auth application-default login
```

```bash
gcloud auth application-default set-quota-project <PROJECT_ID>
```

- The budget amount and currency in `budget.tf` must match your billing account currency. Check it with:

```bash
gcloud billing accounts describe <BILLING_ACCOUNT_ID>
```

## Variables

Put the values in `infra/terraform/bootstrap/terraform.tfvars`. Terraform loads this file automatically ([variable definitions files](https://developer.hashicorp.com/terraform/language/values/variables#variable-definitions-tfvars-files)), and `.gitignore` excludes `*.tfvars`. Confirm the file is ignored before you write real values:

```bash
git check-ignore -v infra/terraform/bootstrap/terraform.tfvars
```

```hcl
project_id                 = "<PROJECT_ID>"
billing_account            = "<BILLING_ACCOUNT_ID>"
github_repository_id       = "<REPO_ID>"
github_repository_owner_id = "<OWNER_ID>"
```

Alternatively, export `TF_VAR_project_id`, `TF_VAR_billing_account`, `TF_VAR_github_repository_id`, and `TF_VAR_github_repository_owner_id`. Exported values last only for the current shell session.

Get the two numeric GitHub IDs with:

```bash
gh api repos/<OWNER>/<REPO> --jq '.id, .owner.id'
```

## Checks before every apply

Run the checks from the top whenever the code changes. Remove any old `bootstrap.tfplan` first, because Trivy also scans it.

```bash
terraform -chdir=infra/terraform/bootstrap fmt -check
terraform -chdir=infra/terraform/bootstrap validate
trivy config infra/terraform/bootstrap
terraform -chdir=infra/terraform/bootstrap plan -out=bootstrap.tfplan
```

Read the plan, then apply exactly that plan and delete the file:

```bash
terraform -chdir=infra/terraform/bootstrap apply bootstrap.tfplan
rm infra/terraform/bootstrap/bootstrap.tfplan
```

## Existing project, new machine

The state bucket already exists. Connect to it:

```bash
terraform -chdir=infra/terraform/bootstrap init -backend-config="bucket=<PROJECT_ID>-tfstate"
```

Then run `plan`. It should report `No changes`.

## New project, from scratch

The state bucket does not exist yet. Create it with local state first, then move the state into it.

Tested on 18 Dec 2026 during the rebuild described in "Rebuild after `terraform destroy`". There, the local state came from the destroyed stack instead of a fresh `init`, and step 6 ran only `plan`.

1. Disable the GCS backend for the first run:

```bash
mv infra/terraform/bootstrap/backend.tf infra/terraform/bootstrap/backend.tf.off
```

2. Initialize with local state:

```bash
terraform -chdir=infra/terraform/bootstrap init
```

3. Run the checks and apply, as described in "Checks before every apply". This creates `terraform.tfstate` in the folder.

4. Restore the backend:

```bash
mv infra/terraform/bootstrap/backend.tf.off infra/terraform/bootstrap/backend.tf
```

5. Migrate the state. Answer `yes` when asked to copy the existing state:

```bash
terraform -chdir=infra/terraform/bootstrap init -migrate-state -backend-config="bucket=<PROJECT_ID>-tfstate"
```

6. Confirm the state is in GCS and nothing changed:

```bash
gcloud storage ls gs://<PROJECT_ID>-tfstate/bootstrap/
terraform -chdir=infra/terraform/bootstrap plan
```

7. Delete the local `terraform.tfstate` and `terraform.tfstate.backup` files. They are stale now and must never be committed.

## Rebuild after `terraform destroy`

This stack is not meant to be destroyed. If it is, rebuild it in the same project as follows; these steps were run on 18 Dec 2026.

A deleted Workload Identity pool or provider is kept for 30 days, and its ID cannot be reused in that time, so `apply` cannot create `github` and `github-actions` again. Restore both and import them. `terraform destroy` deletes the provider before the pool, so restoring the pool does not bring the provider back; it needs its own `undelete` ([manage pools and providers](https://docs.cloud.google.com/iam/docs/manage-workload-identity-pools-providers)).

1. Work with local state, as in "New project", steps 1 and 2. A destroy of this stack also runs with local state, because it deletes the state bucket; keep that state file.
2. Restore the pool and the provider. The second command must print `ACTIVE`:

```bash
gcloud iam workload-identity-pools undelete github --location=global
gcloud iam workload-identity-pools providers undelete github-actions --location=global --workload-identity-pool=github
gcloud iam workload-identity-pools providers describe github-actions --location=global --workload-identity-pool=github --format="value(state)"
```

3. Import both:

```bash
terraform -chdir=infra/terraform/bootstrap import google_iam_workload_identity_pool.github projects/<PROJECT_ID>/locations/global/workloadIdentityPools/github
terraform -chdir=infra/terraform/bootstrap import google_iam_workload_identity_pool_provider.github_actions projects/<PROJECT_ID>/locations/global/workloadIdentityPools/github/providers/github-actions
```

4. Continue with "New project", step 3. The plan creates the rest (`17 to add` here: the APIs, already enabled, are only added to the state).

The images in the old registry are gone. The next CI run on `main` pushes a new one; point `newTag` in `deploy/k8s/overlays/gke/kustomization.yaml` to it. The repository secrets stay valid, because the provider name does not change.

## Verify

```bash
gcloud services list --enabled
gcloud artifacts repositories describe app --location=us-central1
gcloud iam workload-identity-pools providers describe github-actions --location=global --workload-identity-pool=github
gcloud artifacts repositories get-iam-policy app --location=us-central1
gcloud billing budgets list --billing-account=<BILLING_ACCOUNT_ID>
```

## Vertex AI spend cap (outside Terraform)

A spend cap is a separate budget that blocks new Vertex AI requests once the project's gross Vertex cost for the month passes the amount. It is created with the Budget API, because the Terraform provider does not support it yet ([#28575](https://github.com/hashicorp/terraform-provider-google/issues/28575)). Enforcement is not instant and overages are billed, so set the amount below your real limit. Terraform does not track this budget and leaves it alone.

1. Save the request body as `vertex-spend-cap.json` outside the repo, because it holds the project number. Get the number with `gcloud projects describe <PROJECT_ID> --format="value(projectNumber)"`. The currency must match the billing account. `C7E2-9256-1C43` is the Vertex AI service ID. The thresholds and `enableProjectLevelRecipients` are required values for a spend cap.

```json
{
  "displayName": "vertex-spend-cap",
  "budgetFilter": {
    "projects": ["projects/<PROJECT_NUMBER>"],
    "services": ["services/C7E2-9256-1C43"],
    "creditTypesTreatment": "EXCLUDE_ALL_CREDITS",
    "calendarPeriod": "MONTH"
  },
  "amount": { "specifiedAmount": { "currencyCode": "<CURRENCY>", "units": "<AMOUNT>" } },
  "thresholdRules": [
    { "thresholdPercent": 0.5 },
    { "thresholdPercent": 0.8 },
    { "thresholdPercent": 1.0 }
  ],
  "notificationsRule": { "enableProjectLevelRecipients": true },
  "spendCap": { "inputState": "CONFIGURED" }
}
```

2. Create it:

```bash
curl -X POST \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "x-goog-user-project: <PROJECT_ID>" \
  -H "Content-Type: application/json; charset=utf-8" \
  -d @<PATH>/vertex-spend-cap.json \
  "https://billingbudgets.googleapis.com/v1/billingAccounts/<BILLING_ACCOUNT_ID>/budgets"
```

3. Verify. The `vertex-spend-cap` budget must show `"spendCap": { "outputState": "CONFIGURED" }`:

```bash
curl -X GET \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "x-goog-user-project: <PROJECT_ID>" \
  "https://billingbudgets.googleapis.com/v1/billingAccounts/<BILLING_ACCOUNT_ID>/budgets"
```

4. To remove it, take `<BUDGET_ID>` from the `name` field in the list above. A cap in state `ENFORCED` must be lifted first (PATCH `spendCap.inputState` to `AWAITING_NEXT_PERIOD`). Steps 2 and 3 were run; this one is taken from the docs and not yet run.

```bash
curl -X DELETE \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "x-goog-user-project: <PROJECT_ID>" \
  "https://billingbudgets.googleapis.com/v1/billingAccounts/<BILLING_ACCOUNT_ID>/budgets/<BUDGET_ID>"
```

Docs: [spend caps](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps), [Budget API spend cap](https://docs.cloud.google.com/billing/docs/how-to/budget-api-spend-cap).

## Things to know

- **The budget in `budget.tf` only sends alerts.** It never stops usage; the spend cap does. Free trial credits are excluded, so the alerts track gross cost.
- **The state bucket has `deletion_policy = "PREVENT"`.** Any plan that would delete it fails.
- **A deleted Workload Identity pool or provider ID cannot be reused for 30 days.** Restore it with `undelete` instead (see "Rebuild after `terraform destroy`").
- **Two Trivy findings on the state bucket are accepted risks:** no CMEK (GCP-0066) and no usage logs (GCP-0077). They are ignored inline in `state_bucket.tf`.
