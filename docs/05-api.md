# 05. API design

## 1. Style

REST under `/api/v1`, JSON, Zod contracts. No tRPC/GraphQL: the storefront is server-rendered, the write surface is small, and webhooks are HTTP.

| Topic | Convention |
|---|---|
| Base path | `/api/v1` (health at `/api/health`) |
| Success | `{ "data": ..., "meta": {...} }` |
| Error | RFC 7807 `application/problem+json` |
| Auth | HttpOnly session cookie; no bearer tokens |
| Money | integer poisha |
| Time | ISO 8601 UTC; UI renders Asia/Dhaka |
| IDs | UUID |
| Pagination | catalogue `page`/`pageSize` (max 48); admin cursor `cursor`/`limit` (max 100) |
| Idempotency | `Idempotency-Key` on checkout and transitions |
| CSRF | SameSite=Lax + Origin/Sec-Fetch-Site check on cookie mutations |
| CORS | same-origin only |
| Cache | admin/checkout/order `no-store`; public catalogue tagged/short TTL |
| Body limit | 1 MB JSON; 8 MB per image |
| Tracing | `x-request-id` accepted/generated and returned |

## 2. RFC 7807 errors

```json
{
  "type": "https://threecartbd.shop/problems/out-of-stock",
  "title": "Out of stock",
  "status": 409,
  "detail": "One or more items are no longer available.",
  "instance": "/api/v1/checkout/order",
  "code": "OUT_OF_STOCK",
  "errors": [
    { "variantId": "uuid", "requested": 2, "available": false }
  ]
}
```

| HTTP | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Zod/field validation |
| 400 | `TURNSTILE_FAILED` | Bot check failed/expired |
| 401 | `UNAUTHORIZED` | No/invalid session |
| 403 | `FORBIDDEN` | Valid session, missing permission |
| 404 | `NOT_FOUND` | Missing or not visible to role |
| 409 | `CONFLICT` | Status/version conflict |
| 409 | `OUT_OF_STOCK` | Reservation failed |
| 409 | `PRICE_CHANGED` | Server price differs from client snapshot |
| 409 | `INVALID_TRANSITION` | Illegal state change |
| 409 | `STOCK_CONFLICT` | Adjustment violates `on_hand >= reserved` |
| 429 | `RATE_LIMITED` | Limit exceeded; `Retry-After` |
| 500 | `INTERNAL_ERROR` | Unhandled; Sentry id in `requestId` |
| 503 | `SERVICE_UNAVAILABLE` | DB/provider unavailable |

Never return SQL, stack traces, secrets, or full PII in errors.

## 3. Auth endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Public + rate limit | Email/password; may return `2fa_required` |
| `POST` | `/api/v1/auth/2fa/verify` | Pending 2FA | Complete TOTP |
| `POST` | `/api/v1/auth/logout` | Staff | Revoke session |
| `GET` | `/api/v1/auth/session` | Staff | Current user/role |
| `POST` | `/api/v1/auth/2fa/setup` | Staff | Begin TOTP setup |
| `POST` | `/api/v1/auth/2fa/enable` | Staff | Confirm TOTP + recovery codes |
| `POST` | `/api/v1/auth/password/forgot` | Public + rate limit | **Deferred to WP12** (email provider) |
| `POST` | `/api/v1/auth/password/reset` | Token | **Deferred to WP12** (email provider) |
| `POST` | `/api/v1/auth/invitations/accept` | Token | Set password + 2FA |

Cookie: `__Host-ck_session` in production; `ck_session` in development; HttpOnly, Secure (prod), SameSite=Lax, Path=/.

## 4. Public endpoints

