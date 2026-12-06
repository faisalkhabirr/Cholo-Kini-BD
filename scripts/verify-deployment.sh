#!/usr/bin/env bash
# Post-deploy verification for a running Cholo Kini instance.
#
# Checks the things a health endpoint alone cannot prove: the storefront
# responds, the security headers are present, noindex matches the environment,
# admin is still gated, and the order-detail PATCH route is deployed.
#
# Usage:
#   BASE_URL=https://staging.cholokinibd.shop EXPECT_NOINDEX=1 \
#     bash scripts/verify-deployment.sh
#
# BASE_URL must not include a trailing slash. EXPECT_NOINDEX=1 requires
# robots.txt to disallow everything (staging); 0 requires it to be indexable
# (production). This script only reads public endpoints.
set -euo pipefail

BASE_URL="${BASE_URL:?Set BASE_URL, for example https://staging.cholokinibd.shop}"
BASE_URL="${BASE_URL%/}"
EXPECT_NOINDEX="${EXPECT_NOINDEX:-0}"
EXPECT_SENTRY="${EXPECT_SENTRY:-}"

CURL=(curl --silent --show-error --max-time 20)
pass=0
fail=0

ok() {
  printf 'ok   %s\n' "$1"
  pass=$((pass + 1))
}

bad() {
  printf 'FAIL %s\n' "$1"
  printf '::error title=Deployment check failed::%s\n' "$1"
  fail=$((fail + 1))
}

check_status() {
  local name="$1" expected="$2" url="$3" status
  status=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "$url" || true)
  if [[ " $expected " == *" $status "* ]]; then
    ok "$name ($status)"
  else
    bad "$name: expected $expected, got ${status:-no response}"
  fi
}

echo "Verifying ${BASE_URL} (expect noindex=${EXPECT_NOINDEX})"

# 1. Health and database.
health=$("${CURL[@]}" "${BASE_URL}/api/health" || true)
if grep -q '"status":"ok"' <<<"$health" && grep -q '"db":"ok"' <<<"$health"; then
  ok "health endpoint and database"
else
  bad "health endpoint: ${health:-no response}"
fi

if [[ -n "$EXPECT_SENTRY" ]]; then
  if grep -q "\"sentry\":\"${EXPECT_SENTRY}\"" <<<"$health"; then
    ok "Sentry reports ${EXPECT_SENTRY}"
  else
    bad "Sentry: expected '${EXPECT_SENTRY}' in /api/health; the DSN is not reaching the container"
  fi
fi

# 2. Public pages render.
check_status "home" 200 "${BASE_URL}/"
check_status "shop" 200 "${BASE_URL}/shop"
check_status "cart" 200 "${BASE_URL}/cart"
check_status "checkout" 200 "${BASE_URL}/checkout"
check_status "privacy policy" 200 "${BASE_URL}/privacy"
check_status "terms" 200 "${BASE_URL}/terms"
check_status "returns policy" 200 "${BASE_URL}/returns"
check_status "shipping policy" 200 "${BASE_URL}/shipping"
check_status "contact page" 200 "${BASE_URL}/contact"

# 3. Indexing matches the environment.
robots=$("${CURL[@]}" "${BASE_URL}/robots.txt" || true)
if [[ "$EXPECT_NOINDEX" == "1" ]]; then
  if grep -Eq '^Disallow: /[[:space:]]*$' <<<"$robots"; then
    ok "robots.txt disallows indexing"
  else
    bad "robots.txt does not disallow indexing but EXPECT_NOINDEX=1"
  fi
else
  if grep -Eq '^Disallow: /[[:space:]]*$' <<<"$robots"; then
    bad "robots.txt disallows indexing but EXPECT_NOINDEX=0"
  else
    ok "robots.txt allows indexing"
  fi
fi

check_status "sitemap" 200 "${BASE_URL}/sitemap.xml"

