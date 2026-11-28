# Load tests

Two k6 scenarios cover the WP17 budget:

| Script | Scenario | Pass criteria |
|---|---|---|
| `browse.js` | 500 VUs browsing for 10 minutes | p95 < 500 ms, failures < 0.5% |
| `spike.js` | ramp to 2,000 VUs, hold 10 min, ramp down | 5xx < 1%, pages recover, checkout quote works |

Each k6 VU sends a distinct synthetic `cf-connecting-ip` so the in-memory
per-IP rate limiter is exercised as 2,000 separate shoppers instead of one
client. Every VU also sleeps 10–20 seconds between page views, which models
real customer browsing rather than a request flood.

```bash
# production build and server (local machine)
pnpm build
pnpm start --port 3200
# optional: use all local cores
# WEB_CONCURRENCY=8 pnpm start:cluster

# in another terminal (install k6 v2.4+ first)
BASE_URL=http://localhost:3200 k6 run tests/load/browse.js
BASE_URL=http://localhost:3200 k6 run tests/load/spike.js
```

Warm the public pages once (`curl`) before a run. A local run measures the dev
machine, not the 4-CPU VPS; the launch gate still requires the same scripts on
staging with at least 1,000 products and 10,000 orders. Last-unit oversell is
covered by `tests/integration/checkout-order.test.ts`, not by these read-only
scenarios.

Record the k6 version, machine specs, and whether each threshold passed in the
WP17 report. Do not describe a local run as proof of VPS capacity.
