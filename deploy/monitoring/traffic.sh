#!/bin/sh
# Synthetic load generator: calls read and compute endpoints of all products in turn through the API gateway
# (about five requests per second, occasionally an invalid input) so that the measurements in Prometheus stay alive.
GATEWAY="${GATEWAY:-http://frontend}"
PATHS="trade-credit/portfolio pos-credit/sites loan-origination/pipeline credit-underwriting/underwriting
surety-bonds/portfolio integration-hub/topology statement-analytics/portfolio partner-compliance/monitoring default-scoring/portfolio syndicate-desk/portfolio
default-scoring/predict?daysPastDue=20&cancellations=2&lateRatio=0.3
trade-credit/evaluate?revenue=5000000&score=80&daysOverdue=10
loan-origination/decide?amount=250000&rating=B&collateral=0.6
partner-compliance/screen?name=Shadow%20Trading%20Limited&country=GB
syndicate-desk/allocate?totalLimit=800000
default-scoring/predict?daysPastDue=-1&cancellations=0&lateRatio=0.1"
while true; do
  for p in $PATHS; do
    wget -q -T 5 -O /dev/null "$GATEWAY/api/$p" 2>/dev/null || true
    sleep 0.2
  done
done
