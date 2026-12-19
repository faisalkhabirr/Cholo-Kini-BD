# 13. Roadmap, purchase timing, and quality gates

**Status (updated 2026-12-19):** ThreeCart cutover completed 2026-12-13 —
production is live at `https://threecartbd.shop` and staging at
`https://staging.threecartbd.shop`, both deployed by Coolify with nightly
encrypted R2 backups and a passed production restore drill
(`docs/ops/threecart-migration.md`, `docs/ops/backups.md`). For incidents start
at `docs/ops/recovery-map.md`. Owner-side open items: UptimeRobot monitors,
two offline copies of the age private key, verified record of production
secrets, and the WP20 UAT sign-off. Historical WP notes remain in §7 and the
linked perf/ops docs.
**Working brand:** ThreeCart.
**Domain:** `threecartbd.shop` (verify availability, renewal price, and company ownership before buying).
**Hosting:** ExonHost BDIX-VPS 4 — 8 GB RAM / 4 CPU / 150 GB NVMe / 3 TB — ৳2,800/month, monthly billing. **No remote backup**; R2 backups are mandatory.
**Database host:** PostgreSQL on the VPS. No managed database at launch.

## 1. Purchase timing

| Item | Buy / create | When | Why |
|---|---|---|---|
| Domain | `threecartbd.shop` | Any time before WP18; earlier only to protect the brand | Needed for public staging, SSL, email, and Meta verification; not needed to build locally |
| Free accounts | Cloudflare, GitHub, R2, Resend, Sentry, UptimeRobot | Now | Free; needed before WP18 |
| VPS | ExonHost BDIX-VPS 4 | **Before WP18 staging deploy** | No need to pay while building locally; monthly, non-refundable |
| Separate R2 backup bucket | R2 | WP19 | Offsite database backups |
| Resend Pro | Resend | Only if >3,000 emails/month or >100/day | Free tier is enough at launch |
| Sentry Team | Sentry | Only if >5,000 errors/month or retention needed | Free tier is enough at launch |
| SSLCommerz/bKash, courier API, SMS | Providers | After ≥100 delivered orders | Validate COD operations first |
| Second VPS / managed Postgres / Redis | Providers | Only when a scaling trigger is hit | Avoid premature cost and complexity |

**Do not buy:** cPanel, annual VPS prepay, managed Redis, Meilisearch, a second VPS, an SMS package, or a payment gateway at launch.

## 2. Phases

| Phase | WPs | Outcome | Gate |
|---|---|---|---|
| 0. Foundation | WP0–WP2 | Local app, Postgres, health, schema, auth | WP0 health + CI; role matrix |
| 1. Catalogue | WP3–WP6 | Staff can add products; customers can browse | Product CRUD + PDP + search |
| 2. Commerce | WP7–WP9 | Customer can order; staff can confirm | 50 concurrent last-unit → 1 order |
| 3. Operations | WP10–WP12 | Inventory, delivery, email | Ledger reconciles; email sends |
| 4. Growth | WP13–WP16 | Reports, SEO/Meta, security, performance | Meta events + security checklist |
| 5. Proof | WP17–WP19 | Tests, staging, backups | Load test + restore drill |
| 6. Launch | WP20–WP21 | UAT, production, soft launch | Go/no-go checklist |

## 3. Work packages

