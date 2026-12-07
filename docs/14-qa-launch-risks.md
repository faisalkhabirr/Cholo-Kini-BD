# 14. QA, launch, maintenance, and risks

## 1. Test pyramid

| Layer | Tool | Scope | Gate |
|---|---|---|---|
| Unit | Vitest | Money, phone, delivery fee, permissions, state machine, inventory deltas | CI |
| Integration | Vitest + Postgres | Constraints, transactions, concurrency, idempotency, auth, uploads, pg-boss | CI |
| E2E | Playwright | COD purchase, admin confirm/ship/deliver/return, mobile, 2FA | CI/staging |
| Load | k6 | Browse/search, 50 concurrent last-unit, SSE, 2k spike | Pre-launch/quarterly |
| Security | ZAP + manual | Authz matrix, IDOR, CSRF, XSS, uploads, rate limits, dependencies | Pre-launch/quarterly |
| Accessibility | axe + manual | WCAG 2.1 AA, keyboard, screen reader | Each UI WP |

## 2. Critical tests

### Inventory/orders

- Reserve the last unit; second concurrent request fails.
- 50 concurrent checkouts for 1 unit → exactly 1 order; projection/ledger consistent.
- Confirm locks (no on_hand change); ship deducts on_hand + reserved.
- Cancel before ship releases; cancel/expire after confirm releases.
- 72h pending expiry; 72h confirmed ship deadline; T-12h alert; manager extension once.
- Returned sellable restocks; damaged does not.
- Negative adjustment below reserved rejected.
- Ledger sum equals projection after 100 random operations.
- Every legal/illegal transition per role; CAS conflict; double-confirm no-op.

### Checkout

- Valid COD order creates order/items/events/ledger/outbox atomically.
- Duplicate idempotency key → same order.
- Out-of-stock line rolls back all.
- Price tampering ignored; delivery fee correct.
- Invalid phone/email/address rejected.
- Turnstile missing/invalid rejected.
- Rate limit 429 + Retry-After.
- Archived product in cart rejected cleanly.
- No public response contains stock numbers.

### Auth/security

- Login lockout, 2FA, session revoke, last-owner protection.
- Direct API authz matrix per role.
- IDOR: Worker cannot fetch Pending order by ID.
- CSRF cross-origin mutation rejected.
- Upload magic-byte/size/SVG/EXIF tests.
- XSS payloads sanitized.
- SQLi attempts on search/sort fail safely.
- CSP/headers verified.

### Email/jobs

- Outbox retries; no duplicates; bounce marks invalid.
- pg-boss expiry/reminder jobs.
- Sentry/uptime alerts reach a monitored channel.
- Backup/restore test.

## 3. Load tests (k6)

| Scenario | Pass |
|---|---|
| 500 VU browse 10 min | p95 <500ms, error <0.5% |
| 100 VU search | p95 <300ms |
| 50 concurrent last-unit checkout | exactly 1 success, 49×409, consistent stock |
| 100 VU admin SSE/order reads | p95 <300ms |
| 2,000 VU spike 10 min | 5xx <1%, checkout works, recovery |
| 1,000 emails | drain without duplicates |

Run on staging with ≥1,000 products/10,000 orders. Record results in `docs/perf/`.

**WP17 local status (2026-11-26):** `browse.js` (500 VUs, 10 min) passed at
p95 20 ms and 0 failures. `spike.js` (2,000 VUs: 2 min ramp, 10 min hold, 1 min
down) produced 0 5xx; the checkout quote and post-spike recovery checks
returned 200. These runs used the optional 8-worker local cluster on a 16-core
host, so they are not a VPS capacity result. The backup restore drill closed on
2026-12-08 with a 9 s restore from R2 (`docs/ops/backups.md`); R2 smoke and
staging load remain open. Full output:
`docs/perf/wp17-local.md`.

## 4. UAT script (staff)

1. Login + 2FA on phone and laptop.
2. Receive test order; call; add note; confirm.
3. Cancel a pending order with reason; verify stock.
4. Print/export delivery list; mark shipped; delivered.
5. Failed → returned → sellable/damaged.
6. Restock a variant; verify storefront In Stock.
7. Create product with 5 images/2 variants; publish; view.
8. Find order by phone; edit address pre-ship.
9. Check reports; export CSV.
10. Invite staff; change role; revoke sessions.
11. Trigger out-of-stock checkout.
12. Use site on 360px mobile data.

Sign-off: Manager confirms they can operate without the developer.

## 5. Pre-launch checklist

**Content**
- [ ] 20+ real products, specs, prices, stock, 3+ images, alt text.
- [ ] Categories, banners, About/Contact/FAQ/Shipping/Returns/Privacy/Terms.
- [ ] Real phone/WhatsApp/Messenger, address, hours.
- [ ] Delivery fees match courier costs.
- [ ] Return/replacement policy operable.

**SEO/social**
- [ ] Sitemap submitted; robots correct; admin/checkout noindex.
- [ ] Facebook Sharing Debugger clean.
- [ ] Meta domain verified; `fb:app_id`.
- [ ] JSON-LD valid; canonical host/301s; 404 useful.

**Analytics**
- [ ] GA4 events; Pixel + CAPI dedupe; Purchase on Confirmed.
- [ ] Consent works; checkout works without marketing consent.
- [ ] UTM/fbclid attached; no PII.

**Email**
- [ ] SPF/DKIM/DMARC pass (mail-tester ≥9/10).
- [ ] Templates tested; bounce webhook; From/Reply-To monitored.