# 4. Security headers on the HTML response.
headers=$("${CURL[@]}" -D - -o /dev/null "${BASE_URL}/" || true)
for header in content-security-policy x-content-type-options referrer-policy permissions-policy; do
  if grep -qi "^${header}:" <<<"$headers"; then
    ok "header ${header}"
  else
    bad "missing header ${header}"
  fi
done

if grep -qi "frame-ancestors 'none'" <<<"$headers"; then
  ok "CSP frame-ancestors none"
else
  bad "CSP does not set frame-ancestors 'none'"
fi

if [[ "$BASE_URL" == https://* ]]; then
  if grep -qi '^strict-transport-security:' <<<"$headers"; then
    ok "header strict-transport-security"
  else
    bad "missing header strict-transport-security"
  fi
fi

# 5. Admin is gated and the login redirect exists.
redirect=$("${CURL[@]}" -o /dev/null -w '%{http_code} %{redirect_url}' "${BASE_URL}/admin" || true)
redirect_status=${redirect%% *}
redirect_url=${redirect#* }
if [[ "$redirect_status" =~ ^30[2378]$ ]] && [[ "$redirect_url" == *"/admin/login"* ]]; then
  ok "admin redirects to login ($redirect_status)"
else
  bad "admin redirect: expected 302/307/308 to /admin/login, got ${redirect:-no response}"
fi

# 6. Anonymous admin API is refused with a problem document.
admin_status=$("${CURL[@]}" -H 'Accept: application/json' -o /dev/null -w '%{http_code}' \
  "${BASE_URL}/api/v1/admin/orders" || true)
admin_type=$("${CURL[@]}" -H 'Accept: application/json' -o /dev/null -w '%{content_type}' \
  "${BASE_URL}/api/v1/admin/orders" || true)
if [[ "$admin_status" == "401" ]]; then
  ok "anonymous admin API is 401"
else
  bad "anonymous admin API: expected 401, got ${admin_status:-no response}"
fi
if [[ "$admin_type" == application/problem+json* ]]; then
  ok "admin error is application/problem+json"
else
  bad "admin error content type: ${admin_type:-none}"
fi

# 7. The order-detail PATCH route exists and is gated. A missing method would
#    be 405; the CSRF guard answers 403 before authentication on a bare curl.
patch_status=$("${CURL[@]}" -X PATCH -o /dev/null -w '%{http_code}' \
  "${BASE_URL}/api/v1/admin/orders/00000000-0000-0000-0000-000000000000" || true)
if [[ "$patch_status" == "401" || "$patch_status" == "403" ]]; then
  ok "order-detail PATCH is deployed and gated ($patch_status)"
else
  bad "order-detail PATCH: expected 401 or 403, got ${patch_status:-no response}"
fi

# 8. When the sitemap has a product, its page and API must work and must not
#    expose stock counts (AGENTS §6).
sitemap=$("${CURL[@]}" "${BASE_URL}/sitemap.xml" || true)
product_url=$(grep -o "${BASE_URL}/product/[^<]*" <<<"$sitemap" | head -1 || true)
if [[ -n "$product_url" ]]; then
  check_status "product page" 200 "$product_url"
  slug=${product_url##*/}
  product=$("${CURL[@]}" "${BASE_URL}/api/v1/products/${slug}" || true)
  if grep -q '"inStock"' <<<"$product"; then
    ok "product API returns inStock"
  else
    bad "product API has no inStock boolean"
  fi
  if grep -Eq '"(onHand|on_hand|reserved|available)"[[:space:]]*:' <<<"$product"; then
    bad "product API exposes stock numbers"
  else
    ok "product API does not expose stock numbers"
  fi
else
  echo "skip product checks (sitemap has no product URL)"
fi

echo
if [[ "$fail" -gt 0 ]]; then
  echo "Verification failed: ${pass} passed, ${fail} failed."
  exit 1
fi

echo "Verification passed: ${pass} checks."
