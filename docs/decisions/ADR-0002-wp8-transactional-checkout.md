# ADR-0002: Transactional COD checkout

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP8 — checkout API and inventory reservation

## Context

Guest COD checkout must not oversell, must survive retries, and must never trust
client prices, fees, or stock. The database already has `orders`,
`order_items`, `order_events`, `inventory`, `stock_ledger`, and `email_outbox`
with the required constraints.

## Decision

1. **Server totals.** The client posts variant IDs and quantities only. The
   server re-reads active variants and prices, recomputes the district delivery
   fee and free-over threshold, and writes its own subtotal, fee, and total.
2. **One conditional reservation per variant.** Inside a single transaction,
   variants are sorted by `variant_id` and updated with
   `reserved = reserved + qty WHERE available >= qty`. Any zero-row update
   aborts the whole transaction. There is no read-then-write stock check.
3. **One transaction.** Order, items, pending event, reserve ledger rows, and
   the confirmation email outbox row commit together. No email/R2/Meta call runs
   inside the transaction.
4. **Idempotency.** `Idempotency-Key` is a UUID and is unique on `orders`.
   Retries return the original order. Two concurrent requests with the same key
   race on the unique index; the loser re-reads and returns the winner.
5. **Access key.** The confirmation access key is derived with
   HMAC-SHA256 from the idempotency key and `AUTH_ENCRYPTION_KEY`. Only its
   SHA-256 hash is stored, so an idempotent retry can return the same URL-safe
   key without storing the raw value. Rotating the encryption key breaks retry
   lookup for in-flight orders but not already-issued confirmation links, which
   are verified against the stored hash.
6. **Order numbers.** A global PostgreSQL sequence (`order_number_seq`) plus the
   Asia/Dhaka date produces `CK-YYYYMMDD-####`. Rollbacks consume sequence
   values, so gaps are expected.
7. **Turnstile fails closed.** Missing secret, failed API call, invalid token,
   or expired token all block order creation. Local testing uses Cloudflare's
   documented always-pass test keys, never a production bypass flag.
8. **Rate limits.** IP burst (2/min), IP hourly (5/h), and normalized-phone
   hourly (3/h) fixed windows run in-process. This is sufficient for one Next.js
   instance; the documented scaling trigger replaces it with a shared store.

## Consequences

- Stock cannot go negative through checkout: the DB checks and the conditional
  update agree.
- A failed line releases earlier reservations in the same transaction.
- The confirmation page/API is a capability URL; anyone with the order number
  and access key can read that order. The key is never logged or put in
  analytics.
- Email rows remain `pending` until WP12; the 72h expiry worker is WP10.
- In-process limits reset on deploy and are not shared across instances. Revisit
  before running more than one app instance.
