# 01. Overview, decisions, and scope

**Status:** WP0–WP15 complete; WP16 performance/accessibility complete locally, pending review.
**Working brand:** Cholo Kini BD.
**Domain:** `cholokinibd.shop` (buy before staging; verify renewal and company ownership).
**Hosting:** ExonHost BDIX-VPS 4 — 8 GB RAM / 4 CPU / 150 GB NVMe / 3 TB — ৳2,800/month, monthly.
**Database:** PostgreSQL 16 on the VPS.

## 1. Executive summary

Build a mobile-first storefront and a private staff portal for a Bangladeshi imported-accessories business. Customers arrive from Facebook, order Cash on Delivery, and are confirmed by phone. Staff need a fast queue, a clear order lifecycle, and trustworthy stock.

The product is deliberately narrow:

- **Storefront:** browse, search, product gallery, cart, guest checkout, order confirmation, tracking.
- **Admin:** staff login/2FA, order confirmation, delivery list/CSV, products/images, inventory, reports.
- **Platform:** Cloudflare, R2 images, Resend email, Sentry, UptimeRobot, PostgreSQL backups.

No customer accounts. No online payments at launch. No courier API at launch. No SMS/OTP. No reviews/coupons. Those are Phase 2/3 and must not delay the first sale.

## 2. Key decisions

| # | Decision | Choice | Why |
|---|---|---|---|
| 1 | Architecture | Modular monolith (Next.js) | One deploy, one transaction boundary, solo-dev friendly, extractable modules |
| 2 | Language | TypeScript strict | Safer money/stock code and shared contracts |
| 3 | Database | PostgreSQL 16 | Relational orders/inventory, constraints, transactions, reporting |
| 4 | ORM/migrations | Drizzle + drizzle-kit, expand-only | SQL-first, typed, no destructive surprises |
| 5 | Queue | pg-boss | Uses Postgres; no Redis at launch |
| 6 | Admin real-time | SSE + `LISTEN/NOTIFY` | True push without WebSocket infrastructure |
| 7 | Auth | Staff-only DB sessions, argon2id, TOTP | Revocable, no JWT, no public signup |
| 8 | Customers | Guest checkout only | COD/phone culture; less friction and security surface |
| 9 | Payments | COD only | Validate operations before gateway fees/KYC |
| 10 | Inventory | Reserve → confirm lock → deduct at shipped | No oversell; matches phone-confirmation workflow |
| 11 | Stock display | In Stock / Out of Stock only | Never leak quantity; no “only N left” |
| 12 | Images | sharp → AVIF/WebP → R2 + CDN | Fast, zero egress, no runtime transformation bill |
| 13 | Hosting | ExonHost BDIX-VPS 4 + Coolify | Local latency, 8 GB headroom, predictable cost |
| 14 | Real-time | SSE at launch | Meets live admin requirement; one node |
| 15 | Courier | CSV/manual at launch | KYC/API onboarding should not block launch |
| 16 | Search | Postgres FTS + trigram | Enough for this catalogue; no Algolia cost |
| 17 | Domain | `.shop` acceptable; `.com` preferred | `.shop` works; `.com` is stronger long-term |
| 18 | Language UI | English UI; Bangla content supported | Lower translation effort; audience browses English |

## 3. Assumptions and open questions

Defaults are already reflected in the design. Confirm or override before the related WP.

