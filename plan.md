# Cholo Kini — master plan

**Status:** WP0 and WP1 complete locally; WP2 next.
**Scope:** Public storefront + staff admin portal for an imported-accessories business in Bangladesh. COD orders, phone confirmation, one warehouse, one Singapore/Dhaka VPS.
**Working brand:** Cholo Kini BD.
**Domain:** `cholokinibd.shop` (optional until staging; verify price/renewal and own it in the company name).
**Hosting:** ExonHost BDIX-VPS 4 — 8 GB / 4 CPU / 150 GB / 3 TB — ৳2,800/month, monthly. No remote backup; R2 backup is mandatory.
**Database:** PostgreSQL 16 on the VPS.

---

## 1. Product and scope

Customers arrive from Facebook on mobile, browse imported accessories, and order with Cash on Delivery. Staff call every customer, confirm or cancel, then pack, ship, and reconcile delivery.

**MVP only:**
- Storefront: home, category/listing, search/filter/sort, PDP gallery, cart, guest checkout, order confirmation, tracking by order number + phone.
- Admin: staff login/2FA, order queue, phone confirmation, state machine, inventory, delivery CSV, products/images, reports.
- Platform: COD, Cloudflare, R2 images, Resend email, Sentry, UptimeRobot, backups.

**Not MVP:** customer accounts, online payments, courier APIs, SMS/OTP, reviews, coupons, wishlist, full Bangla UI, multi-warehouse, microservices, Redis, Kubernetes.

---

## 2. Architecture

Modular monolith. One Next.js 15 application, one PostgreSQL database, one worker, one VPS. Business logic lives in `src/modules/<name>/service.ts`; routes compose.

```mermaid
flowchart TB
  C["Customer mobile"] --> CF["Cloudflare<br/>DNS · CDN · WAF · Turnstile"]
  A["Staff admin"] --> CF
  CF --> APP["Next.js 15<br/>RSC + /api/v1"]
  APP --> PG[("PostgreSQL 16")]
  APP --> R2[("Cloudflare R2")]
  R2 --> CDN["Cloudflare image cache"]
  CDN --> C
  APP --> RESEND["Resend"]
  APP --> SENTRY["Sentry"]
  APP --> META["Meta CAPI"]
  WORKER["Worker<br/>pg-boss jobs"] --> PG
  WORKER --> RESEND
```

**Why modular monolith:** one deploy, one transaction for order + stock + ledger + outbox, one CI/CD, low cost, easy AI scoping. Microservices would add distributed transactions and ops burden without a team to run them.

**Real-time admin:** SSE endpoint backed by PostgreSQL `LISTEN/NOTIFY`. One app node at launch; a dedicated LISTEN connection. Polling is a fallback, not the primary.

**Cache:** static assets and images aggressively at Cloudflare; bypass `/admin`, `/api`, `/checkout`, `/order`, `/cart`. HTML is cached by Next.js at origin with tags, not edge-cached by default.

---

## 3. Stack

| Layer | Choice |
|---|---|
| Language | TypeScript strict |
| Framework | Next.js 15 App Router, React 19 |
| Styling | Tailwind CSS v4 |
| Database | PostgreSQL 16 |
| ORM/migrations | Drizzle ORM + drizzle-kit, expand-only migrations |
| Queue | pg-boss |
| Admin real-time | SSE + `LISTEN/NOTIFY` |
| Images | sharp → AVIF/WebP variants → R2 + Cloudflare CDN |
| Auth | Staff-only DB sessions, HttpOnly cookie, argon2id, TOTP 2FA, no JWT |
| Customers | Guest checkout, no accounts |
| Email | Resend (Brevo fallback) |
| Hosting | ExonHost BDIX-VPS 4 + Coolify (Docker) |
| Payments | COD only |
| Monitoring | Sentry + UptimeRobot |
| Analytics | GA4 + Meta Pixel + Conversions API |

---

## 4. Database (WP1, implemented)

Core tables:

- Staff/auth: `users`, `sessions`, `staff_invitations`, `audit_log`.
- Catalogue: `categories`, `products`, `product_variants`, `product_images`.
- Inventory: `inventory`, `stock_ledger`.
- Orders: `orders`, `order_items`, `order_events`, `order_notes`.
- Geo/delivery: `divisions`, `districts`, `upazilas`, `delivery_rates`.
- Ops: `settings`, `email_outbox`.

**Conventions:** UUID primary keys; `timestamptz` UTC; money in integer poisha; `citext` email; native enums; soft delete catalogue; never delete orders/audit.

**Critical constraints:**
- `inventory.reserved <= inventory.on_hand`
- `inventory.on_hand >= 0`, `reserved >= 0`
- `order_items.line_total = unit_price * qty`
- unique `orders.idempotency_key`
- unique outbox dedupe key
- last active owner cannot be removed/demoted

