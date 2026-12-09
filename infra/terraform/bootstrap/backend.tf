# Partial configuration: the bucket name contains the project ID, which must
# not be committed. Pass it at init time with -backend-config="bucket=...".
terraform {
  backend "gcs" {
    prefix = "bootstrap"
  }
}