| # | Question | Default |
|---|---|---|
| 1 | Brand spelling | `Cholo Kini BD`; domain `cholokinibd.shop` |
| 2 | Catalogue size | 100–300 SKUs, 1–5 images, <3 variants |
| 3 | Variants | Color/size supported; every product has at least one variant |
| 4 | Staff | 1 Owner, 1 Manager, 2 Moderators, 2–3 Workers |
| 5 | Who cancels confirmed orders | Owner + Manager |
| 6 | Payments at launch | COD only |
| 7 | Online payments | Phase 2 after ≥100 delivered orders |
| 8 | Courier | Manual/CSV; one provider Phase 2 |
| 9 | Email at checkout | Optional; phone required |
| 10 | OTP | None at launch; Turnstile + manual call |
| 11 | Stock display | In/Out only; no low-stock badge |
| 12 | Delivery fees | Dhaka ৳80, outside ৳130, free over ৳5,000 (configure real rates) |
| 13 | Reservation expiry | 72 h for Pending/Contacted; confirmed `ship_by` 72 h |
| 14 | Returns | 7-day replacement for damaged/defective; no change-of-mind |
| 15 | VAT | Prices inclusive; consult accountant |
| 16 | Language | English UI; Bangla content supported |
| 17 | Hosting | ExonHost BDIX-VPS 4, monthly |
| 18 | Timeline | 16–24 weeks part-time at 20–25 h/week, including learning |
| 19 | Domain | `.shop` now; `.com` if available and affordable |
| 20 | Email hosting | Zoho/Cloudflare Routing + Resend |
| 21 | Retention | Orders 5 years, audit 2 years, backups 30–90 days |
| 22 | Meta access | Client provides Page/ad account/Business Manager |
| 23 | Content | Client provides photos, specs, prices, stock |
| 24 | Calls | Moderators, 10:00–20:00, 7 days |
| 25 | Data residency | Dhaka VPS; processors in SG/US; follow GDPR-like principles |

## 4. Features

### Storefront

| Feature | MVP | Phase 2 | Phase 3 |
|---|---|---|---|
| Home: hero, categories, featured/new | ✅ | Merchandising rules | Personalisation |
| Category/listing: search, filters, sort, pagination | ✅ | Synonyms/Bangla search | Meilisearch |
| PDP: gallery, zoom, swipe, variants | ✅ | Video/360 | AR |
| Stock: In/Out only | ✅ | — | — |
| Buy Now / Add to Cart | ✅ | CTA tests | — |
| Cart drawer/page, localStorage | ✅ | Save for later | — |
| Guest checkout: name, phone, email, BD address, notes | ✅ | Address autocomplete | Accounts |
| COD only | ✅ | SSLCommerz/bKash/Nagad | Wallets/EMI |
| Delivery fee by district, free-over threshold | ✅ | Courier-rate fees | — |
| Confirmation page with access key | ✅ | Tracking timeline | Account history |
| Track by order number + phone | ✅ | SMS/WhatsApp link | — |
| Static pages + policies | ✅ | Bangla versions | Blog |
| SEO, sitemap, JSON-LD, OG images | ✅ | Programmatic SEO | Content hub |
| GA4 + Meta Pixel/CAPI | ✅ | Advanced matching | — |
| Reviews/coupons/wishlist | ❌ | Reviews/coupons | Wishlist/loyalty |
| Abandoned-cart recovery | ❌ | ✅ | — |
| Full Bangla UI | ❌ | Partial | ✅ |
| PWA/offline | ❌ | ❌ | ✅ |

### Admin/operations

| Feature | MVP | Phase 2 | Phase 3 |
|---|---|---|---|
| Staff login, DB sessions, 2FA | ✅ | SSO | Hardware keys |
| RBAC: Owner/Manager/Moderator/Worker | ✅ | Custom roles | — |
| Staff invite/suspend/reset | ✅ | — | — |
| Dashboard: orders, revenue, low stock | ✅ | Targets | Forecasts |
| SSE new-order stream | ✅ | Multi-node SSE/Redis | Push |
| Orders tabs/search/filter/detail | ✅ | Saved views/bulk | — |
| State machine + call notes + audit | ✅ | Auto-confirm trusted repeat | — |
| Cancel with reason + stock effect | ✅ | Refund tracking | — |
| Delivery list + CSV + packing slip | ✅ | Courier API | Routing |
| Products/variants/images/categories/banners | ✅ | Scheduled publishing/video | — |
| Inventory + stock ledger + restock | ✅ | Purchase orders/CSV | Multi-warehouse |
| Reports: orders/day, revenue, top products, low stock, cancellations | ✅ | LTV/courier performance/profit | Forecasting |
| Audit log | ✅ | Export/SIEM | — |
| Settings + email log | ✅ | Feature flags UI | — |
| Online payments/refunds | ❌ | ✅ | — |
| Customer accounts admin | ❌ | ❌ | ✅ |

### Platform

