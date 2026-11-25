# AGENTS.md — Cholo Kini

This file is the binding contract for every human or AI agent working in this repository. Read it before changing code. If a request conflicts with it, stop and ask; do not silently choose a different architecture.

## 1. Project

**Cholo Kini** is a mobile-first e-commerce storefront and staff admin portal for an imported-accessories business in Bangladesh. Customers arrive mainly from Facebook, order Cash on Delivery (COD), and are confirmed by phone. The admin portal is staff-only.

Plan: `plan.md` and `docs/`. Master roadmap: `docs/13-roadmap.md`.

## 2. Stack (do not substitute without an ADR)

- **Language:** TypeScript, strict.
- **Framework:** Next.js 15 App Router, React 19.
- **Styling:** Tailwind CSS v4.
- **Database:** PostgreSQL 16.
- **ORM/migrations:** Drizzle ORM + drizzle-kit. **Expand-only migrations.**
- **Queue:** pg-boss.
- **Admin real-time:** SSE + PostgreSQL `LISTEN/NOTIFY`.
- **Images:** sharp → AVIF/WebP variants → Cloudflare R2 + CDN.
- **Auth:** Staff-only, DB-backed sessions, HttpOnly cookie, argon2id, TOTP 2FA, **no JWT**.
- **Customers:** guest checkout, no accounts.
- **Email:** Resend (Brevo fallback).
- **Hosting:** ExonHost BDIX-VPS 4 (8 GB / 4 CPU / 150 GB) + Coolify (Docker), Cloudflare in front.
- **Payments:** COD only at launch.
- **Monitoring:** Sentry + UptimeRobot.

## 3. Commands

```bash
pnpm dev
pnpm build
pnpm start
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm db:ping
pnpm smoke
pnpm db:generate
pnpm db:migrate
pnpm db:studio
```

Never run `drizzle-kit push`. Never run destructive SQL against staging/production. Never reset a production database.

## 4. Architecture rules

1. **Modular monolith.** One Next.js deploy, one PostgreSQL database, one worker.
2. **Business logic only in `src/modules/<name>/service.ts`.** Route handlers, pages, and components compose; they do not contain domain logic.
3. **Routes are thin.** `src/app/api/v1/...` validates, authorizes, calls a service, and maps the result to HTTP.
4. **Only `src/db/index.ts` creates the Drizzle client / `pg` Pool.** No database imports in components or client code.
5. **All writes go through `/api/v1` route handlers.** Server Components only read. No client component talks to PostgreSQL.
6. **Module boundaries:** a module may call another module’s `service.ts`, never its internals or tables directly.
7. **Vendor isolation:** R2 SDK only in `modules/media`; Resend only in `modules/notifications`; auth only in `modules/auth`; jobs only in `src/server/jobs`.
8. **REST, not tRPC/GraphQL.** Public/admin endpoints under `/api/v1`. Zod schemas are the contract.
9. **RFC 7807 errors** (`application/problem+json`): `type`, `title`, `status`, `detail`, `instance`; optional `errors` for field validation. Never return stack traces or SQL.
10. **Adapters for third parties** (`EmailProvider`, `PaymentProvider`, `CourierAdapter`, `AnalyticsSink`). No vendor SDK calls scattered through domain code.

## 5. Data and money rules

- **Money is integer poisha** in `*_minor` columns. Never floats. Format with `Intl.NumberFormat("en-BD", { currency: "BDT" })`.
- **Time:** `timestamptz` in UTC; render `Asia/Dhaka`. Test midnight/month boundaries.
- **Order totals are server-computed.** The client sends variant IDs and quantities only. Never trust client prices, delivery fees, discounts, or totals.
- **Idempotency:** checkout uses an `Idempotency-Key` + unique `orders.idempotency_key`. Stock ledger rows have unique idempotency keys. Status transitions use compare-and-swap (`WHERE status = expected`).
- **Transactions:** order + items + `order_events` + `stock_ledger` + `email_outbox` commit together. Do not call email/R2/Meta inside a DB transaction.
- **Migrations are expand-only:** add tables/columns/indexes; backfill; switch reads; drop old columns only in a later migration after approval. Never rewrite a deployed migration.
- **Soft-delete** products/variants referenced by orders. Never hard-delete orders, order events, stock ledger, or audit rows.
- **Order numbers:** `CK-YYYYMMDD-####` from a sequence. Confirmation uses a random access key, never the order number alone.

## 6. Inventory and order rules (critical)

`available = on_hand - reserved`.

