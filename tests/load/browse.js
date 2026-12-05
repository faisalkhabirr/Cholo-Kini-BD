import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";

const base = __ENV.BASE_URL || "http://localhost:3200";
// The catalogue differs per environment; point this at any published product.
const pdpSlug = __ENV.PDP_SLUG || "baby-nail-trimmer";
const failures = new Rate("custom_failures");

const vus = Number(__ENV.VUS || 500);
const duration = __ENV.DURATION || "10m";
const ramp = Number(__ENV.RAMP || 0);

export const options = {
  scenarios: {
    browse: ramp
      ? {
          executor: "ramping-vus",
          startVUs: 0,
          stages: [
            { duration: `${ramp}s`, target: vus },
            { duration, target: vus },
            { duration: "15s", target: 0 },
          ],
        }
      : {
          executor: "constant-vus",
          vus,
          duration,
        },
  },
  thresholds: {
    http_req_failed: ["rate<0.005"],
    "http_req_duration{page:home}": ["p(95)<500"],
    "http_req_duration{page:shop}": ["p(95)<500"],
    "http_req_duration{page:pdp}": ["p(95)<500"],
    "http_req_duration{page:api}": ["p(95)<500"],
  },
};

// Each VU represents a distinct shopper. k6 runs on one machine, so every
// request would otherwise share a single per-IP rate-limit bucket.
function clientHeaders() {
  const third = Math.floor(__VU / 255);
  const fourth = (__VU % 255) + 1;
  return { "cf-connecting-ip": `10.0.${third}.${fourth}` };
}

export default function browse() {
  const headers = clientHeaders();
  const think = 10 + Math.random() * 10;

  const home = http.get(`${base}/`, { tags: { page: "home" }, headers });
  if (!check(home, { "home 200": (r) => r.status === 200 })) failures.add(1);
  sleep(think);

  const shop = http.get(`${base}/shop`, { tags: { page: "shop" }, headers });
  if (!check(shop, { "shop 200": (r) => r.status === 200 })) failures.add(1);
  sleep(think);

  const pdp = http.get(`${base}/product/${pdpSlug}`, {
    tags: { page: "pdp" },
    headers,
  });
  if (!check(pdp, { "pdp 200": (r) => r.status === 200 })) failures.add(1);
  sleep(think);

  const api = http.get(`${base}/api/v1/products?pageSize=8`, {
    tags: { page: "api" },
    headers,
  });
  if (!check(api, { "api 200": (r) => r.status === 200 })) failures.add(1);
  sleep(think);
}