| Method | Path | Purpose | Cache |
|---|---|---|---|
| `GET` | `/api/v1/products` | List/search/filter/sort/paginate (`q`, `category`, `brand`, `minPrice`, `maxPrice`, `inStock`, `sort`, `page`, `pageSize`) | 30 s + SWR, tag `catalog` |
| `GET` | `/api/v1/products/{slug}` | PDP data: variants, images, category, in-stock boolean | 60 s, tag `product:{id}` |
| `GET` | `/api/v1/products/{slug}/availability` | `{ variants: [{ id, inStock }] }` | `no-store` |
| `GET` | `/api/v1/categories` | Active category tree | 5 min, tag `catalog` |
| `GET` | `/api/v1/search/suggest?q=` | Up to 8 suggestions | 60 s |
| `GET` | `/api/v1/banners` | Active hero banners | 60 s |
| `GET` | `/api/v1/geo/divisions` | Divisions | 1 day |
| `GET` | `/api/v1/geo/districts?divisionId=` | Districts | 1 day |
| `GET` | `/api/v1/geo/upazilas?districtId=` | Upazilas | 1 day |
| `POST` | `/api/v1/checkout/quote` | Server-computed line prices, district fee, free-over threshold; no order or stock numbers | `no-store` |
| `POST` | `/api/v1/checkout/order` | Create COD order; `Idempotency-Key`, Turnstile, server totals, atomic reservation | `no-store` |
| `GET` | `/api/v1/orders/{orderNumber}?key=` | Confirmation data; access-key hash, no full phone | `no-store` |
| `POST` | `/api/v1/orders/track` | Order number + phone | `no-store` |
| `GET` | `/api/og/product/{slug}` | 1200×630 PNG | 1 day |
| `GET` | `/api/health` | DB/version health | `no-store` |

**Public responses never include `on_hand`, `reserved`, or `available`.** Only `inStock: boolean`.

### 4.1 Checkout request

```json
{
  "items": [
    { "variantId": "uuid", "qty": 1 },
    { "variantId": "uuid", "qty": 2 }
  ],
  "customer": {
    "name": "Rahim Uddin",
    "phone": "01812345678",
    "email": "rahim@example.com"
  },
  "address": {
    "divisionId": "uuid",
    "districtId": "uuid",
    "upazilaId": "uuid",
    "area": "Agrabad",
    "addressLine": "House 12, Road 3, Block B",
    "landmark": "Near Wellpark",
    "postcode": "4100"
  },
  "note": "Call before delivery",
  "turnstileToken": "token",
  "consent": { "analytics": true, "marketing": false },
  "attribution": {
    "source": "facebook",
    "utmSource": "facebook",
    "utmMedium": "paid_social",
    "utmCampaign": "nov-accessories",
    "fbclid": "..."
  }
}
```

Header: `Idempotency-Key: <uuid>`.

Response `201` (or `200` for existing key):

```json
{
  "data": {
    "orderNumber": "TC-20261125-0007",
    "accessKey": "random-url-safe-key",
    "status": "pending",
    "totalMinor": 259800,
    "currency": "BDT",
    "reservationExpiresAt": "2026-11-28T10:15:30.000Z"
  },
  "meta": { "created": true }
}
```

The `accessKey` is returned only here and in the redirect. Never log it or send it to analytics.

### 4.2 Track order

`POST /api/v1/orders/track` (POST to keep the phone out of URLs):

```json
{ "orderNumber": "TC-20261125-0007", "phone": "01812345678" }
```

Returns status timeline, items, and masked address. No stock counts.

## 5. Admin endpoints

