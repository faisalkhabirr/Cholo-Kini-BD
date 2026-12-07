# WP18 staging acceptance — 2026-12-05

Staging is live at <https://staging.cholokinibd.shop>. It runs the same
`docker-compose.coolify.yml` stack that production will use, on the ExonHost
BDIX-VPS 4, behind Cloudflare, deployed by Coolify. This record covers what
was proven on that host, what was only proven locally, and what remains open.

## Environment

- ExonHost BDIX-VPS 4: 8 GB RAM, 4 CPU, 150 GB NVMe, 3 TB/month, Dhaka.
- Coolify (Docker Compose build pack), one `web`, one `worker`, a `migrate`
  one-shot, and PostgreSQL 16 on a private network with no published port.
- Next.js 15.5.29, React 19.3.1, Node 24, pnpm.
- Cloudflare proxy in front of the origin. Every check below uses the public
  hostname, which resolves to Cloudflare, not to the VPS.
- `SITE_NOINDEX` on; the staging domain is meant to stay out of search.

## Deployed behaviour

| Check | Command | Result |
|---|---|---|
| Home, shop, category | `curl -sS -o /dev/null -w '%{http_code}'` | `200` each |
| Admin is staff-only | `curl -sSI .../admin` | `307` to `/admin/login` |
| Health | `curl -sS .../api/health` | `{"status":"ok","db":"ok","uptimeSeconds":…}` |
| HTML noindex | response headers | `x-robots-tag: noindex, nofollow` |
| `robots.txt` | `curl -sS .../robots.txt` | `User-Agent: *` / `Disallow: /` |
| Meta noindex | page source | `<meta name="robots" content="noindex, nofollow">` |
| Checkout quote | `POST /api/v1/checkout/quote` | `35000 + 13000 = 48000` minor (৳350 + ৳130 = ৳480), server-computed |
| R2 upload | publish a product with an image | `400.webp`, `800.webp`, `800.avif` all `200`, `content-type: image/webp` |
| PDP image variants | page source | `400.webp` thumbs, `800.webp` main, `2400.webp` zoom; pre-generated on R2, no Next optimizer |
| Public stock | page source and JSON | only `inStock`; no counts |
| PostgreSQL exposure | TCP connect to `144.79.218.147:5432` | filtered; no response |

### Anonymous access probing

No cookie, no token, no key:

| Request | Result |
|---|---|
| `GET /api/v1/admin/events` | `401 application/problem+json` |
| `GET /api/v1/admin/orders` | `401` |
| `GET /api/v1/admin/products` | `401` |
| `POST /api/v1/admin/orders/{id}/transitions` | `403` (origin check) |
| `POST /api/v1/auth/login`, wrong password | `401` |
| `POST /api/v1/checkout/order` without `Idempotency-Key` | `400` validation |
| Repeated checkout probes | `429 rate_limited` |
| `GET /api/v1/products/kitchen-spray/availability` | `{"variants":[{"id":…,"inStock":true}]}` — no counts |

The 403 on a cookie-less mutation is the CSRF origin check firing before auth,
which is the documented order.

The R2 object lives under
`https://pub-41f24e57a9f5474494b05755bc38b5fd.r2.dev/products/<product>/<image>/`.
That `r2.dev` host is acceptable for staging; production is blocked on the
custom CDN domain (see *Open*).

## k6 staging smoke

`BASE_URL=https://staging.cholokinibd.shop PDP_SLUG=baby-nail-trimmer VUS=50
DURATION=3m RAMP=30 k6 run tests/load/browse.js`

| Metric | Result | Budget |
|---|---|---|
| Checks | **762/762 passed** | 0 failures |
| Failed requests | **0.00%** | < 0.5% |
| p95 home / shop / PDP / products API | **74 / 74 / 76 / 23 ms** | < 500 ms |
| Average / max | 45 ms / 270 ms | — |
| Iterations | 163 | — |

This is a smoke, not the Gate 4 load run. Cloudflare overwrites the synthetic
`cf-connecting-ip` header, so all 50 VUs share one rate-limit bucket; that is
why 50 VUs is the ceiling for this environment. The 2,000-VU spike still needs
a catalogue of 1,000 products and 10,000 orders.

## Lighthouse (mobile, simulated throttling)

Before the fixes in `8d63b63`:

