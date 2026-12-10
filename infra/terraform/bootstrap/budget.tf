# Budget filters need the project number, not the project ID.
data "google_project" "this" {}

# Alerts only: a budget never stops usage (the spend cap does; see README.md).
resource "google_billing_budget" "monthly" {
  billing_account = var.billing_account
  display_name    = "monthly-project-budget"

  budget_filter {
    projects = ["projects/${data.google_project.this.number}"]
    # Measure gross cost: free trial credits would hide spend as zero.
    credit_types_treatment = "EXCLUDE_ALL_CREDITS"
    calendar_period        = "MONTH"
  }

  # Currency must match the billing account currency.
  amount {
    specified_amount {
      currency_code = "IDR"
      units         = "150000"
    }
  }

  # 1.0-based: 0.5 = 50%. Spend basis defaults to current (actual) spend.
  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
  }

  # No all_updates_rule: the provider requires a Pub/Sub topic or a monitoring
  # channel in it. Without it, Billing Account Administrators and Users get
  # the default threshold emails.

  depends_on = [google_project_service.enabled]
}
