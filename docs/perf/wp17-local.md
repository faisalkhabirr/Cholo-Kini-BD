# WP17 local verification — 2026-11-26

Local-only results. They are evidence that the suites and load scripts work,
not proof of the 4-CPU VPS capacity. Gate 4 still requires the same load run on
staging with at least 1,000 products and 10,000 orders.

## Environment

- WSL2 Linux, 16 logical CPUs, 15.4 GiB RAM, Node 24.21.0.
- Next.js 15.5.29 production build, PostgreSQL 16 in Docker.
- Playwright 1.65.1 / Chromium 1255, `@axe-core/playwright` 4.14.1.
- k6 v2.4.0; Lighthouse 13.6.0 (mobile defaults, local throttling).
- Load runs used the optional `WEB_CONCURRENCY=8 pnpm start:cluster` to use the
  local cores. Production remains one `pnpm start` process per container.

## Suites

| Check | Result |
|---|---|
| `pnpm lint` | pass |
| `pnpm typecheck` | pass |
| `pnpm test` | 111 passed, 73 skipped |
| `pnpm test:integration` | 73 passed |
| `pnpm build` | pass; home 121 kB, PDP 150 kB, checkout 159 kB, shared 103 kB first-load JS |
| `pnpm test:e2e` | 9 passed in 3.9 min |
| axe (home, PDP, cart, checkout, admin login, admin orders) | 0 serious/critical |
| 360 px home/PDP/cart/checkout | no horizontal overflow |
| RBAC / CSRF / anonymous matrix | pass (Worker pending 404, moderator cancel 403, anonymous 401, cross-origin 403) |
| COD purchase → confirm → ready → shipped → delivered | pass; inventory 999 |
| Cancel with reason; failed → returned → sellable | pass |
| 50 concurrent orders for one last unit | exactly 1 success, 49 × 409; stock 1/1/0; one order and one reserve ledger row |

The E2E web server uses a dev-only Turnstile test bypass. It is gated by
`NODE_ENV !== "production"` and the literal `e2e-test-token`; see
`tests/e2e/README.md`.

## Lighthouse (local production server)

Home, median of three runs:

| Metric | Result |
|---|---|
| Performance | 0.96 |
| LCP | 2.4 s |
| CLS | 0 |
| TBT | 160 ms |
| Accessibility | 1.00 |
| Best practices | 0.96 |
| Total page weight | 193 KiB |

PDP, single run:

| Metric | Result |
|---|---|
| Performance | 0.96 |
| LCP | 2.4 s |
| CLS | 0 |
| TBT | 160 ms |
| Accessibility | 1.00 |
| Total page weight | 184 KiB |

Lighthouse reports SEO 0.91 because its `meta-description` audit reads the
streamed `<head>` before Next.js 15 flushes metadata. The description is present
in the HTML (and Bingbot receives it in `<head>`); this is a tooling false
positive, not a missing tag.

## k6

### 500 VUs browse — 10 minutes

`VUS=500 RAMP=30 DURATION=600s k6 run tests/load/browse.js`

- 21,610 checks, 100% success, 0 HTTP failures.
- Overall p95 20 ms; home 21.8 ms, shop 21.1 ms, PDP 18.0 ms, products API 12.4 ms.
- 32 req/s, 5,198 iterations, one 3.69 s outlier.

### 2,000 VUs spike — 13 minutes plus recovery

`k6 run tests/load/spike.js`

- 2,000 VUs: 2 min ramp, 10 min hold, 1 min ramp-down.
- 94,218 checks, 100% success; 0 server errors, 0 custom failures.
- Overall p95 21 ms, max 5.56 s (a single outlier), 116.2 req/s.
- 5-VU checkout quote scenario returned 200 throughout its 30 s run.
- 1-VU recovery scenario after ramp-down returned 200 for home and PDP.

The scripts give every VU a stable synthetic `cf-connecting-ip`, so the per-IP
rate limiter sees 2,000 separate shoppers, and every VU sleeps 10–20 s between
page views. This models concurrent browsing, not a 2,000-request-per-second
flood.

## Not verified locally

- R2 upload, AVIF/WebP variants, and CDN smoke tests: R2 credentials are not
  available.
- Staging/VPS capacity, Cloudflare origin lock, Sentry/UptimeRobot, and backup
  restore: VPS and production domain are not purchased yet.
- Real-device screen reader and UAT sign-off.