### 5.1 Session/dashboard

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/me` | Any staff | User/role/permissions |
| `GET` | `/api/v1/admin/events` | Orders view (Worker filtered) | SSE stream (`order.created`, `order.updated`, `order.alert`) |

SSE: `text/event-stream`, heartbeat 25 s, `Last-Event-ID` reconnect (up to 100 events), `no-store`, bypass Cloudflare cache. The dashboard page reads counts server-side; no separate dashboard API yet.

### 5.2 Orders

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/orders` | Orders view (Worker scoped) | `status`, `q`, `page`, `pageSize` |
| `GET` | `/api/v1/admin/orders/{id}` | Orders view (Worker scoped) | Detail + items + events + notes |
| `PATCH` | `/api/v1/admin/orders/{id}` | `orders.edit_customer` | Correct name, phone, email, and address before shipping; recomputes the delivery fee |
| `POST` | `/api/v1/admin/orders/{id}/transitions` | Per state matrix | CAS status transition |
| `POST` | `/api/v1/admin/orders/{id}/notes` | Orders notes | Add note |
| `POST` | `/api/v1/admin/orders/{id}/extend-ship-by` | Owner/Manager | One 24 h extension, reason required |

Customer edits, resend-email, CSV export, and a dedicated packing-slip endpoint are deferred to later work packages. The detail page has a browser print action.

**Customer-detail correction:** `PATCH /api/v1/admin/orders/{id}` accepts
`version` (the value rendered on the page), the customer fields, the
division/district/thana IDs, and a required `reason`. It is refused once the
order is `shipped` or later, and it uses the version as a compare-and-swap so a
concurrent transition cannot be overwritten. The delivery fee is recomputed
server-side from the new district (including the free-delivery threshold), so
the client never sends money. Each accepted change writes an `order_events`
row (`kind: customer_details_updated`) and an `audit_log` row with the before
and after values.

**Transition request:**

```json
{
  "toStatus": "confirmed",
  "expectedStatus": "pending",
  "note": "Customer confirmed by phone",
  "reason": null,
  "courierName": null,
  "trackingCode": null,
  "returnCondition": null
}
```

Rules:
- `expectedStatus` is required; mismatch with the current status → 409 `STALE_STATUS`.
- `reason` required for `cancelled`, `failed`, `returned`, and staff `expired`.
- `returnCondition` (`sellable`/`damaged`) required for `returned`.
- `courierName` required for `shipped` (use “In-house” for self-delivery).
- If `toStatus === current`, return 200 unchanged (idempotent double-click).
- Illegal transition → 409 `INVALID_TRANSITION`.
- Missing permission or Worker scope → 403 or 404 respectively.
- Every accepted transition writes `order_events`, `audit_log`, and the required stock ledger rows in the same transaction.

