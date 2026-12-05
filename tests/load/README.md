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

Both scripts visit `/product/${PDP_SLUG}`. The slug is not hardcoded because the
catalogue differs per environment. It defaults to `baby-nail-trimmer`, which
exists in the local seed and on staging. Override it with any published product:

```bash
PDP_SLUG=prestige-kettle k6 run tests/load/browse.js
```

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

## Staging smoke (WP18)

Staging is a single Node process on 4 vCPU. It is for correctness and
reachability, not capacity proof. Use a small run:

```bash
BASE_URL=https://staging.cholokinibd.shop \
PDP_SLUG=baby-nail-trimmer \
VUS=50 DURATION=3m RAMP=30 \
k6 run tests/load/browse.js
```

Rules for staging:

- **Do not** run the `browse.js` defaults (500 VUs) or `spike.js` (2,000 VUs) on
  staging. Those belong to Gate 4 / production readiness, on hardware sized for
  it.
- Cloudflare overwrites the synthetic `cf-connecting-ip` header, so every VU
  shares one rate-limit bucket. The products API allows 120 requests/min; 50 VUs
  is safe, 100+ can produce `429`s that are not origin failures.
- Staging has a small catalogue (under 10 products), so this is an
  infrastructure smoke, not a capacity result.
- Staging images are served from the R2 `r2.dev` development URL, which is
  rate-limited by Cloudflare. Occasional image throttling during a run is a
  staging artifact, not an application bug.

## Known limitation in `spike.js`

The checkout-quote scenario sends a fixed `variantId`
(`76aab237-a5a7-4f3a-9077-59290a546720`), which is not created by the seeded
fixtures. Before running `spike.js` against any environment, replace it with an
active variant ID from that database (or make it an env var). `browse.js` has no
such dependency and is the script used for the WP18 staging smoke.