| Page | Perf | A11y | Best prac. | SEO | LCP | CLS | TBT | JS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | 99 | 100 | 96 | 58 | 1.96 s | 0.008 | 88 ms | 155 kB |
| `/shop` | 98 | **94** | 96 | 58 | 1.68 s | 0 | 140 ms | 145 kB |
| `/product/kitchen-spray` | 92 | 100 | 96 | 58 | **2.79 s** | 0 | 228 ms | 163 kB |

Three findings, three dispositions:

1. **PDP LCP 2.79 s, over the 2.5 s target.** The gallery image is eager but
   carried no `fetchpriority`. Next 15.5 forwards `fetchPriority` verbatim and
   no longer derives it from `priority`, so `priority` alone only removed the
   `loading="lazy"`. Fixed in `8d63b63` by passing `fetchPriority="high"`
   explicitly in `product-image.tsx`; the regression test in
   `tests/e2e/storefront.spec.ts` reads the lowercased DOM attribute, while the
   streamed HTML serializes it as `fetchPriority="high"` — grep case-insensitively.
2. **`/shop` accessibility 94.** Product cards used `<h3>` with no `<h2>`, and
   the sort `<select>` lost its label on mobile because the visible "Sort"
   span is `hidden` below `sm`. Fixed with a visually hidden `<h2>` and an
   `aria-label`; the axe e2e test now scans `/shop`.
3. **SEO 58 on every page** is the intentional noindex (`is-crawlable` fails).
   **`meta-description` 0** is a Lighthouse/Next streaming-metadata false
   positive: the tag is present in `curl` output and in the rendered DOM. Not
   chased.

After the fixes (`8d63b63`, `a9ef892`). PDP is the median of three runs
(2.77 / 2.69 / 2.69 s); home and shop are single runs:

| Page | Perf | A11y | Best prac. | SEO | LCP | CLS | TBT | JS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | 98 | 100 | 96 | 58 | 1.97 s | 0.008 | 132 ms | 155 kB |
| `/shop` | 99 | 100 | 96 | 69 | 1.71 s | 0 | 84 ms | 145 kB |
| `/product/kitchen-spray` | 95 | 100 | 96 | 58 | **2.69 s** | 0 | 137 ms | 163 kB |

Accessibility is 100 on all three pages and the sort control now has an
accessible name. `/shop` SEO read 69 on this run instead of 58 because the
streamed `meta-description` happened to be captured; it varies between runs on
every page, and the intentional noindex is the dominant deduction either way.

The PDP LCP target is **not proven**. The element is the gallery image
(`div.h-full > button.block > img.h-full`, `fetchpriority="high"`), and the
fixes did what they were meant to do: observed subparts are TTFB 83–99 ms,
resource load delay 9–10 ms, load duration 247–254 ms, render delay 13–31 ms,
for an observed LCP of 368–386 ms. Lighthouse's *simulated* number stays at
2.69 s because mobile Slow 4G adds ~630 ms of simulated TTFB before any byte
arrives, and the 58 kB image then shares the simulated 1.6 Mbps link with
163 kB of JavaScript.

`a9ef892` added a preconnect to the image origin, which cut the observed load
duration from 266 ms to ~250 ms and the median simulated LCP from 2.75 s to
2.69 s — real but small. Closing the remaining lab gap means moving bytes off
the critical path (smaller JS, AVIF), not another hint. That is deliberately
not done here: the staging image host is `r2.dev` over HTTP/1.1, production
serves the same objects from `cdn.cholokinibd.shop` through Cloudflare, and the
actual acceptance metric is p75 **field** LCP. It will be measured with RUM in
WP20; the staging lab record is what it is.

## Deploy pipeline

`deploy-staging` in `.github/workflows/ci.yml` runs only after `ci` passes:
lint, typecheck, migrations against PostgreSQL 16, seeds, unit tests, build.
It calls Coolify's `POST /api/v1/deploy` with a deploy-scoped Bearer token and
then waits for `/api/health` to report a **lower** `uptimeSeconds` than before
the call. A 200 alone is not accepted as proof, because Coolify keeps the old
container serving while it builds.

The first attempt (run `47467313805`) failed at this step: the job sent a bare
`GET` without a token, which Coolify rejects. `1b15c7c` adds the Bearer
credential, prints Coolify's response, and maps 401/403/404 to the setting
that fixes each.

