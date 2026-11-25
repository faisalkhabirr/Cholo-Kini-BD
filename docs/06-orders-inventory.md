# 06. Orders and inventory

This is the highest-risk part of the system. Read it before changing any order or stock code.

**Implemented in WP8–WP12:** placement reservation, idempotent creation, staff state transitions, CAS conflicts, confirm lock, release on cancel/expire, deduct on ship, return restock/damage, append-only ledger, audit/events, SSE, inventory adjustments, the 72h pg-boss expiry, T-12h alerts, one-time ship-by extension, reconciliation, and transactional email delivery with retries/suppression.

## 1. States

| State | Meaning | Stock |
|---|---|---|
| `pending` | Order placed; awaiting staff call | Reserved |
| `contacted` | Staff reached the customer | Reserved; expiry extended |
| `confirmed` | Customer confirmed; reservation locked | Reserved; `ship_by` set |
| `ready` | Packed and ready for courier | Reserved |
| `shipped` | Handed to courier/out for delivery | `on_hand` and `reserved` reduced |
| `delivered` | Customer received; COD collected | No change |
| `failed` | Delivery attempt failed | No change; goods with courier |
| `returned` | Parcel back at warehouse | Restock if sellable |
| `cancelled` | Cancelled before shipping | Reservation released |
| `expired` | Reservation/ship deadline passed | Reservation released |

Terminal: `delivered`, `cancelled`, `expired`, `returned` (delivered may still go to returned within policy).

## 2. State machine

```mermaid
stateDiagram-v2
  [*] --> pending : place order / reserve
  pending --> contacted : staff reached customer
  pending --> confirmed : confirm directly
  pending --> cancelled : cancel / release
  pending --> expired : 72h / release
  contacted --> confirmed : confirm lock
  contacted --> cancelled : cancel / release
  contacted --> expired : 72h / release
  confirmed --> ready : packed
  confirmed --> cancelled : manager / release
  confirmed --> expired : ship_by / release
  ready --> shipped : courier
  ready --> cancelled : manager / release
  ready --> expired : ship_by / release
  shipped --> delivered : COD collected
  shipped --> failed : delivery failed
  shipped --> returned : RTO / restock decision
  failed --> returned : parcel back
  delivered --> returned : customer return
  cancelled --> [*]
  expired --> [*]
  returned --> [*]
  delivered --> [*]
```

## 3. Transition rules

| From → To | Who | Required | Stock effect | Side effects |
|---|---|---|---|---|
| (new) → `pending` | Customer | Valid cart, phone, address, Turnstile, idempotency key | `reserved += qty` | Order/items/events/ledger/outbox |
| `pending` → `contacted` | Moderator+ | Optional note | None; 72h reservation TTL stays from placement | Event/audit |
| `pending`/`contacted` → `confirmed` | Moderator+ | Optional note | None; lock reservation; set `ship_by` | Event/audit/email |
| `pending`/`contacted` → `cancelled` | Moderator+ | Reason | `reserved -= qty` | Event/audit/optional email |
| `pending`/`contacted` → `expired` | System | — | `reserved -= qty` | Event/audit |
| `confirmed` → `ready` | Worker+ | Optional note | None | Event/audit |
| `ready` → `shipped` | Worker+ | Courier name; tracking optional | `on_hand -= qty`, `reserved -= qty` | Event/audit/email |
| `confirmed`/`ready` → `cancelled` | Manager+ | Reason | `reserved -= qty` | Event/audit/optional email |
| `confirmed`/`ready` → `expired` | System/Manager | `ship_deadline_exceeded` | `reserved -= qty` | Event/audit/alert |
| `shipped` → `delivered` | Worker+ | — | None; COD collected | Event/audit/email |
| `shipped` → `failed` | Worker+ | Reason | None | Event/audit |
| `shipped`/`failed` → `returned` | Manager+ | Condition: sellable/damaged; reason | Sellable: `on_hand += qty`; damaged: no restock | Event/audit/ledger |
| `delivered` → `returned` | Manager+ | Reason + condition | Sellable: `on_hand += qty`; damaged: no restock | Event/audit/ledger |

Invalid transition → 409 `INVALID_TRANSITION`; permission failure → 403; same status → 200 no-op.

## 4. The 72-hour confirmed rule