| WP | Goal | Key tasks | Deliverables | Acceptance criteria | Days |
|---|---|---|---|---|---:|
| **WP0** | Foundation + health | Next.js 15, TS strict, Tailwind v4, Drizzle config, Docker Postgres 16, `/api/health`, Zod env, CI, docs guardrails | Bootable app, health check, CI | Health 200 with DB ok; lint/typecheck/test/build pass | 3 |
| **WP1** | Schema + migrations — **done locally** | Full Drizzle schema, enums, CHECKs, indexes, `orders`, `order_items`, `order_events`, `audit_log`, `inventory`, `stock_ledger`, `email_outbox`, geo/settings; seed; ER diagram | Migrations + seed | `drizzle-kit generate/migrate` works; constraints reject bad stock; seed idempotent | 4 |
| **WP2** | Auth/RBAC/2FA — **done locally** | DB sessions, argon2id, TOTP, invitations, owner/manager/moderator/worker, last-owner protection, audit, HttpOnly cookie | Staff login and permission tests | Role matrix; 2FA; revoke sessions; lockout | 5 |
| **WP3** | Media pipeline — **done locally** | R2, sharp → AVIF/WebP 400/800/1600/2400, EXIF strip, upload validation, CDN URLs | Upload pipeline | Magic-byte/size tests; no SVG; variants correct | 3 |
| **WP4** | Catalogue admin — **done locally** | Categories, products, variants, images, publish/archive, SEO, preview | Admin catalogue | Create/publish product with 3 variants/5 images; audit | 5 |
| **WP5** | Storefront home/PLP/search — **done locally** | Hero, categories, featured/new, filters, sort, pagination, Postgres FTS + trigram | Storefront listing | 20 products browsable; filters/search; LCP <2.5 s | 5 |
| **WP6** | PDP/gallery/SEO — **done locally** | Gallery/zoom/swipe, variants, availability boolean, Buy Now/Add to Cart, JSON-LD, OG | PDP | No stock numbers; gallery works; Facebook preview | 4 |
| **WP7** | Cart + checkout UI — **done locally** | Cart store, drawer/page, qty limits, BD address, delivery quote, Turnstile point, review | Checkout UI | Persists; validation; 360 px | 4 |
| **WP8** | Checkout API + inventory — **done locally** | Atomic reserve, idempotency, server-side price/fee, order + items + events + ledger + outbox, RFC 7807 | Order creation | 50 concurrent/1 unit → 1 order; duplicate → same; rollback | 6 |
| **WP9** | Admin orders + state machine + SSE — **done locally** | Orders list/detail, CAS transitions, notes, events/audit, SSE + LISTEN/NOTIFY, packing slip | Confirmation workflow | Legal/illegal transitions; SSE reconnect; conflict | 6 |
| **WP10** | Inventory + 72h expiry — **done locally** | On-hand/reserved/available, restock/adjust, ledger, pg-boss expiry, confirmed `ship_by`, extension, reconciliation | Inventory admin | Permissions; ledger reconciles; expiry releases | 4 |
| **WP11** | Delivery + CSV + courier stub — **done locally** | Delivery list, CSV, manifest, bulk ship, adapter interface | Delivery operations | CSV opens in Excel; COD amounts; PII safe | 3 |
| **WP12** | Email + pg-boss — **done locally** | Templates, queue, retries, Resend, bounce webhook, email log | Transactional email | Confirmed/shipped emails; retries; no duplicates | 4 |
| **WP13** | Reports — **done locally** | Orders/day, confirmed vs delivered revenue, top products, low stock, cancellations | Reports page | Reconciles with SQL; Asia/Dhaka; roles | 3 |
| **WP14** | SEO/analytics/Meta — **done locally** | Sitemap/robots, GA4, Pixel + CAPI, consent, UTM, Purchase on Confirmed | Analytics wiring | Events in debugger; dedupe; no PII | 3 |
| **WP15** | Security hardening — **done locally** | CSP/headers, rate limits, Turnstile, upload hardening, RBAC/IDOR, secrets, origin lock | Security checklist | No critical/high; checklist passes | 3 |
| **WP16** | Performance/a11y — **done locally** | LCP/CLS/JS ≤170 KB, images, fonts, axe, keyboard, reduced motion | Perf report | Targets met; axe no critical | 3 |
| **WP17** | Tests + load — **done locally** | Unit, integration, Playwright, k6, backup script test | Test suite | Critical coverage; 2k spike; no oversell | 5 |
| **WP18** | Staging deploy — **live** | VPS, Ubuntu 24.04, SSH/UFW/swap, Coolify, Postgres internal, Cloudflare DNS/SSL, CI/CD | Staging | Deploy/rollback; staging noindex | 5 |
| **WP19** | Backups + monitoring — **backups live, monitoring pending** | Separate R2 bucket, `pg_dump` + age + rclone, systemd timer, restore drill, Sentry, UptimeRobot | Backup runbook | Restore <2 h; RPO 24 h; alerts | 3 |
| **WP20** | UAT + fixes | 20 orders across states, product/publish, restock, CSV, staff training | UAT sign-off | Staff operate without developer | 4 |
| **WP21** | Production + soft launch | Production deploy, smoke, one real order, small FB audience, hypercare | Live site | Go/no-go checklist; 48 h hypercare | 4 |

**Total:** ~80 focused days. At 20–25 h/week, plan for 16–24 calendar weeks, including learning and buffer.

