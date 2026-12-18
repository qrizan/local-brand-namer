#!/usr/bin/env bash
# Tear down the GKE platform in the order that leaves nothing billable behind:
# 1. delete the app objects, so the GKE Gateway controller removes the load balancer;
# 2. wait until no forwarding rule or backend service is left;
# 3. terraform destroy of the platform stack (asks for confirmation).
# The bootstrap stack is not touched.
set -euo pipefail

cd "$(dirname "$0")/.."

stack=infra/terraform/platform
cluster=$(terraform -chdir="$stack" output -raw cluster_name)
location=$(terraform -chdir="$stack" output -raw cluster_location)

echo "== 1. delete app objects on cluster $cluster ($location)"
gcloud container clusters get-credentials "$cluster" --location="$location" --dns-endpoint
# The gke and gke-project overlays create objects with the same names.
kubectl delete -k deploy/k8s/overlays/gke --ignore-not-found

echo "== 2. wait for the load balancer to be removed"
for attempt in $(seq 1 20); do
  rules=$(gcloud compute forwarding-rules list --format="value(name)")
  backends=$(gcloud compute backend-services list --format="value(name)")
  if [ -z "$rules" ] && [ -z "$backends" ]; then
    echo "no forwarding rules or backend services left"
    break
  fi
  if [ "$attempt" -eq 20 ]; then
    echo "load balancer still present after 20 checks, stopping before terraform destroy" >&2
    exit 1
  fi
  echo "check $attempt: load balancer still present, waiting 15 s"
  sleep 15
done

echo "== 3. terraform destroy"
terraform -chdir="$stack" destroy