- `ship_by = confirmed_at + interval '72 hours'`.
- `ship_by` is set on `confirmed`; `ready` keeps the same deadline.
- At **T-12h**, pg-boss enqueues an alert (SSE + email/dashboard) to Owner/Manager.
- At **T-0**, if status is `confirmed` or `ready` and not shipped:
  - transition to `expired` with reason `SHIP_DEADLINE_EXCEEDED`;
  - `reserved -= qty`;
  - write `order_events` + `audit_log` + `stock_ledger`.
- A Manager may extend once by 24h with a written reason; this is audited. Extension is not available to Moderator/Worker.
- If shipped before T-0, the job is a no-op.
- Pending/Contacted reservations expire 72h after placement; mark `expired`, release.
- The dashboard shows a countdown for confirmed/ready orders.

This prevents indefinite stock lock while giving staff a full business window.

## 5. Inventory model

`available = on_hand - reserved`.

| Term | Meaning | Visibility |
|---|---|---|
| `on_hand` | Physical sellable units | Staff only |
| `reserved` | Units promised to open orders | Staff only |
| `available` | `on_hand - reserved` | Staff only; customers see `available > 0` |
| `low_stock_threshold` | Admin alert threshold | Staff only |
| `incoming` | Purchase-order units (P2) | Staff only |

Customers see only `In Stock` / `Out of Stock`. No numbers, no “only N left.”

## 6. Stock effects

| Event | `on_hand` | `reserved` | `available` | Ledger type | Idempotency |
|---|---:|---:|---:|---|---|
| Opening stock | +qty | 0 | +qty | `initial` | `initial:{variantId}` |
| Order placed | 0 | +qty | −qty | `reserve` | `order:{id}:reserve:{variantId}` |
| Confirmed | 0 | 0 | 0 | `confirm_lock` | `order:{id}:confirm:{variantId}` |
| Shipped | −qty | −qty | 0 | `ship_deduct` | `order:{id}:ship:{variantId}` |
| Cancel/expire before shipping | 0 | −qty | +qty | `release` | `order:{id}:release:{variantId}` |
| Delivered | 0 | 0 | 0 | — | — |
| Returned sellable | +qty | 0 | +qty | `return_restock` | `order:{id}:return:{variantId}` |
| Returned damaged | 0 | 0 | 0 | `damage` | `order:{id}:damage:{variantId}` |
| Manual restock | +qty | 0 | +qty | `restock` | UUID |
| Manual correction | ±qty | 0 | ±qty | `adjustment` | UUID |

The ledger is append-only. `inventory` is the projection. Nightly reconciliation checks both.

## 7. Atomic reservation

All inside one transaction. Items sorted by `variant_id` to avoid deadlocks.

```sql
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

UPDATE inventory
SET reserved = reserved + $qty,
    version = version + 1,
    updated_at = now()
WHERE variant_id = $variantId
  AND available >= $qty
RETURNING on_hand, reserved, available;
-- rowCount = 0 -> ROLLBACK, 409 OUT_OF_STOCK

-- insert order, order_items, order_events, stock_ledger, email_outbox
COMMIT;
```

- If any line fails, all reservations roll back. No partial order.
- `READ COMMITTED` + conditional `UPDATE` is sufficient; the row lock re-evaluates the predicate after a concurrent commit.
- Retry deadlocks (`40P01`) / serialization (`40001`) up to 3 times with 50–200ms jitter.
- Never `SELECT` stock then `UPDATE` separately.

### Confirm (lock)

No `on_hand` change. Write a `confirm_lock` ledger row with zero deltas, set `ship_by`, update order status.

### Ship (deduct)

```sql
UPDATE inventory
SET on_hand = on_hand - $qty,
    reserved = reserved - $qty,
    version = version + 1,
    updated_at = now()
WHERE variant_id = $variantId
  AND reserved >= $qty
  AND on_hand >= $qty;
-- rowCount = 0 -> inconsistency: ROLLBACK + alert
```

### Release

```sql
UPDATE inventory
SET reserved = reserved - $qty,
    version = version + 1,
    updated_at = now()
WHERE variant_id = $variantId
  AND reserved >= $qty;
```

### Restock / adjustment

- Restock: `on_hand += qty`.
- Adjustment: delta, never “set to N”; negative must keep `on_hand >= reserved`.
- Every manual change requires a reason; actor recorded.

