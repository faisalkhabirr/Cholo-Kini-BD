# 02. Roles, permissions, and flows

## 1. Roles

| Role | Who | Primary job | Constraints |
|---|---|---|---|
| **Owner** | Business owner/trusted lead | Owns system, staff, settings, money | Last active Owner cannot be removed/demoted; all actions audited |
| **Manager** | Operations/catalogue lead | Keeps catalogue, stock, and orders moving; escalations | No staff/role/security settings; can cancel confirmed orders |
| **Moderator** | Customer-confirmation specialist | Calls customers, confirms/cancels pending orders, notes | No product/price edits or stock adjustments; no cancel after confirmation |
| **Worker** | Warehouse/fulfilment | Packs, ships, delivers, restocks, uploads images | No confirm/cancel; no price edits; sees fulfilment orders only |
| **System** | pg-boss/worker | Expiry, emails, reminders, reconciliation | No UI; attributed to system |

## 2. Permission matrix

Legend: ✅ allowed; ◐ scoped; ❌ denied.

| Permission | Owner | Manager | Moderator | Worker |
|---|---|---|---|---|
| Access `/admin` | ✅ | ✅ | ✅ | ✅ |
| Dashboard | ✅ full | ✅ full | ✅ order-focused | ◐ fulfilment-focused |
| View orders | ✅ all | ✅ all | ✅ all | ◐ Confirmed→Returned only |
| View customer PII | ✅ | ✅ | ✅ | ◐ fulfilment only |
| Add order notes | ✅ | ✅ | ✅ | ✅ |
| Pending → Contacted | ✅ | ✅ | ✅ | ❌ |
| Pending/Contacted → Confirmed | ✅ | ✅ | ✅ | ❌ |
| Cancel Pending/Contacted | ✅ | ✅ | ✅ | ❌ |
| Confirmed → Ready | ✅ | ✅ | ❌ | ✅ |
| Ready → Shipped | ✅ | ✅ | ❌ | ✅ |
| Shipped → Delivered/Failed | ✅ | ✅ | ❌ | ✅ |
| Cancel Confirmed/Ready | ✅ | ✅ | ❌ | ❌ |
| Delivered → Returned | ✅ | ✅ | ❌ | ❌ |
| Edit customer/address pre-ship | ✅ | ✅ | ✅ | ❌ |
| Resend email | ✅ | ✅ | ✅ | ❌ |
| Export delivery/CSV | ✅ | ✅ | ◐ view | ✅ |
| Product create/edit/publish | ✅ | ✅ | ❌ | ❌ |
| Upload/reorder images | ✅ | ✅ | ❌ | ✅ (no publish) |
| Variants/price/cost | ✅ | ✅ | ❌ | ❌ |
| Archive product | ✅ | ✅ | ❌ | ❌ |
| Delete product permanently | ✅ | ❌ | ❌ | ❌ |
| Categories/banners | ✅ | ✅ | ❌ | ❌ |
| View inventory | ✅ | ✅ | ✅ | ✅ |
| Restock (positive adjustment) | ✅ | ✅ | ❌ | ✅ |
| Negative adjustment/write-off | ✅ | ✅ | ❌ | ❌ |
| Reports | ✅ | ✅ | ◐ order counts | ❌ |
| Staff/roles | ✅ | ❌ | ❌ | ❌ |
| Settings | ✅ | ❌ | ❌ | ❌ |
| Audit log | ✅ | ◐ order actions | ❌ | ❌ |
| Refunds/payments (P2) | ✅ | ✅ | ❌ | ❌ |

**Enforcement:** every admin route calls `requireUser` + `requirePermission`. Order transitions also validate the state machine. Worker queries are scoped in SQL. Hiding a button is not authorization.

## 3. Customer flow

1. **Entry:** Facebook post/ad → product, category, or home. UTM/`fbclid` captured.
2. **Browse:** home hero/categories/featured/new; listing with search, filters, sort.
3. **PDP:** gallery, variant selection, price, In/Out, delivery estimate, COD badge.
4. **Cart:** Add to Cart drawer or Buy Now; quantity limits (5/line, 20/order).
5. **Checkout:** name, phone (required), email (optional), division/district/upazila, address, landmark, notes.
6. **Validation:** server re-fetches prices, delivery fee, stock; Turnstile; rate limits; idempotency.
7. **Order:** transactional reserve; create order/items/events/ledger/outbox; return order number + access key.
8. **Confirmation:** page shows summary and “We will call you.” `Lead` event.
9. **Call:** Moderator confirms or cancels. Confirm locks reservation; `ship_by = now + 72h`.
10. **Fulfilment:** delivery list → packed → shipped → delivered/failed/returned.
11. **Tracking:** order number + phone; no login.
12. **Post-delivery:** replacement/return per policy; restock only if sellable.

### Customer failure branches

| Situation | Behaviour |
|---|---|
| Item sells out at submit | Whole order rejected (409); cart highlights line; no partial order |
| Double-click/retry | Same idempotency key returns same order |
| Price changed | 409 with new total; customer reviews |
| Turnstile fails | Inline error; no order |
| Invalid phone | Inline/server validation |
| Wrong email | Order proceeds; bounce webhook; staff correct/resend; phone primary |
| Unreachable | Two attempts/24 h; cancel with reason; release |
| 72h confirmed, not shipped | Alert at T-12h; auto-expire at T-0; release; manager may extend once |
| Address outside coverage | Checkout warns; staff confirms by phone |
| Duplicate order | Staff sees recent orders by phone; cancel duplicate |

## 4. Admin flow

1. **Login:** email/password → TOTP; lockout after 5 failures/15 min.
2. **Dashboard:** SSE stream; today’s orders, pending, revenue, low stock.
3. **New order:** toast/badge; open detail.
4. **Order detail:** click-to-call, address, items, totals, timeline, notes, UTM.
5. **Confirm:** one click after call; commits lock, sets `ship_by`, queues email.
6. **Cancel:** reason required; releases reservation.
7. **Delivery:** confirmed/ready grouped by district; print manifest; export CSV.
8. **Ship:** Worker marks Ready → Shipped with courier/tracking; stock deducts at Shipped.
9. **Deliver/fail:** delivered → COD collected; failed → returned → condition decision.
10. **Inventory:** restock with reason; ledger visible.
11. **Catalogue:** Manager creates product, uploads images, variants, publishes.
12. **Reports:** orders/day, confirmed vs delivered revenue, top products, cancellations, low stock.
13. **Owner:** staff, roles, settings, audit, backups/monitoring.

## 5. Order SLA

| Queue | Target | Escalation |
|---|---|---|
| Pending → called | 2 business hours | Manager after 4 h |
| Contacted → decision | 12 h | Manager after 24 h |
| Confirmed → Ready | Same/next business day | Manager after 24 h |
| Ready → Shipped | 24 h | Manager after 48 h |
| Shipped → Delivered/Failed | Courier SLA | Manager after 3 days |
| Failed → Returned | 3 days | Manager |
| Low stock | Restock before available ≤5 | Owner if bestseller out |

The 72h confirmed deadline is a hard business rule; the dashboard should show a countdown for confirmed/ready orders.

## 6. Audit expectations

Every material action writes `audit_log` and, for orders, `order_events`:

- Login/logout/failed login, role change, session revoke, 2FA reset.
- Order transition, customer-data edit, note, resend, export.
- Stock adjustment/restock, product publish/archive, price change.
- Settings change, banner change.
- Staff invite/suspend.

Audit rows include actor, role snapshot, action, entity, before/after, IP, user agent, request id, timestamp. No PII in logs beyond what is necessary.