When `COOLIFY_API_TOKEN` is unset the step exits **0** with a warning rather
than failing, because a missing deploy credential must not mark the test gate
red. A green run therefore does not prove a deploy happened: read step 4
(*Wait for a fresh staging process*). With the token present, run `47473271569`
reached step 4 and deployed `a65e926`; `a9ef892` followed the same path.

Verified on the deployed process: `fetchPriority="high"` on the gallery image,
`<h2 class="sr-only">Products</h2>` and `aria-label="Sort products"` on
`/shop`, and `rel="preconnect"` to the R2 origin in `<head>`.

### Rollback rehearsal

Performed on the staging app through Coolify's **Rollback** tab, which lists
the commit-tagged Compose images. Both directions reused a retained image
instead of rebuilding from source:

| Step | Image | Verified |
|---|---|---|
| Roll back | `a65e926` | fresh process at 04:35:19 UTC; `rel="preconnect"` gone; `fetchPriority` and the `/shop` fixes still present; health `ok`, pages `200` |
| Roll forward | `a9ef892` (`staging-wp18-baseline`) | fresh process at 04:38:50 UTC; preconnect back; health `ok`, pages `200` |

Each direction produced a healthy process in roughly two minutes; a full
image rebuild on this host takes 5–8 minutes, so this is consistent with the
image-reuse path the Rollback page advertises. The default
`docker_images_to_keep=2` is enough to retain the current and previous build.

This is the property Gate 2 needs: recovery does not depend on CI being green
or on a new build succeeding. The Git-revert path (revert the bad commit,
push, wait for the `deploy-staging` uptime check) remains the fallback when the
image is gone.

## Open

| Item | Why it is open |
|---|---|
| Admin browser checks: second variant image, reorder, set primary, alt text | Needs an Owner/Manager session with TOTP |
| SSE: `/api/v1/admin/events` stays open, heartbeats, reconnects with `Last-Event-ID` | Same |
| COD order → `/admin/emails` shows `sent` | Needs Resend on staging and a real inbox |
| 2,000-VU spike, 1,000 products / 10,000 orders | Staging catalogue is 8 products |
| Sentry DSN and UptimeRobot monitors | WP19 owner-side; the real R2 restore drill passed in 9 s on 2026-12-08 (`docs/ops/backups.md`) |
| Real-device screen reader | Hardware |
| `cdn.cholokinibd.shop` | Must be active before the first **production** upload, because `base_url` is frozen into `product_images` at upload time |

Resolved 2026-12-07:

- **Origin lock.** The origin is no longer reachable by IP. `DOCKER-USER` now
  allows only Cloudflare ranges to 80/443 and drops all other inbound traffic
  to 80/443/8000/8080/6001/6002. A direct `curl` to `https://144.79.218.147/`
  with the staging `Host` header times out, while the self-test through
  `127.0.0.1` returns `200`.
- **Worker restart.** `docker restart` stopped the worker cleanly with
  `SIGTERM` and it came back in under 10 s; the restart policy is
  `unless-stopped`.
- **Schedules.** `pgboss.schedule` holds all four: `emails.send` every minute,
  `orders.expire-due` every 5 minutes, `orders.ship-deadline-alerts` every 15
  minutes, and `inventory.reconcile` at 20:00 UTC (02:00 Asia/Dhaka).
- **TLS.** Staging certificate is valid until 2027-03-07.
- **CI deploy path.** The direct Coolify webhook from GitHub timed out after
  the origin lock (`curl` exit 28). The `deploy-staging` job now connects over
  SSH with a key restricted to one forced command; the Coolify token arrives on
  stdin. The next run deployed successfully and `uptimeSeconds` reset, proving
  the new container. See `docs/16-production-guide.md`.

## Follow-ups filed

- `tests/load/spike.js` used to send a hardcoded checkout `variantId` that no
  seed created; it now reads one from `GET /api/v1/products/<slug>` and caches
  it per VU. `VARIANT_ID` still pins a specific variant.
- `pnpm test:e2e` used to exit non-zero after a green run because the fixture
  teardown deleted a category still referenced by a manually created product;
  fixed in `3fba3e1`.
- The media pipeline generates AVIF variants (`800.avif` is 32.7 kB against
  57.7 kB for `800.webp`) but `imageUrl()` only references `.webp` and
  `ProductImage` is `unoptimized`, so no browser ever downloads AVIF.
  A `<picture>` with an AVIF source and a WebP fallback is the next real LCP
  lever; it is left for WP20 because on its own it does not close the 2.69 s
  lab gap and it touches every image call site.