### 5.3 Delivery, products, images, categories, banners

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/delivery` | Delivery view | Confirmed/ready queue |
| `GET` | `/api/v1/admin/delivery/export?status=ready\|confirmed` | Delivery export | Safe CSV; audited, no-store |
| `POST` | `/api/v1/admin/delivery/ship` | Orders fulfil | Bulk ready→shipped; partial results |
| `GET` | `/api/v1/admin/products` | Owner/Manager | List/filter |
| `POST` | `/api/v1/admin/products` | Owner/Manager | Create draft |
| `GET` | `/api/v1/admin/products/{id}` | Owner/Manager/Worker (read) | Edit payload |
| `PATCH` | `/api/v1/admin/products/{id}` | Owner/Manager | Update |
| `POST` | `/api/v1/admin/products/{id}/publish` | Owner/Manager | Validate/publish |
| `POST` | `/api/v1/admin/products/{id}/archive` | Owner/Manager | Archive |
| `DELETE` | `/api/v1/admin/products/{id}` | Owner | Only if no orders |
| `POST` | `/api/v1/admin/products/{id}/images` | Owner/Manager/Worker | Multipart (max 10 × 8 MB) |
| `PATCH` | `/api/v1/admin/products/{id}/images/reorder` | Owner/Manager/Worker | Order |
| `PATCH` | `/api/v1/admin/products/{id}/images/{imageId}` | Owner/Manager/Worker | Alt/primary/variant |
| `DELETE` | `/api/v1/admin/products/{id}/images/{imageId}` | Owner/Manager | Delete R2 objects |
| `POST` | `/api/v1/admin/products/{id}/variants` | Owner/Manager | Add variant |
| `PATCH` | `/api/v1/admin/products/{id}/variants/{variantId}` | Owner/Manager | Update |
| `DELETE` | `/api/v1/admin/products/{id}/variants/{variantId}` | Owner/Manager | Archive/delete if no orders |
| `GET` | `/api/v1/admin/categories` | Owner/Manager | Tree |
| `POST` | `/api/v1/admin/categories` | Owner/Manager | Create |
| `PATCH` | `/api/v1/admin/categories/{id}` | Owner/Manager | Update/reorder |
| `DELETE` | `/api/v1/admin/categories/{id}` | Owner | Only if empty |

Category creation accepts optional `parentId`, `description`, and `isActive`
(defaults true). If `slug` is omitted and the name contains no Latin characters
(for example a Bangla-only name), a safe fallback slug such as
`category-a1b2c3d4` is generated. Products can also create a category inline
from the product create/edit form using the same endpoint.
| `GET` | `/api/v1/admin/banners` | Owner/Manager | List |
| `POST` | `/api/v1/admin/banners` | Owner/Manager | Create |
| `PATCH` | `/api/v1/admin/banners/{id}` | Owner/Manager | Update/reorder |
| `DELETE` | `/api/v1/admin/banners/{id}` | Owner/Manager | Delete |

Product create:

```json
{
  "name": "Anker 20W USB-C Charger",
  "slug": "anker-20w-usb-c-charger",
  "categoryId": "uuid",
  "brand": "Anker",
  "shortDescription": "Compact 20W fast charger.",
  "description": "<p>...</p>",
  "status": "DRAFT",
  "isFeatured": true,
  "seoTitle": "...",
  "seoDescription": "...",
  "variants": [
    {
      "sku": "ANK-20W-WHT",
      "title": "White",
      "options": { "color": "White" },
      "priceMinor": 129900,
      "compareAtPriceMinor": 159900,
      "weightGrams": 120,
      "isActive": true,
      "openingStockQty": 3
    }
  ]
}
```

`variants[].openingStockQty` (optional, create only) sets each variant's opening
inventory and writes an `initial` stock-ledger row when greater than 0. If it
is omitted, the legacy `availability.stockQty` applies to the first variant
only. Color variants use the color name as `title` and `options: { "color": ... }`.


Store notice settings:

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/settings/cart-notice` | `settings.manage` | Read the always-visible cart/checkout notice |
| `PATCH` | `/api/v1/admin/settings/cart-notice` | `settings.manage` | Update the notice text (UTF-8/Bangla supported; max 500 chars) |

The notice is stored in `settings` under `store.cart_notice` and falls back to
the delivery-charge non-refundable notice until edited. It is rendered on the
cart page, cart drawer and checkout page.

