# ADR-0003: Order state transitions and admin real-time

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP9 — admin orders, state machine, SSE

## Context

Staff must move orders through a strict lifecycle without overselling, double
releasing, or bypassing role permissions. Multiple staff may act on the same
order at once. The admin UI also needs live updates without polling.

## Decision

1. **Pure state machine.** Legal transitions, required permissions, and required
   form fields live in `modules/orders/state-machine.ts`. UI action lists and the
   server both use it; the server remains authoritative.
2. **Compare-and-swap on status.** A transition updates the order with
   `WHERE id = ? AND status = expectedStatus` and increments `version`. A
   zero-row update becomes `409 STALE_STATUS`; the same target status is a 200
   no-op for double-clicks.
3. **One transaction per transition.** Status, `order_events`, stock ledger rows,
   and any queued status email commit together. Inventory effects are conditional
   updates inside the same transaction. A failure rolls back the status change.
4. **Central inventory service.** Confirm writes a zero-delta `confirm_lock`
   ledger row; cancel/expire releases; ship deducts on-hand and reserved; returns
   restock only when sellable. Ledger idempotency keys are
   `{orderId}:{effect}:{variantId}`.
5. **Worker scope in SQL.** Worker reads only Confirmed → Returned statuses.
   Filtering happens in the query, before PII is returned.
6. **Audit after commit.** `recordAudit` records actor, before/after status,
   reason, courier, and return condition, but never customer PII. Audit failure is
   logged and does not reverse a successful order transition.
7. **SSE through PostgreSQL.** One dedicated `LISTEN order_events` connection per
   app process broadcasts small payloads to subscribers. Events carry no PII.
   The route sends heartbeats, supports `Last-Event-ID` replay (latest 100
   `order_events`), filters Worker streams, and closes subscriber streams if the
   listener fails so EventSource reconnects and replays.
8. **In-process subscriber fan-out.** No Redis at launch. The documented scaling
   trigger covers shared pub/sub if multiple app nodes are introduced.

## Consequences

- Concurrent staff actions cannot apply two different transitions to one status;
  the loser sees a refresh message.
- Stock and order status cannot diverge on a failed transition.
- Event replay is bounded; a client offline for more than 100 events should
  refresh the order list.
- The SSE listener holds one pool connection. Pool sizing must account for it.
- Email rows stay queued until WP12; the 72h expiry worker and ship-by extension
  are WP10.