- **Order placed:** `reserved += qty`; `available -= qty`.
- **Confirmed:** reservation is **locked**; no `on_hand` change. Set `ship_by = confirmed_at + 72h`.
- **Shipped:** `on_hand -= qty`, `reserved -= qty`; `available` unchanged.
- **Cancelled/expired before shipping:** `reserved -= qty`; `available` returns.
- **Delivered:** no stock change.
- **Returned sellable:** `on_hand += qty`.
- **Failed delivery:** stock stays deducted until returned.
- **72h rule:** at `ship_by`, a confirmed or ready order that has not shipped moves to `expired` with reason `SHIP_DEADLINE_EXCEEDED` and releases the reservation. T-12h alert; manager may extend once by 24h with a written reason, audited.

Rules:
- Every stock change writes an append-only `stock_ledger` row; `inventory` is the current projection.
- Reservation is one conditional `UPDATE` per variant, ordered by `variant_id`, inside one transaction. Any failure rolls back all lines.
- Never `SELECT` stock then `UPDATE` separately for checkout.
- Never expose `on_hand`, `reserved`, or `available` to customers. Public API returns only `in_stock: boolean`.
- No “only N left,” no stock numbers, no inventory counts in HTML/JSON/analytics.
- Manual adjustments are deltas, never “set to N”; require a reason.
- Reconcile ledger vs projection nightly; alert on mismatch.

States: `pending`, `contacted`, `confirmed`, `ready`, `shipped`, `delivered`, `cancelled`, `failed`, `returned`, `expired`.

Every transition:
1. Checks session + permission.
2. Checks the legal transition.
3. Uses compare-and-swap on status.
4. Writes `order_events` + `audit_log`.
5. Applies the stock effect through the inventory service.
6. Enqueues email/notifications through the outbox in the same transaction.

## 7. Auth and permissions

- Staff-only. **No public signup.** Invitations expire.
- DB-backed sessions; HttpOnly, Secure, SameSite=Lax cookie in production; `__Host-` prefix; revocable.
- Argon2id passwords; TOTP 2FA for Owner/Manager; recovery codes.
- No JWT in localStorage; no tokens in URLs.
- Roles: `OWNER`, `MANAGER`, `MODERATOR`, `WORKER`.
- Every admin endpoint starts with `requireUser()` + `requirePermission(...)`. Hiding a button is not authorization.
- Worker order visibility is scoped in SQL to fulfilment states; they must not read Pending/Contacted PII.
- Last active Owner cannot be suspended/deleted/demoted.
- Role change/suspend revokes sessions.
- Exports and customer-data edits are audited.

## 8. Security rules

- Validate every request with Zod. Sanitize rich text; `dangerouslySetInnerHTML` only for sanitized product descriptions.
- CSRF: `SameSite=Lax` + `Origin`/`Sec-Fetch-Site` check on cookie-authenticated mutations.
- Rate-limit login, checkout, tracking, search, uploads, admin mutations. Turnstile on checkout; verify server-side and fail closed.
- Uploads: magic-byte validation, max 8 MB, JPEG/PNG/WebP only, no SVG, sharp re-encode, EXIF strip, random R2 keys, separate CDN domain.
- No secrets in git, logs, chat, or client bundles. Production secrets live in Coolify env.
- Never log passwords, session tokens, access keys, full phone/address, cookies, or Authorization headers.
- No PII in URLs. Tracking uses POST; confirmation uses a random access key.
- PostgreSQL is internal-only; never publish port 5432.
- Cloudflare origin locked to Cloudflare (Authenticated Origin Pulls or firewall allowlist).
- CSP with nonces; HSTS; nosniff; Referrer-Policy; Permissions-Policy; frame-ancestors none.
- Payments (Phase 2): hosted gateway only; no card data; verify signatures; idempotent webhooks.

## 9. Real-time, jobs, and cache

- Admin SSE at `/api/v1/admin/events`; bypass Cloudflare cache; heartbeat; reconnect with `Last-Event-ID`; one dedicated PostgreSQL LISTEN connection.
- pg-boss for email, expiry, reminders, reconciliation. Backups run via systemd timer, not pg-boss (must work if the DB is down).
- Cache static assets/images aggressively at Cloudflare. Bypass `/admin`, `/api`, `/checkout`, `/order`, `/cart`. HTML is not edge-cached by default; Next.js caches it with tags.
- Invalidate product/catalog tags on every catalogue/inventory mutation.
- Availability is a fresh boolean endpoint (`no-store`) or server-rendered from a short-TTL cache; never cache stock numbers publicly.

