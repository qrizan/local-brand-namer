# Same bucket as bootstrap, separate state under its own prefix, so platform
# can be destroyed without touching bootstrap. The bucket name contains the
# project ID, which must not be committed. Pass it at init time with
# -backend-config="bucket=...".
terraform {
  backend "gcs" {
    prefix = "platform"
  }
}