**Order number:** `CK-YYYYMMDD-####` from a sequence. Confirmation uses an unguessable access key, not the order number alone.

---

## 5. API

REST under `/api/v1`, JSON, Zod contracts, RFC 7807 errors (`application/problem+json`).

Public:
- products list/detail/availability, categories, search suggestions, banners
- geo divisions/districts/upazilas, delivery quote
- checkout order, confirmation by access key, tracking by order + phone
- health, dynamic OG image

Admin:
- auth/session, dashboard
- orders list/detail/transition/notes/customer edit/resend/extend/packing slip
- delivery list/export
- product/variant/image/category CRUD
- inventory list/movements/adjust
- reports
- staff/settings/audit/email outbox

Every mutation: session, permission, Zod, rate limit, audit where material, idempotency where money/stock. Admin/checkout responses are `no-store`.

---

## 6. Orders and inventory (the core rule)

`available = on_hand - reserved`.

| Event | on_hand | reserved | available | Ledger |
|---|---:|---:|---:|---|
| Order placed | 0 | +qty | −qty | `RESERVE` |
| Confirmed | 0 | 0 | 0 | `CONFIRM_LOCK` |
| Shipped | −qty | −qty | 0 | `SHIP_DEDUCT` |
| Cancelled/expired before shipping | 0 | −qty | +qty | `RELEASE` |
| Delivered | 0 | 0 | 0 | — |
| Returned sellable | +qty | 0 | +qty | `RETURN_RESTOCK` |
| Failed delivery | 0 | 0 | 0 | — |
| Manual restock | +qty | 0 | +qty | `RESTOCK` |
| Manual adjustment | ±qty | 0 | ±qty | `ADJUSTMENT` |

States: `pending`, `contacted`, `confirmed`, `ready`, `shipped`, `delivered`, `cancelled`, `failed`, `returned`, `expired`.

- **Confirm locks** the reservation; no on-hand deduction.
- Set `ship_by = confirmed_at + 72h`.
- At `ship_by`, if still confirmed/ready and not shipped → `expired`, release reservation. T-12h alert; manager may extend once by 24h, audited.
- Every change writes `order_events` + `audit_log` in the same transaction.
- Compare-and-swap: `UPDATE orders SET status=$new WHERE id=$id AND status=$expected`; zero rows → 409.
- Stock reservation is one conditional `UPDATE` per variant, ordered by ID, inside one transaction. Any failure rolls back all lines.
- Unique idempotency key on checkout; unique ledger keys prevent double-apply.

Customers see only `In Stock` / `Out of Stock`. No numbers, no “only N left.” Public API must never return `on_hand`, `reserved`, or `available`.

---

## 7. Frontend and admin

**Pages:** home, shop, category, product, search, cart, checkout, order confirmation, track, policies, admin login/dashboard/orders/delivery/products/categories/inventory/reports/staff/settings/audit/emails.

**Design:** quiet premium — ink `#0B0B0C`, paper `#FAFAF7`, sand `#EDE8DF`, accent `#B4532A`; Instrument Serif display + Manrope UI later; 4 px spacing; 44 px targets; mobile-first 360 px.

**Gallery:** sharp variants, `next/image` with `sizes`, first image priority, blurhash, desktop zoom, mobile swipe, lightbox with pinch zoom, keyboard accessible.

**Admin:** order detail is the key screen — click-to-call, address, items, timeline, notes, legal next actions, consequences, SSE updates, conflict handling.

**SEO:** metadata, canonical, sitemap/robots, JSON-LD, 1200×630 OG images, Meta domain verification, `facebookexternalhit` allowed, noindex on admin/checkout/order/cart/search/filters.

**Analytics:** `Lead` on order placed; `Purchase` on Confirmed via Pixel + CAPI, deduped; hashed PII; consent.

---

## 8. Security

- Staff-only; invitations; 2FA for owner/manager; argon2id; DB sessions; revocable; `__Host-` cookie in production.
- Server-side RBAC on every admin route; state machine; worker scoped queries; last-owner protection.
- OWASP controls: parameterized Drizzle queries, Zod, sanitized rich text, CSP/nonces, CSRF origin checks, rate limits, Turnstile, upload validation, least privilege, audit, dependency updates.
- Uploads: magic bytes, 8 MB, JPEG/PNG/WebP only, no SVG, sharp re-encode, EXIF strip, random R2 keys, separate CDN domain.
- Secrets in Coolify env, never git. SSH keys only, UFW, Postgres internal-only, encrypted R2 backups.
- PII minimized/masked in logs; no PII in URLs; confirmation access key; retention policy; privacy policy lists processors.
- Phase 2 payments: hosted gateway, signature verification, no card data.

---

## 9. Infrastructure

