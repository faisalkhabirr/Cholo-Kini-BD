# ThreeCart

Mobile-first e-commerce storefront and staff admin portal for an imported-accessories business in Bangladesh. Customers order with Cash on Delivery; staff confirm every order by phone.

**Status:** WP17 local test/load work is complete. The WP18 container build and
Coolify staging stack are implemented locally; the Coolify rollout and staging
verification are next.

## Legacy identifiers (intentional)

The brand is ThreeCart and the domains are `threecartbd.shop` /
`staging.threecartbd.shop`. A few infrastructure identifiers still carry the
old name **on purpose**, because renaming them touches production data or the
only backup path:

| Still named `cholokini…` | Why |
|---|---|
| `/etc/cholokini`, `/opt/cholokini` | Config and scripts the backup timer runs from |
| `cholokini-backup.service` / `.timer` | The unit that protects the database |
| `cholokini-backups` R2 bucket | Holds every encrypted dump |
| `cholokini_backup` PostgreSQL role | Owns the backup grants |
| `cholokini-trigger-deploy`, `/var/log/cholokini-deploy.log` | CI deploy path and its log |

These are display-neutral: no customer or staff screen shows them. Rename them
only in a planned maintenance window with a fresh restore drill, never as part
of a brand change. Names that were never created (the production bucket and
database) use the new name from day one: `threecart-images`, `threecart_app`,
`threecart`.

## Stack

- Next.js 15 (App Router), React 19, TypeScript strict
- Tailwind CSS v4
- PostgreSQL 16 + Drizzle ORM / drizzle-kit
- pg-boss for jobs (from WP12)
- SSE + PostgreSQL `LISTEN/NOTIFY` for admin real-time (from WP9)
- Cloudflare R2 + sharp for images (from WP3)
- Staff-only DB sessions, argon2id, TOTP 2FA (from WP2)

## Prerequisites

- Node.js 24 (`nvm use`)
- pnpm (`corepack enable` or the installed pnpm)
- Docker Desktop with WSL integration enabled (this repo runs PostgreSQL in Docker)