## 8. Idempotency and CAS

| Risk | Control |
|---|---|
| Double-click checkout | Disable button; same `Idempotency-Key`; unique `orders.idempotency_key` |
| Network timeout after commit | Retry same key returns same order |
| Double-click confirm | Same transition no-op; ledger unique key |
| Worker crash after commit | pg-boss retry; dedupe key |
| Cron vs staff race | Row locks + CAS; loser 409 and refresh |
| Duplicate phone orders | Rate limit 3 open orders/h + manual review; max 5/line, 20/order |
| Two admins edit | `expectedVersion` CAS; 409 + refresh |

Order status CAS:

```sql
UPDATE orders
SET status = $new, version = version + 1, updated_at = now()
WHERE id = $id
  AND status = $expectedStatus
  AND version = $expectedVersion;
-- rowCount = 0 -> 409 CONFLICT
```

## 9. Expiry jobs

pg-boss schedules:

- `orders.expire-pending`: every 5 min; pending/contacted with `reservation_expires_at < now()`.
- `orders.ship-deadline`: T-12h alert and T-0 expiry for confirmed/ready.
- `inventory.reconcile`: nightly.
- `email.outbox`: every minute (or immediate worker).

Use `FOR UPDATE SKIP LOCKED` when selecting candidates; process each in its own transaction.

## 10. Edge cases

| Case | Behaviour |
|---|---|
| Last unit, many buyers | Conditional UPDATE; exactly one wins; others 409 |
| Partial stock in multi-item cart | Whole order rejected; response lists affected lines |
| Duplicate submit | Same idempotency key returns same order |
| Price change | 409 `PRICE_CHANGED`; customer reviews |
| Fake/prank COD | Turnstile, rate limits, max qty, phone validation, manual call, 72h expiry, blocklist |
| Abandoned cart | Client-only; no stock impact |
| Confirmed but not shipped 72h | T-12h alert; T-0 expire/release; manager extension |
| Cancel after confirm | Release reservation; no on-hand change |
| Courier return | Manager marks returned; sellable restock, damaged no restock |
| Failed delivery | Stock stays deducted until returned |
| Staff double-click | Idempotent transition; unique ledger key |
| Two admins | CAS 409; refresh |
| DB crash mid-checkout | Transaction rollback; no order/reservation |
| Email provider down | Outbox retries; checkout unaffected |
| Cache stale | Availability endpoint fresh; HTML tag invalidation; no stock numbers cached |
| Product archived in cart | Checkout rejects line; cart removes it |
| Variant deleted | Soft archive; order snapshot preserved |

## 11. Cache and storefront visibility

- PDP HTML: Next.js ISR 60s + `product:{id}` tag; no edge HTML cache by default.
- Availability: `GET /api/v1/products/{slug}/availability`, `no-store`, `inStock` boolean.
- Every inventory/catalogue mutation calls `revalidateTag("catalog")` and `revalidateTag("product:{id}")`.
- SSE updates admin order/inventory screens; storefront open tabs refresh availability on focus/60s.
- Images immutable 1-year cache, new key per upload.

## 12. Alternatives

| Model | Verdict |
|---|---|
| **Reserve → confirm lock → ship deduct** | ✅ Chosen: no oversell, physical accuracy, clean cancels |
| Deduct at placement | ❌ Conflates reserved/sold; cancellation accounting messy |
| Deduct at confirmation | ❌ Overselling risk on last items |
| Backorder/negative stock | ❌ Bad COD customer experience |
| Per-warehouse | Phase 3 |
| Event-sourced only | Ledger + projection is enough |

## 13. Reconciliation

- Nightly: for each variant, compare `inventory` with sum of `stock_ledger` deltas.
- Alert on mismatch; never fix by direct SQL. Use a corrective `adjustment` with reason + audit.
- Sentry alert on `rowCount = 0` during ship/release.
- Admin “Stock integrity” panel: OK / N mismatches.

## 14. Non-negotiables

1. No public stock numbers.
2. No read-then-write reservation.
3. No partial order fulfilment.
4. No transition without `order_events` + `audit_log`.
5. No manual stock edit without `stock_ledger`.
6. No delete of orders/ledger/audit.
7. No deploy without backup/restore discipline.