### 5.4 Inventory

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/inventory` | Inventory view | On hand/reserved/available, low-stock filter, search |
| `GET` | `/api/v1/admin/inventory/{variantId}` | Inventory view | Variant stock + latest 100 ledger rows |
| `POST` | `/api/v1/admin/inventory/{variantId}/adjustments` | Restock (positive) / adjust (negative) | Delta + reason; `Idempotency-Key` required |

```json
{ "delta": 10, "reason": "Supplier delivery — INV-1042", "type": "restock" }
```

Negative delta that would make `on_hand < reserved` → 409 `INSUFFICIENT_STOCK`. Duplicate idempotency key returns the existing ledger row with 200. No “set to N.”

### 5.5 Reports, staff, settings, audit, email

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/reports/summary?from=&to=` | Owner/Manager | Orders, confirmed/delivered revenue, AOV, cancellation |
| `GET` | `/api/v1/admin/reports/sales?from=&to=&groupBy=day` | Owner/Manager | Time series |
| `GET` | `/api/v1/admin/reports/top-products?from=&to=&by=qty|revenue` | Owner/Manager | Top products |
| `GET` | `/api/v1/admin/reports/low-stock` | Owner/Manager | Low stock |
| `GET` | `/api/v1/admin/reports/cancellations?from=&to=` | Owner/Manager | Reasons |
| `GET` | `/api/v1/admin/staff` | Owner | Staff list + staff audit log |
| `POST` | `/api/v1/admin/staff` | Owner | Create staff with one-time temporary password; forces password change |
| `POST` | `/api/v1/admin/staff/invite` | Owner | Invite + role (one-time link, 48h) |
| `PATCH` | `/api/v1/admin/staff/{id}` | Owner | Role/status; last-owner + self-change protection; revokes sessions |
| `POST` | `/api/v1/admin/staff/{id}/reset-password` | Owner | New temporary password, forces change, revokes sessions (not self) |
| `POST` | `/api/v1/admin/staff/{id}/reset-sessions` | Owner | Revoke sessions |
| `POST` | `/api/v1/admin/staff/{id}/reset-2fa` | Owner | Reset TOTP, revokes sessions, forces re-enrollment (not self) |
| `POST` | `/api/v1/auth/change-password` | Staff session | Current + new password (12+ chars); clears forced-change flag; revokes other sessions |
| `GET` | `/api/v1/auth/session` | Staff session | Current user; rejected with 403 `PASSWORD_CHANGE_REQUIRED` while forced change is pending |
| `GET` | `/api/v1/admin/settings` | Owner | Settings (secrets masked) |
| `PATCH` | `/api/v1/admin/settings` | Owner | Whitelisted keys |
| `GET` | `/api/v1/admin/audit-log` | Owner | Filter by actor/entity/action/date |
| `GET` | `/api/v1/admin/reports?from&to` | Reports view (Moderator counts only) | Cards, daily series, revenue, top products, low stock |
| `GET` | `/api/v1/admin/reports/export?from&to` | Reports view | CSV for permitted data; no PII |
| `GET` | `/api/v1/admin/emails` | Owner/Manager | Email outbox, status/search |
| `POST` | `/api/v1/admin/emails/{id}/resend` | Owner/Manager | Requeue a non-suppressed email |

## 6. Webhooks and health

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/webhooks/email` | Resend/Svix signature | Bounce/complaint/failed |
| `POST` | `/api/webhooks/payments/{provider}` | Signature (P2) | Payment status |
| `POST` | `/api/webhooks/courier/{provider}` | Shared secret/signature (P2) | Delivery status |
| `GET` | `/api/health` | Public | DB/version health |

No internal cron HTTP endpoints at launch; the pg-boss worker runs as a separate process (`pnpm worker`). Backups run via systemd.

## 7. Rate limits

| Endpoint | Limit | Key |
|---|---|---|
| `POST /checkout/order` | 5/h + 2/min burst | IP |
| `POST /checkout/order` | 3/h | normalized phone |
| `POST /checkout/quote` | 60/min | IP |
| `GET /search/suggest` | 60/min | IP |
| `GET /products` | 120/min | IP |
| Staff login | 10/15 min IP + account lockout | IP + email |
| 2FA verify | 20/min | IP |
| Invitation accept | 10/min | IP |
| Admin APIs | 300/min | IP |
| Order confirmation | 30/min | IP |

`429` includes `Retry-After` where the route uses the shared limiter. Cloudflare adds coarse limits/WAF. Rate limits are in-process until the shared-store scaling trigger.

## 8. Idempotency and concurrency

- Checkout: unique `orders.idempotency_key`; duplicate returns the existing order.
- Transitions: `expectedStatus` + `expectedVersion`; CAS update; retry with same target is a no-op.
- Stock: conditional `UPDATE`; ledger unique keys.
- Outbox: `dedupe_key` prevents duplicate email.
- Webhooks: provider event id stored in `webhook_events` (P2).

## 9. OpenAPI

Zod schemas in `src/modules/*/schemas.ts`; generate `docs/api/openapi.json` in CI. Every endpoint: auth, validation, error codes, rate limit, audit, integration test.