**Ops**
- [ ] Staff accounts/roles/2FA.
- [ ] 20 test orders across states; ledger reconciles.
- [ ] Courier pickup/CSV agreed; packaging/labels ready.
- [ ] Backup runs; restore tested; RPO/RTO documented.
- [ ] Sentry/uptime alerts reach a monitored channel.
- [ ] Rollback image/tag ready; maintenance page.
- [ ] Postgres internal; Cloudflare origin locked.
- [ ] No critical/high dependencies.
- [ ] Privacy/terms/returns published.

## 6. Launch day

- Freeze changes; deploy RC to staging; full E2E.
- Backup DB; tag release; deploy production.
- Smoke: home/PDP/search/checkout validation/admin login/health.
- One real COD order end-to-end; confirm/ship/deliver; email/stock.
- DNS/SSL from mobile data.
- Enable alerts; watch 2 hours.
- Soft launch to small Facebook audience; staff standby.
- Check pending queue every 30 min.

## 7. Hypercare (14 days)

Daily: errors, uptime, pending orders, failed emails, stock mismatches, checkout conversion, courier/COD reconciliation.
Fix blockers only; batch cosmetic changes. Review first 20 orders for fraud. Collect staff feedback.

## 8. Maintenance

| Frequency | Tasks |
|---|---|
| Daily | Uptime/errors, pending orders, failed emails, backup heartbeat, disk/memory |
| Weekly | Dependency/security news, R2/Resend usage, slow queries, access review, COD reconciliation |
| Monthly | Patch dependencies; restore test; reports/conversion; cost; audit spot-check; SSL/domain expiry |
| Quarterly | Load test; access review; secret rotation; DR drill; Phase 2 plan; price review |
| Annually | Domain renewal; legal/privacy review; architecture review; hosting upgrade |

**On-call:** developer business hours; escalation to Manager after 30 days. Simple Telegram/phone tree. Change management: PR → CI → staging → smoke; no manual production edits.

## 9. Risk register

| ID | Risk | L/I | Mitigation | Early warning |
|---|---|---|---|---|
| R1 | Fake COD orders | H/M | Turnstile, rate limits, max qty, phone validation, manual call, 72h expiry, blocklist; P2 advance payment | Many orders/phone; unreachable >20% |
| R2 | Overselling | M/H | Conditional UPDATE, transaction, idempotency, ledger, k6, reconciliation | Two orders/last SKU; rowCount=0; ledger mismatch |
| R3 | Viral traffic outage | M/H | Cloudflare, ISR, R2, pg-boss, emergency HTML cache, load test | CPU >70%, 5xx >1%, p95 >1s |
| R4 | Courier loss/returns | H/M | One reliable courier, tracking, failed/returned flow, weekly reconciliation | Failed >10%, return >7%, payout mismatch |
| R5 | Wrong email | H/L | Phone primary, optional email, bounce webhook, staff resend | Bounce >5% |
| R6 | VPS/data loss | M/H | Nightly encrypted pg_dump to R2, restore drill, monitoring, RTO 2h/RPO 24h | Backup missing >26h, disk/RAM alerts |
| R7 | Security/PII breach | L–M/H | RBAC/2FA/CSP/rate limits/least privilege/audit/encryption/incident runbook | Login/403/429 spikes, unusual exports |
| R8 | Scope creep | H/H | MVP guardrails, WP gates, “not now” list | New features before launch |
| R9 | AI drift | M/M | AGENTS.md, modules, one WP, tests, ADRs, small PRs | Giant diffs, duplicate patterns |
| R10 | Burnout | M/H | 16–24 week schedule, buffer, rest, automate | Missed milestones 2 weeks |
| R11 | Payment KYC delay | M/M | COD first; start paperwork early | No merchant account after 2 weeks |
| R12 | Meta restriction | M/M | Domain verification, policy compliance, email/SEO/direct | Ad disapprovals |
| R13 | Supplier stockouts | M/M | Archive out-of-stock, alternate suppliers, notify-me P2 | Bestseller out repeatedly |
| R14 | Price increases | M/L–M | Annual review, buffer, alternatives, negotiate courier | Vendor notice |
| R15 | Data law changes | L–M/M | Privacy/consent/minimization/retention/legal review | New regulation |
| R16 | Staff error | H/M | State machine, confirmations, reasons, audit, training | Frequent corrections |
| R17 | Dependency vuln | M/H | Lockfile, Renovate, audit, monthly patch, critical 48h | Advisory |
| R18 | Brand/domain dispute | L/H | Trademark search, own accounts, invoices | Cease-and-desist |
| R19 | Content delays | H/M | Start WP0, checklist, phone photo guide, 20 products | <20 products at WP4 |
| R20 | Low conversion | M/H | Fast mobile UX, COD trust, real photos, clear policies | Checkout start→order <50% |
| R21 | Email quota | M/L | Monitor/upgrade, outbox retries, phone fallback | 100/day limit |
| R22 | Image growth | L/L | R2 lifecycle, delete unused, WebP/AVIF | >8GB |
| R23 | Payment fraud P2 | M/M | Hosted gateway, 3DS, manual review, refund policy | Dispute >1% |
| R24 | COD payout delay | M/M | Weekly reconciliation, contract, buffer | Payout >7 days |
| R25 | Key-person dependency | H/H | Owner access, runbooks, password manager, no personal-account lock-in | Developer unavailable |

## 10. No-launch conditions

- Backup restore not tested.
- 50-concurrent last-unit test fails.
- Stock numbers visible publicly.
- Security checklist has critical/high.
- Staff cannot complete UAT without developer.
- No rollback image.
- No monitoring/alerts.