**WP17 local status (2026-11-26):** 111 unit and 73 integration tests pass; 9 Playwright flows pass (axe serious/critical = 0, 360 px overflow = 0, RBAC/CSRF matrix pass, COD purchase and cancel/return pass); 50 concurrent last-unit orders produce exactly one order. k6 500 VUs p95 20 ms and the 2,000-VU spike (10-minute hold) produced 0 5xx with checkout quote and recovery 200 on the 16-core local host using 8 workers. R2 smoke, staging/VPS capacity, and backup restore remain open. Details: `docs/perf/wp17-local.md`.

**WP18 staging status (2026-12-05):** Live at `https://staging.threecartbd.shop` on Coolify, deployed by the `deploy-staging` job after the CI gate passes. Verified there: noindex at all three layers, `/admin` redirect, server-computed checkout quote, R2 upload with AVIF/WebP variants, no public stock counts, PostgreSQL unreachable from the internet, anonymous admin endpoints 401. k6 50-VU smoke: 762/762 checks, 0 failures, p95 74–76 ms on pages. Lighthouse mobile after the LCP/a11y fixes: home 98 / shop 99 / PDP 95 performance, accessibility 100 on all three; PDP LCP 2.69 s lab (observed 0.37–0.39 s), still above the 2.5 s lab proxy — field p75 needs RUM in WP20. Rollback rehearsal passed through Coolify's image rollback: `a65e926` (preconnect gone, healthy) then `a9ef892` (restored), each in about two minutes without a rebuild. Open: admin browser checks, SSE, Resend delivery, 2,000-VU spike; worker restart and the four schedules were verified on 2026-12-07. Every deploy now runs `scripts/verify-deployment.sh` after the freshness check (pages, headers, noindex, admin gate, order-detail PATCH, product API, and stock-leak checks). Details: `docs/perf/wp18-staging.md`.

**WP19 status (2026-12-08):** backups are live on the staging VPS. The private `cholokini-backups` R2 bucket exists with a bucket-scoped Object Read & Write token; `/etc/cholokini/rclone.conf` and `backup.env` are root `0600`; the healthchecks.io ping is configured; `cholokini-backup.timer` is enabled. The first real upload passed the size check and heartbeat, a restore **from R2** passed in **9 s** (1.4 MB encrypted; 6 migrations, 8 products, 7 ledger rows, 1 user, 20 MB) on 2026-12-08, and the first unattended timer run passed in 7 s at `20:34Z`. Earlier objects (before `20:07Z` on 2026-12-07) used an age recipient whose private key was not retained and are unrestorable; the usable key is `age1wua…`, currently only at `~/.config/cholokini/age.key`, so it still needs offline copies. Remaining: Sentry DSN, UptimeRobot monitors, and a first production backup after cutover. Sentry is wired server-side (ADR-0011) and reports `"sentry":"disabled"` until `SENTRY_DSN` is set. Details: `docs/ops/backups.md` and `docs/ops/monitoring.md`.

**WP20 status (2026-12-07):** UAT pack at `docs/uat/wp20-uat.md` — 20 orders across every live state, explicit stock deltas, role/mobile/report/email checks, and a sign-off block. The pack exposed one functional gap and it is now closed: staff can correct a customer's name, phone, email, and address before shipping through `PATCH /api/v1/admin/orders/{id}` and the order detail form. The delivery fee is recomputed from the new district server-side, the change uses the order version as a compare-and-swap, and it writes `order_events` plus `audit_log`. Shipped orders are read-only. Covered by four integration tests, a schema unit test, and a Playwright flow that corrects the phone as Moderator and reads it back through the admin API. Remaining: the UAT run itself needs the Owner account and staff.

**WP21 status (2026-12-07):** launch runbook written at `docs/ops/launch-runbook.md` — prerequisites, production env delta, database roles and first-run seed, Cloudflare settings, the cutover sequence, rollback triggers, the go/no-go table, and the 14-day hypercare schedule. The storefront now ships privacy, terms, returns, shipping, and contact pages from `src/lib/policies.ts`, linked in the footer, the sitemap, and the post-deploy verifier; the wording needs owner review before launch. Not started: there is no production Coolify app, database, or domain cutover. Every prerequisite needs a dashboard or credential held by the owner.

## 4. Hard gates

### Gate 1 — Foundation

- `pnpm dev` serves `/` and `/api/health`.
- Health returns `200` with DB `ok`.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass.
- CI workflow is valid.
- **Then** buy the VPS.

