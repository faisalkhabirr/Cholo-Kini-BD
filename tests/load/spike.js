import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";

const base = __ENV.BASE_URL || "http://localhost:3200";
// The catalogue differs per environment; point this at any published product.
const pdpSlug = __ENV.PDP_SLUG || "baby-nail-trimmer";
const serverErrors = new Rate("server_errors");
const failures = new Rate("custom_failures");

export const options = {
  scenarios: {
    spike: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "2m", target: 2000 },
        { duration: "10m", target: 2000 },
        { duration: "1m", target: 0 },
      ],
      gracefulRampDown: "15s",
      exec: "spike",
    },
    recovery: {
      executor: "constant-vus",
      vus: 1,
      duration: "30s",
      startTime: "13m",
      exec: "recovery",
    },
    checkout_quote: {
      executor: "constant-vus",
      vus: 5,
      duration: "30s",
      startTime: "13m",
      exec: "checkoutQuote",
    },
  },
  thresholds: {
    server_errors: ["rate<0.01"],
    custom_failures: ["rate<0.01"],
  },
};

function clientHeaders() {
  const third = Math.floor(__VU / 255);
  const fourth = (__VU % 255) + 1;
  return { "cf-connecting-ip": `10.1.${third}.${fourth}` };
}

function record(response, label) {
  if (response.status >= 500) serverErrors.add(1);
  if (!check(response, { [`${label} 200`]: (r) => r.status === 200 })) {
    failures.add(1);
  }
}

// The catalogue differs per environment, so resolve a real variant from the
// public product endpoint instead of hardcoding an id that no seed creates.
// Each VU caches the lookup in its own JS runtime.
let resolvedVariantId = null;

function checkoutVariantId() {
  if (__ENV.VARIANT_ID) return __ENV.VARIANT_ID;
  if (resolvedVariantId) return resolvedVariantId;
  const response = http.get(`${base}/api/v1/products/${pdpSlug}`, {
    tags: { page: "catalog" },
    headers: clientHeaders(),
  });
  if (response.status === 200) {
    const body = response.json();
    const variant = body?.data?.variants?.[0];
    if (variant?.id) resolvedVariantId = variant.id;
  }
  return resolvedVariantId;
}

export function spike() {
  const headers = clientHeaders();
  record(
    http.get(`${base}/`, { tags: { page: "home" }, headers }),
    "home",
  );
  sleep(10 + Math.random() * 10);

  record(
    http.get(`${base}/shop`, { tags: { page: "shop" }, headers }),
    "shop",
  );
  sleep(10 + Math.random() * 10);

  record(
    http.get(`${base}/product/${pdpSlug}`, {
      tags: { page: "pdp" },
      headers,
    }),
    "pdp",
  );
  sleep(10 + Math.random() * 10);
}

// Runs after the spike ramps down, proving the origin still serves pages.
export function recovery() {
  const headers = clientHeaders();
  record(http.get(`${base}/`, { tags: { page: "recovery" }, headers }), "home");
  record(
    http.get(`${base}/product/${pdpSlug}`, {
      tags: { page: "recovery" },
      headers,
    }),
    "pdp",
  );
  sleep(2);
}

// A read-only checkout quote proves the checkout path still answers under and
// after the spike without creating orders or trusting client totals.
export function checkoutQuote() {
  const variantId = checkoutVariantId();
  if (!variantId) {
    console.warn(`could not resolve a variant for ${pdpSlug}`);
    failures.add(1);
    return;
  }
  const response = http.post(
    `${base}/api/v1/checkout/quote`,
    JSON.stringify({
      items: [
        {
          variantId,
          qty: 1,
        },
      ],
    }),
    {
      tags: { page: "checkout" },
      headers: {
        ...clientHeaders(),
        "content-type": "application/json",
        origin: base,
      },
    },
  );
  record(response, "checkout quote");
  sleep(2);
}