| Feature | MVP | Phase 2 | Phase 3 |
|---|---|---|---|
| Schema/migrations/seed | ✅ | Read replica | Sharding (unlikely) |
| Atomic reservation + stock ledger | ✅ | Purchase orders | Transfers |
| Idempotent checkout | ✅ | — | — |
| Rate limits + Turnstile | ✅ | Redis limits | Adaptive |
| Validated uploads | ✅ | Direct presigned upload | — |
| Email outbox + pg-boss | ✅ | SMS/WhatsApp queue | — |
| Backups + restore drill | ✅ | PITR | Cross-region DR |
| Sentry + uptime | ✅ | On-call | — |
| CI/CD + tests | ✅ | Preview envs | Canary |
| Load/security tests | ✅ | Quarterly pen test | Annual audit |
| Redis/Meilisearch | ❌ | Optional | ✅ |

## 5. Success metrics

| Area | Metric | Target |
|---|---|---|
| Business | Order confirmation time | Median < 2 business hours; 95% < 12 h |
| Business | Cancellation before shipping | < 10% |
| Business | Checkout completion | > 70% |
| Technical | Oversold orders | 0 |
| Technical | LCP (mobile p75) | < 2.5 s (target < 2.0 s) |
| Technical | CLS | < 0.1 |
| Technical | Initial JS | ≤ 170 KB gzip |
| Technical | API p95 | < 500 ms |
| Technical | Uptime | ≥ 99.5% |
| Reliability | RPO / RTO | 24 h / 2 h at launch |
| Security | Critical/high at launch | 0 |
| Accessibility | WCAG | 2.1 AA |

## 6. Scope guardrails

Not MVP:

- Customer accounts, wishlists, loyalty.
- Online payments, EMI, wallets.
- Courier API.
- SMS/OTP/WhatsApp.
- Reviews, coupons, gift cards, flash sales.
- Multi-warehouse, multi-vendor, multi-currency.
- Mobile app, PWA push.
- Full Bangla UI.
- Microservices, Kubernetes, Kafka, GraphQL/tRPC.
- AI recommendations/chatbot.

Each is Phase 2/3. Adding any to the MVP delays the first sale and expands the attack surface.

## 7. Current status

WP0 is complete:

- Next.js 15 + TypeScript + Tailwind v4.
- PostgreSQL 16 via Docker.
- Drizzle schema, initial migration, idempotent geo/settings seed (WP1).
- Staff auth with DB sessions, argon2id, TOTP 2FA, invitations, RBAC, and audit (WP2).
- Media pipeline: validated uploads, sharp AVIF/WebP variants, EXIF strip, blurhash, R2 adapter (WP3).
- Catalogue admin: categories, products, variants, images, publishing, SEO, audit (WP4).
- Storefront home, category/listing, search, filters, hero carousel, public APIs (WP5).
- PDP gallery/lightbox, variant/availability panel, JSON-LD, dynamic OG image, product sitemap (WP6).
- Persistent cart, drawer/cart page, checkout form, geo cascade, delivery quote, Turnstile point (WP7).
- Transactional COD checkout, atomic reservation, idempotency, stock ledger, outbox, confirmation page/API (WP8).
- Admin order queue/detail, role-aware state machine, audit timeline, notes, SSE + `LISTEN/NOTIFY` (WP9).
- Inventory admin, delta adjustments, ledger history, pg-boss expiry/alerts, one-time deadline extension, reconciliation (WP10).
- Delivery queue by district, printable manifest, safe CSV export, bulk ready→shipped, courier adapter stub (WP11).
- Transactional email templates, Resend/Brevo adapters, pg-boss outbox worker, retries, suppression, signed bounce webhook, admin email log (WP12).
- Order/revenue reports, Dhaka date ranges, daily chart, top products, cancellations, low stock, role-limited view, CSV (WP13).
- Consent-gated GA4/Meta, server purchase events, first-touch attribution, Organization/WebSite JSON-LD (WP14).
- Nonce CSP and security headers, enforced CSRF origin checks, broader rate limits, patched dependency audit (WP15).
- Reduced PDP JS, cached catalogue data, image priority, skip links, focus traps, reduced motion, carousel pause (WP16).
- `/api/health`.
- Vitest + integration test + CI.
- `AGENTS.md`, `plan.md`, roadmap.

Next: WP17 tests, E2E, and load after WP16 review. Full details in `docs/13-roadmap.md`.