### Gate 2 — Staging and backups

- Staging deploys through CI, not by hand.
- PostgreSQL is not publicly exposed.
- Cloudflare SSL is Full (strict).
- Backup restore into a scratch DB completes in under 2 hours.
- Rollback rehearsal succeeds.

### Gate 3 — Commerce correctness

- 50 concurrent buyers for one unit → exactly one order.
- Duplicate idempotency key → same order.
- Out-of-stock rollback leaves no partial order.
- Every illegal status transition returns 409 and changes nothing.
- No public response contains `on_hand`, `reserved`, `available`, or “only N left.”

### Gate 4 — Production readiness

- Security checklist passes.
- LCP ≤2.5 s, CLS ≤0.1, initial JS ≤170 KB.
- Load test: 2,000 VUs with p95 within budget.
- Backup restore repeated successfully.
- Sentry/UptimeRobot alerts reach a monitored channel.

### Gate 5 — UAT

- Staff run 20 orders across all states.
- Staff create/publish a product, restock, export CSV, invite a user.
- Written sign-off that they can operate without the developer.

### Gate 6 — Launch

- One real COD order end-to-end.
- Soft launch to a small Facebook audience.
- Pending queue monitored; rollback image ready.

## 5. The inventory rule (binding)

`available = on_hand - reserved`.

- **Placed:** `reserved += qty`.
- **Confirmed:** reservation is locked; no on-hand change. Set `ship_by = confirmed_at + 72h`.
- **Shipped:** `on_hand -= qty`, `reserved -= qty`.
- **Cancelled/expired before shipping:** `reserved -= qty`.
- **Delivered:** no stock change.
- **Returned sellable:** `on_hand += qty`.
- **Failed delivery:** stock stays deducted until returned.

At `ship_by`, a confirmed or ready order that has not shipped moves to `expired` with reason `SHIP_DEADLINE_EXCEEDED` and releases the reservation. The manager gets a T-12 h alert and may extend once by 24 h with a written reason, audited.

Every stock change writes an append-only `stock_ledger` row. The `inventory` row is the current projection. Nightly reconciliation compares them.

## 6. Cache policy

- Cache static assets and images aggressively at Cloudflare.
- Bypass `/admin`, `/api`, `/checkout`, `/order`, `/cart`.
- HTML is not edge-cached by default; Next.js caches it at the origin with tags.
- Product availability is always fetched fresh as a boolean (`no-store`).
- If HTML is ever edge-cached for a viral spike, it must be a short TTL with an explicit purge plan and an ADR.

## 7. WP0 status

WP0 is implemented and locally verified:

- Next.js 15.5.29, React 19.3.1, TypeScript 5.9.3.
- Tailwind 4.3.5.
- PostgreSQL 16 via Docker Compose.
- Drizzle schema, initial migration, and idempotent seed (WP1).
- `/api/health` with real DB query.
- Unit + integration tests.
- CI with Postgres service.
- `AGENTS.md`, `plan.md`, this roadmap.

The detailed `01`–`12` and `14`–`15` docs are created. WP1–WP16 are implemented locally and passing: schema/migrations/seed, staff auth/2FA/RBAC, media pipeline, catalogue admin, storefront listing/search, PDP/gallery/SEO, cart/checkout UI, transactional COD order creation with atomic inventory reservation, the admin order workflow with state-machine transitions and SSE, inventory operations with pg-boss expiry/alerts/reconciliation, delivery operations with CSV and bulk shipping, transactional email delivery with retries/suppression/webhooks, role-aware operational reports, consent-gated analytics with server purchase events, local security hardening, and a performance/accessibility pass. The fresh CI-like database passes 184 tests. LCP/CLS/INP/axe/browser checks remain WP17. Remaining: review WP16 output, then approve WP17 (tests, E2E, load).

## 8. Phase 2 documents

After Phase 1 approval:

- `16-production-guide.md` — live account/server/domain/Coolify/Cloudflare/backup runbook.
- `17-purchase-timeline.md` — purchase checklist with status and exact costs.

They are not created in WP0.

## 9. Definition of Done (every WP)

- Acceptance criteria met or honestly reported as not met.
- Typecheck, lint, tests, build pass.
- Permissions, validation, loading, empty, error states handled.
- Mobile 360 px and keyboard checked.
- Audit/ledger entry for material changes.
- Docs/OpenAPI/ADR updated.
- No secrets committed.
- No commit or push without explicit approval.