## 10. UI rules

- Mobile-first at 360 px; test 390/412/768/1024/1440. No horizontal scroll.
- Touch targets ≥44×44 px. Every hover action has a tap equivalent.
- Use design tokens; no arbitrary hex values.
- Every data view/form has loading, empty, error, and disabled states.
- Forms: visible labels, inline errors, `aria-describedby`, focus management, 16 px inputs.
- WCAG 2.1 AA: keyboard, focus ring, alt text, reduced motion, `aria-live` for cart/order status.
- Customer stock display: only “In Stock” / “Out of Stock.”
- No fake urgency, fake reviews, fake countdowns, or misleading discounts.
- Images: `next/image` with correct `sizes`; `priority` only for hero/first PDP image; lazy below fold.
- Admin: fast tables, sticky action bar on mobile, confirmation dialogs that state consequences, audit-visible timeline.

## 11. Testing rules

- Unit: money, phone, delivery fee, permissions, state machine, inventory deltas.
- Integration: DB constraints, transactions, idempotency, 50 concurrent last-unit orders, auth, uploads, pg-boss.
- E2E: COD purchase → admin confirm → ready → shipped → delivered; cancel/return; mobile; 2FA.
- Load: 2,000 VUs; p95 within budget; no oversell.
- Security: authz matrix, IDOR, CSRF, XSS, upload fuzzing, rate limits, dependency audit.
- Accessibility: axe + keyboard + screen reader.
- Every bug fix gets a regression test.
- CI must pass lint, typecheck, unit, integration, build. Do not weaken tests or constraints to make them pass.

## 12. File placement

- Routes: `src/app/**/page.tsx`, `route.ts`, `layout.tsx`.
- UI: `src/components/{ui,storefront,product,cart,checkout,admin}`.
- Domain: `src/modules/{auth,catalog,inventory,orders,checkout,delivery,media,notifications,reports,settings,audit}/service.ts`.
- DB: `src/db/index.ts`, `src/db/schema.ts`.
- Utilities: `src/lib/{env,money,phone,rate-limit,result,logger,cache}.ts`.
- Jobs: `src/server/jobs/*.ts`; worker `src/server/worker.ts`.
- Tests: `tests/{unit,integration,e2e}/`; factories in `tests/factories/`.
- Scripts: `scripts/`.
- Docs: `docs/`.

Naming: kebab-case files, PascalCase components, camelCase functions, SCREAMING_SNAKE_CASE constants.

## 13. Workflow for every WP

1. Read this file, `docs/13-roadmap.md`, and the relevant doc sections.
2. Write a short plan: files, tests, assumptions, acceptance criteria.
3. **Stop and wait for explicit approval.**
4. Implement the smallest vertical slice.
5. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
6. Report acceptance criteria met/not met with real output.
7. **Do not commit or push unless explicitly told.**
8. Update docs/ADR if behavior changed.

## 14. Forbidden

- Adding dependencies without justification and an ADR.
- Adding Redis, Meilisearch, GraphQL, tRPC, Kubernetes, Kafka, microservices, or a second API server before the documented trigger.
- `drizzle-kit push` or destructive migrations.
- Direct DB queries in components/pages.
- Trusting client prices/totals/stock.
- Read-then-write inventory logic.
- Exposing stock numbers in public responses.
- Disabling auth/permission/rate limits “temporarily” in production.
- Logging PII/secrets or putting PII in URLs.
- Editing production files by hand or running destructive SQL without a backup.
- Fake reviews/urgency/stock numbers.
- Hard-deleting orders, order events, stock ledger, or audit rows.
- “While I was there” refactors or giant unreviewable diffs.
- Committing/pushing without explicit approval.

## 15. Definition of Done

- [ ] Acceptance criteria met or honestly reported as not met.
- [ ] Typecheck, lint, tests, build pass.
- [ ] Permissions, validation, errors, loading, empty states handled.
- [ ] Mobile 360 px + keyboard checked.
- [ ] Audit/ledger entry for material changes.
- [ ] Docs/OpenAPI/ADR updated.
- [ ] No secrets committed.
- [ ] Staging smoke tested (when staging exists).

## 16. Key documents

| File | Purpose |
|---|---|
| `plan.md` | Master plan summary |
| `docs/13-roadmap.md` | WP0–WP21, purchase timing, gates |
| `docs/README.md` | Documentation index and status |
| `AGENTS.md` | This contract |