## Local setup

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm dev
```

Open:

- Storefront: http://localhost:3000
- Health: http://localhost:3000/api/health

The health endpoint returns `200` with `{ "status": "ok", "db": "ok" }` only when PostgreSQL responds. It never exposes credentials or database details.

## Staging deployment

The deployment stack is `docker-compose.coolify.yml`: `web`, `worker`, and a
one-shot `migrate` service. It deliberately does not start PostgreSQL; Coolify
provides the internal database. `web` and `worker` start only after migrations
succeed.

Local development continues to use `docker-compose.yml`. The full Coolify,
environment, migration, noindex, smoke-test, and rollback runbook is in
`docs/16-production-guide.md`.

## Commands

```bash
pnpm dev                # local dev server
pnpm build              # production build
pnpm start              # production server from the build
pnpm lint               # ESLint
pnpm typecheck          # tsc --noEmit
pnpm test               # unit + integration tests (integration skipped by default)
pnpm test:integration   # requires PostgreSQL + RUN_INTEGRATION=1
pnpm db:ping            # one-off PostgreSQL connectivity check
pnpm smoke              # requires a running server on :3000
pnpm db:generate        # create a SQL migration from schema changes
pnpm db:migrate         # apply migrations
pnpm db:seed            # seed geo, delivery rates, settings (idempotent)
pnpm db:seed:demo       # seed the 20-product demo catalogue (staging/dev only)
pnpm db:seed:geo        # regenerate geo.json from bangladesh-geo-data
pnpm create:owner       # one-time Owner creation; requires OWNER_EMAIL/OWNER_PASSWORD
pnpm worker             # pg-boss worker: expiry, deadline alerts, reconciliation
pnpm inventory:reconcile # one-off ledger-vs-projection check; exits 1 on drift
```

## Health check

```bash
curl -i http://localhost:3000/api/health
```

Expected:

```json
{
  "status": "ok",
  "db": "ok",
  "version": "0.1.0",
  "uptimeSeconds": 0,
  "time": "2026-11-25T00:14:51.126Z",
  "latencyMs": 19
}
```

## Repository layout

```text
src/app/          Next.js routes, layouts, API handlers
src/db/           Drizzle client, schema/, seed, and seed data
src/lib/          Environment and shared server utilities
src/modules/      Domain services (WP2+; business logic lives in service.ts)
tests/            Unit and integration tests
scripts/          Operational scripts
docs/             Plan and runbooks
```

## Documentation

- `plan.md` — master plan summary
- `docs/README.md` — documentation index and status
- `docs/01-overview.md` through `docs/12-costs.md` — detailed plan
- `docs/13-roadmap.md` — WP0–WP21 roadmap, purchase timing, and gates
- `docs/14-qa-launch-risks.md` — QA, launch, maintenance, risk register
- `docs/15-structure-agents.md` — structure and AI workflow
- `AGENTS.md` — binding rules for every coding session

## Security notes

- `.env` is gitignored. Never commit real secrets.
- Never expose PostgreSQL port `5432` publicly. The local Compose file binds it to `127.0.0.1` only.
- The local database password in `.env.example` is development-only. Production secrets live in Coolify, never in git.
- No customer accounts. No stock numbers are exposed to customers.

## WP16 acceptance

- [x] PDP first-load JS reduced from ~167 kB to **150 kB** by lazy-loading the lightbox
- [x] Home 121 kB, checkout 159 kB, shared 103 kB; all under 170 kB
- [x] Banners/categories/brands/product data cached (60s/300s) behind dynamic CSP pages
- [x] First four listing images use priority; PDP first image remains priority
- [x] No web font downloads; system font stacks retained
- [x] Storefront/admin skip links; visible focus ring
- [x] Focus trap in cart drawer and admin transition dialog
- [x] Reduced-motion CSS; hero autoplay disabled and pause/play control added
- [x] Local warm TTFB: home 20–60 ms, PDP 10–24 ms, shop 16–20 ms
- [x] **184 tests** pass (111 unit + 73 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass

> LCP/CLS/INP, Lighthouse, axe, screen-reader, and real 360/390 px checks were **not measured** without a browser. Dynamic rendering remains after WP15's nonce CSP; data caching reduces DB load but not page render cost. Load testing is WP17.

## WP15 acceptance

- [x] CSP with per-request nonce; scripts nonce-matched in production HTML
- [x] HSTS, nosniff, frame denial, Referrer-Policy, Permissions-Policy, COOP
- [x] `X-Powered-By` disabled; sensitive routes get `X-Robots-Tag: noindex`
- [x] CSRF requires same-origin `Origin` or `Sec-Fetch-Site` on every cookie-auth mutation
- [x] Login, 2FA verify, invitation accept, quote, search, products, and admin rate limits
- [x] Upload magic-byte/SVG/size/EXIF tests retained and passing
- [x] Local PostgreSQL bound to `127.0.0.1:5432`
- [x] No hardcoded secrets found; `.env` ignored
- [x] Dependency audit clean after forcing patched PostCSS via pnpm override
- [x] **181 tests** pass (108 unit + 73 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] Header/nonce smoke: CSP nonce matches HTML; CSRF 403; login 429 on 11th attempt

> Nonce CSP requires dynamic rendering, so storefront pages lost ISR in this WP; WP16 must restore performance with a safe caching/CSP strategy. Browser console CSP violations, ZAP, Cloudflare origin lock, SSH/backups, and production dependency/monitoring checks remain launch tasks.

## WP14 acceptance

- [x] Consent banner with Accept all / Necessary only / Customise; footer privacy choices
- [x] GA4 and Meta Pixel scripts load only after the relevant consent
- [x] Client events: view_item, add_to_cart, begin_checkout, Pixel PageView
- [x] Consent persisted on checkout orders (`analytics_consent`, `marketing_consent`)
- [x] Server Purchase on confirmed via GA4 Measurement Protocol + Meta CAPI
- [x] Deterministic `purchase:{orderId}` event ID for Meta dedupe
- [x] Hashed email/phone/external ID; no raw PII, access key, or address
- [x] Client Purchase on revisited confirmed order uses the same event ID
- [x] First-touch UTM/fbclid cookie (90 days) feeds checkout attribution
- [x] Organization + WebSite/SearchAction JSON-LD; existing metadata/sitemap/robots retained
- [x] **174 tests** pass (101 unit + 73 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] Smoke: consent scripts absent without IDs; order confirmation still works

> Real GA4/Meta delivery was not exercised without measurement IDs and CAPI tokens. No Lead event is sent at placement yet. Server analytics calls are fire-and-forget without queue retries.

## WP13 acceptance

- [x] Reports page with Asia/Dhaka date range, default today, max 90 days
- [x] Cards: created, confirmed, delivered, cancellation rate
- [x] Confirmed pipeline, delivered cash, delivered AOV (full roles)
- [x] Daily created/confirmed/delivered bars + exact daily table
- [x] Top products by qty/revenue; cancellation reasons; low stock
- [x] Owner/Manager full; Moderator order counts only
- [x] CSV export matching the caller’s permitted data; no customer PII
- [x] Reports reconcile with SQL definitions in ADR-0006
- [x] Dhaka boundary test: 00:30 Dhaka belongs to the new day
- [x] **168 tests** pass (95 unit + 73 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] Smoke: reports page 200, API 200, CSV 200 with BOM/CRLF

> Revenue definitions are intentionally visible on the page. Reports are read-only and not audit-logged. No scheduled email/archive export yet.

## WP12 acceptance

- [x] Order and status templates: received, confirmed, shipped, delivered, cancelled, failed, returned
- [x] HTML + plain text, escaped dynamic values, no stock numbers
- [x] Resend adapter + Brevo fallback behind `EmailProvider`
- [x] pg-boss `emails.send` queue every minute, outside request transactions
- [x] Lease claim with `FOR UPDATE SKIP LOCKED`; retry/backoff up to five attempts
- [x] Missing provider/from leaves rows pending and sends nothing (fail closed)
- [x] `email_suppressions`; bounced/complained recipients are not retried
- [x] Signed Resend/Svix webhook with timestamp tolerance
- [x] Admin email log + requeue, Owner/Manager only, audited without PII
- [x] **161 tests** pass (91 unit + 70 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] Worker registers `emails.send` alongside expiry, alerts, reconciliation
- [x] Integration smoke: send once, retry, suppression, requeue, bounce

> Real sends need `EMAIL_FROM` + `RESEND_API_KEY` and/or `BREVO_API_KEY` plus `RESEND_WEBHOOK_SECRET`. Live provider delivery was not exercised without credentials; tests use a mock provider. Brevo bounce webhooks are not implemented yet.

## WP11 acceptance

- [x] Delivery queue grouped by district; confirmed and ready counts + COD totals
- [x] Customer, phone, address, landmark/note, item count, COD, dispatch deadline
- [x] Printable manifest at `/admin/delivery/manifest`
- [x] CSV export for ready/all: UTF-8 BOM, RFC 4180 quoting, formula-injection protection
- [x] Export requires `delivery.export` and writes an audit entry without PII
- [x] Bulk hand-over only for Ready orders, using the existing ready → shipped transition
- [x] Partial bulk results: each order succeeds/fails independently; stock deducts once
- [x] Courier adapter interface stub (`manual`) with no provider SDK
- [x] Worker/Manager/Owner can ship; Moderator is read-only
- [x] **149 tests** pass (84 unit + 65 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] Smoke: delivery page 200, bulk ship partial result, CSV generated, stock deducted

> CSV export includes full customer PII by design and is restricted/audited. Courier integration is manual until a provider adapter is added. Emails are delivered by the WP12 worker once provider keys are configured.

## WP10 acceptance

- [x] Inventory list/search/low-stock filter with on-hand, reserved, available, threshold
- [x] Variant ledger history with order, actor, reason, and deltas
- [x] Delta-only adjustments with reason; positive Worker+, negative Owner/Manager
- [x] Idempotent adjustments; duplicate key returns the existing ledger row
- [x] Negative adjustments cannot push on-hand below reserved
- [x] pg-boss worker: expiry every 5 min, T-12h alerts every 15 min, reconcile daily
- [x] Pending/contacted reservations expire after 72h and release stock
- [x] Confirmed/ready orders expire at `ship_by` and release stock
- [x] T-12h alert marker + SSE `order.alert`, once per deadline
- [x] One-time Manager/Owner 24h deadline extension with reason, note, and audit
- [x] Reconciliation compares ledger sums to inventory projections and reports drift
- [x] Demo seed backfills `initial` ledger rows
- [x] **143 tests** pass (79 unit + 64 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] `pnpm worker` starts and registers all three schedules
- [x] Production smoke: inventory pages 200, +1/−1 adjustments, duplicate 200, reconcile clean

> The worker must run as a separate process (`pnpm worker`). WP12 now delivers queued email when provider keys are configured. Reports and customer edits are later packages. Reconciliation alerts are currently job/CLI logs and fail non-zero; Sentry routing is WP19.

## WP9 acceptance

- [x] Admin shell, dashboard counts, order queue with status tabs/search/pagination
- [x] Order detail: customer, address, items, totals, timeline, notes, source/UTM
- [x] Worker scope enforced in SQL: only Confirmed → Returned orders and PII
- [x] Role-aware action list from the state machine; server is authoritative
- [x] CAS transitions with `STALE_STATUS` and `INVALID_TRANSITION` handling
- [x] Confirm sets `confirmed_at` + `ship_by` and writes a zero-delta `confirm_lock`
- [x] Cancel/expire releases reserved stock; ship deducts on-hand and reserved
- [x] Return sellable restocks; damaged records a no-stock `damage` ledger row
- [x] Every transition writes `order_events` + `audit_log`
- [x] Internal notes with pinning and audit
- [x] SSE with `LISTEN/NOTIFY`, heartbeat, `Last-Event-ID` replay, Worker filtering, reconnect
- [x] Browser print packing slip from the detail page
- [x] **130 tests** pass (76 unit + 54 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass
- [x] Seeded-session smoke: admin page 200, create event, transition event, audit row

> Emails remain queued for WP12. The 72h expiry worker and ship-by extension/alerting are implemented in WP10. Delivery grouping/export, customer edits, resend-email, and reports are later packages. The SSE listener is single-node and replays the latest 100 events after reconnect.

## WP8 acceptance

- [x] `POST /api/v1/checkout/order` with `Idempotency-Key`, RFC 7807 errors, 1 MB body cap
- [x] Server-side price, delivery fee, free-over, and total recomputation
- [x] Conditional reservation per variant (`available >= qty`), ordered by `variant_id`
- [x] Order + items + event + stock ledger + email outbox in one transaction
- [x] Unique idempotency key; retries return the same order and access key
- [x] 50 concurrent last-unit orders → exactly **1** succeeds
- [x] Rollback releases all earlier reservations when any line fails
- [x] E.164 phone storage (`+8801XXXXXXXXX`), DB check constraint satisfied
- [x] Turnstile server verification fails closed; IP burst/hourly and phone hourly limits
- [x] Order number `TC-YYYYMMDD-####` from `order_number_seq` in Asia/Dhaka
- [x] Confirmation page and `GET /api/v1/orders/{orderNumber}?key=` with access-key hash
- [x] No stock numbers in responses; only availability booleans
- [x] **117 tests** pass (72 unit + 45 integration)
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build` pass

> Email outbox rows are queued but **no email is sent until WP12**. The 72h expiry worker is implemented in WP10. The rate limiter is in-process until the documented shared-store scaling trigger.

## WP7 acceptance

- [x] Persistent cart (Zustand + `localStorage`, versioned) with 5-per-item cap
- [x] Cart drawer and `/cart` page: quantity edit, remove, clear, subtotal
- [x] PDP Add to Cart and Buy Now wired; out-of-stock variants disabled
- [x] Checkout form: name, BD phone, optional email, division/district/upazila, area, address, landmark, postcode, note
- [x] Server-validated BD phone normalization and field validation
- [x] Delivery quote API computes server-side prices, district fee, free-over threshold
- [x] Turnstile integration point; order submission intentionally stubbed until WP8
- [x] Loading, empty, error, and disabled states; mobile sticky submit
- [x] 95 tests pass in a fresh CI-like database
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

> WP8 now creates real orders from this UI. Browser-level 360 px and keyboard checks are still manual; Playwright E2E is WP17.

## WP6 acceptance

- [x] Gallery with thumbnails, swipe (Embla), desktop hover zoom, lightbox/pinch zoom
- [x] Variant selector with per-variant price and In/Out boolean
- [x] Availability refresh on mount/focus/60s, no stock numbers
- [x] Dynamic OG image route (`/api/og/product/[slug]`) returning PNG
- [x] Product + Breadcrumb JSON-LD, canonical, Open Graph/Twitter metadata
- [x] Sitemap includes active categories and products
- [x] PDP page returns 200; OG image returns `image/png`; JSON-LD present
- [x] No `on_hand`/`reserved`/numeric `available` leaked in HTML
- [x] 60 tests pass in a fresh CI-like database
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

> Add to Cart / Buy Now are visible but disabled until WP7 wires the cart. LCP and Facebook debugger need the domain and WP16 performance pass.

## WP5 acceptance

- [x] Storefront layout, header, footer, home, shop, category, search, basic PDP
- [x] Hero carousel with Embla; text-only demo banners, image banners later
- [x] Product cards, price ranges, In/Out only (no stock numbers)
- [x] Filters: search, category, brand, price, in-stock; sort; pagination
- [x] Postgres FTS + `pg_trgm` search and suggestions
- [x] Public APIs: products, product detail, availability, categories, banners, suggestions
- [x] Basic metadata, canonical links, noindex search, robots/sitemap
- [x] 20 demo products browsable; page smoke tests returned 200
- [x] 60 tests pass in a fresh CI-like database
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

> LCP has not been measured with Lighthouse yet; that belongs to WP16 performance hardening.

## WP4 acceptance

- [x] Categories: list, create, update, delete (Owner-only, empty categories only)
- [x] Products: list/filter, create draft, update, publish/archive, Owner-only delete
- [x] Variants: create, update price/compare/active, delete with last-variant protection
- [x] Images: upload, reorder, alt text, primary, delete; R2 cleanup via media adapter
- [x] Admin pages: `/admin/products`, `/admin/products/new`, `/admin/products/[id]`, `/admin/categories`
- [x] Audit entries for category/product/variant/image changes
- [x] Validation: unique slug/SKU/options, publish requires active variant + image, compare-at >= price
- [x] 54 tests pass in a fresh CI-like database
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

## WP3 acceptance

- [x] JPEG/PNG/WebP validation, 8 MB limit, minimum/maximum dimensions
- [x] SVG/GIF and magic-byte spoof rejection
- [x] AVIF + WebP variants at 400/800/1600/2400
- [x] EXIF strip, auto-rotation, blurhash
- [x] Immutable R2 keys; delete all variants with the image
- [x] Storage adapter mocked in tests; R2 credentials remain optional until WP4
- [x] 49 tests pass in a fresh CI-like database
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

## WP2 acceptance

- [x] Owner created via CLI with argon2id + TOTP enabled
- [x] Login, lockout after 5 failures, 2FA challenge/verify
- [x] DB sessions, `two_factor_verified` gate, logout/revocation
- [x] Owner-only staff invitations; accept page with QR/recovery codes
- [x] Role permission matrix; last active Owner protected
- [x] Full API flow verified: login → 2FA → `/admin/me` → logout → 401
- [x] 40 tests pass in a fresh CI-like database
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

## WP1 acceptance

- [x] 21 tables, enums, checks, indexes, generated columns
- [x] Initial migration applies to an empty PostgreSQL 16 database
- [x] Seed is idempotent: 8 divisions, 64 districts, 495 upazilas, 64 delivery rates, 15 settings
- [x] Demo catalogue opt-in (`SEED_DEMO=1`): 20 products, 20 variants, 20 inventory rows
- [x] 18 tests pass in a fresh CI-like database
- [x] `pnpm db:generate` reports no pending schema changes
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass

## WP0 acceptance

- [x] Next.js 15 app boots locally
- [x] PostgreSQL 16 starts via Docker Compose
- [x] `/api/health` returns `200` with database `ok`
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass
- [x] CI workflow with PostgreSQL service
- [x] `.env` ignored; `.env.example` documented
- [x] MVP scope limited to the foundation

## Repository

https://github.com/faisalkhabirr/threecart
