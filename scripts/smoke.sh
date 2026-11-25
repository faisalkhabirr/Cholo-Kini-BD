#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"

echo "Checking ${BASE_URL}/"
curl --fail --silent --show-error "${BASE_URL}/" >/dev/null

echo "Checking ${BASE_URL}/api/health"
health="$(curl --fail --silent --show-error "${BASE_URL}/api/health")"
echo "${health}"
echo "${health}" | grep -q '"status":"ok"'

echo "Smoke test passed."