**Launch:** one ExonHost BDIX-VPS 4 (Dhaka), Ubuntu 24.04, Coolify, Postgres 16 internal, Cloudflare Full (strict), R2 images, Resend, Sentry, UptimeRobot. Monthly billing; no remote backup from provider → nightly encrypted `pg_dump` to a separate R2 bucket, restore drill before launch.

**CI/CD:** GitHub Actions → lint/typecheck/tests/build → image → Coolify deploy. Staging automatic; production manual; migrations separate; backup before migration; rollback rehearsal.

**Environments:** local Docker → staging (separate DB/containers, noindex, Cloudflare Access) → production. No production PII in staging.

**Scaling triggers:** CPU >70% sustained or RAM >80% → 16 GB VPS; DB >10–20 GB or PITR → managed Postgres; p95 >800 ms after caching/indexes → second node + LB; email >3k/month → Resend Pro; real-time across nodes → Redis/dedicated SSE. Do not add Redis/K8s/Meilisearch early.

---

## 10. Domain and services

- Domain: `.shop` is acceptable; `.com` is stronger. Register in company name, 2FA, auto-renew, WHOIS privacy, DNSSEC, Cloudflare DNS.
- SSL: Cloudflare Full (strict) + origin certificate; free.
- Email: Zoho/Cloudflare Routing for mailboxes; Resend for transactional; SPF/DKIM/DMARC.
- R2: images + separate backup bucket; zero egress.
- Cloudflare: DNS/CDN/WAF/Turnstile; cache static/images; bypass admin/api/checkout.
- Payments: COD at launch; SSLCommerz/bKash after ≥100 delivered orders (SSLCommerz ৳25,500 setup + 2.5%).
- Courier: CSV/manual at launch; Steadfast/Pathao/RedX adapter later (Steadfast min ৳80 + 1% COD).
- SMS/WhatsApp: Phase 2.
- Meta: Pixel + CAPI, domain verification, Purchase on Confirmed.

---

## 11. Costs (verify before buying)

| Stage | Monthly USD | Monthly BDT | Notes |
|---|---:|---:|---|
| Launch | ~$23–27 | ~৳2,900–3,300 | VPS ৳2,800 + domain amortized + free tiers |
| Growth | ~$60–90 | ~৳7,500–11,200 | 4 GB/8 GB VPS, managed DB optional, Resend Pro, monitoring |
| High traffic | ~$300–450 | ~৳37,400–56,100 | multiple nodes, managed DB, Redis, SMS, search |

Excluded: products, packaging, courier/COD fees, gateway 2.5% + ৳25,500, ads, salaries, legal, returns. **ExonHost VPS is non-refundable; buy monthly.**

---

## 12. Roadmap and purchase timing

Full detail: `docs/13-roadmap.md`.

- **WP0:** foundation + health — **done**.
- **WP1–WP17:** build locally, no domain/VPS required.
- **WP18:** buy domain + VPS, deploy staging.
- **WP19:** backup automation + restore drill.
- **WP20:** UAT.
- **WP21:** production + soft launch.

**Buy the VPS before WP18 staging deploy, not while building locally.** The domain can be bought earlier for brand protection; it is required before public staging, Resend domain verification, and Meta verification.

---

## 13. QA and launch

- Unit: money, phone, permissions, state machine, inventory deltas.
- Integration: DB constraints, transactions, idempotency, 50-concurrent last-unit order.
- E2E: COD purchase → admin confirm → ready → shipped → delivered; cancel/return; 2FA.
- Load: 2,000 VUs; p95 within budget; no oversell.
- Security: authz matrix, IDOR, CSRF, XSS, uploads, rate limits, ZAP.
- Accessibility: WCAG 2.1 AA, keyboard, axe.
- UAT: 20 orders across states; staff operate without developer.
- Launch gates: restore drill, concurrency test, security checklist, UAT, soft launch.

**No launch without:** backup restore, checkout concurrency proof, security checklist, UAT sign-off.

---

## 14. Risks

Top risks: fake COD orders, overselling, viral traffic, courier returns, wrong email, single-VPS failure, security/PII breach, scope creep, AI drift, burnout. Mitigations: Turnstile/rate limits/manual calls, reserve/confirm/ship model, Cloudflare/R2, delivery workflow, phone-primary, R2 backups/restore, RBAC/2FA/CSP, MVP gates, `AGENTS.md`, realistic schedule.

---

## 15. Project rules and docs

- `AGENTS.md` — binding rules for coding sessions.
- `docs/13-roadmap.md` — WP plan, purchase timing, gates.
- Detailed docs `01`–`12`, `14`–`15` are created and maintained as WPs land; `16`–`17` are Phase 2 production guides.
- One WP at a time: plan → approval → implement → typecheck/lint/test → report. No commit/push without approval.
- No application code outside a WP. No schema change without a migration. No weakening of tests/constraints.
