# ADR-0004: pg-boss worker for expiry and reconciliation

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP10 — inventory operations, expiry, reconciliation

## Context

The 72-hour reservation and dispatch deadlines must run without a staff member or
an HTTP request. Reconciliation must run on a schedule and alert on ledger drift.
The approved stack already names pg-boss on PostgreSQL; no new queue technology is
being introduced.

## Decision

- Add `pg-boss` as the queue runtime and a separate `pnpm worker` process.
- Queues:
  - `orders.expire-due` — every 5 minutes.
  - `orders.ship-deadline-alerts` — every 15 minutes.
  - `inventory.reconcile` — daily at 20:00 UTC (02:00 Asia/Dhaka).
  - `emails.send` — every minute (added in WP12).
- Job handlers call service functions; they do not contain business rules.
- Expiry and deadline processing is idempotent: each order is CAS-updated from its
  expected status, stock is released in the same transaction, and repeated runs
  return no changes.
- `ship_alert_sent_at` records the one T-12h alert per deadline. A manager’s
  one-time 24h extension resets this marker for the new deadline.
- `ship_by_extended_at` enforces the one-extension rule in the database, not only
  in the UI.
- Reconciliation compares inventory projections with the sum of append-only
  ledger deltas. It reports mismatches and exits non-zero from the CLI; it never
  auto-corrects stock.
- Initial stock must have an `initial` ledger row. The demo seed backfills one so
  reconciliation stays meaningful.
- pg-boss owns its `pgboss` schema. The worker starts it on first run; it is not a
  Drizzle migration.

## Consequences

- The worker is required for automatic expiry. Without it, orders remain
  reserved until the next manual run.
- Only one worker container is needed at launch. pg-boss uses PostgreSQL locking
  if a second worker is added.
- Schedules run in UTC; the daily reconciliation expression is intentionally
  `20:00 UTC` for 02:00 Dhaka.
- Reconciliation alerts are logged and visible through the CLI/job output. A
  future monitoring package can route them to Sentry/UptimeRobot.
- Email is still not sent; status outbox rows wait for WP12.
