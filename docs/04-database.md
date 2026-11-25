# 04. Database design

**Engine:** PostgreSQL 16.
**ORM:** Drizzle ORM + drizzle-kit.
**Migrations:** expand-only; never `drizzle-kit push` in staging/production.
**Money:** integer poisha in `*_minor` columns.
**Time:** `timestamptz`, UTC; render Asia/Dhaka.

## 1. Extensions and conventions

```sql
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

- Table names `snake_case`, plural.
- Primary keys `uuid` with `gen_random_uuid()`, except append-only logs/ledger use `bigserial`.
- Emails use `citext`.
- Soft delete catalogue/staff (`deleted_at`); never delete orders, order events, stock ledger, or audit rows.
- `created_at`/`updated_at` are `not null default now()`.
- `orders` and `inventory` use a `version` integer for optimistic concurrency.
- All FKs have explicit `ON DELETE` behaviour.
- Application writes go through module services; no ad-hoc SQL in components.

## 2. Enums

```sql
CREATE TYPE staff_role AS ENUM ('OWNER','MANAGER','MODERATOR','WORKER');
CREATE TYPE staff_status AS ENUM ('INVITED','ACTIVE','SUSPENDED');
CREATE TYPE product_status AS ENUM ('DRAFT','ACTIVE','ARCHIVED');
CREATE TYPE order_status AS ENUM (
  'pending','contacted','confirmed','ready','shipped',
  'delivered','cancelled','failed','returned','expired'
);
CREATE TYPE payment_method AS ENUM ('cod','bkash','sslcommerz');
CREATE TYPE payment_status AS ENUM (
  'cod_pending','cod_collected','paid','refunded','failed'
);
CREATE TYPE stock_ledger_type AS ENUM (
  'initial','reserve','confirm_lock','ship_deduct','release',
  'return_restock','restock','adjustment','damage'
);
CREATE TYPE email_status AS ENUM ('pending','sent','failed','bounced','suppressed');
CREATE TYPE order_source AS ENUM ('facebook','direct','google','other');
```

## 3. Staff and audit

### `users`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` |
| `name` | `text` | not null |
| `email` | `citext` | not null, unique |
| `email_verified` | `boolean` | not null default false |
| `password_hash` | `text` | not null; argon2id |
| `role` | `staff_role` | not null default `'MODERATOR'` |
| `status` | `staff_status` | not null default `'INVITED'` |
| `two_factor_secret_encrypted` | `text` | nullable; AES-256-GCM |
| `two_factor_enabled` | `boolean` | not null default false |
| `recovery_codes_encrypted` | `text` | nullable; encrypted JSON of hashed codes |
| `last_login_at` | `timestamptz` | nullable |
| `failed_login_count` | `integer` | not null default 0 |
| `locked_until` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | not null default now() |
| `updated_at` | `timestamptz` | not null default now() |
| `deleted_at` | `timestamptz` | nullable |

Indexes: unique `(email)`, `(role, status)`, partial `(status) WHERE deleted_at IS NULL`.

### `sessions`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | FK → users, ON DELETE CASCADE |
| `token_hash` | `text` | not null, unique (SHA-256 of random token) |
| `two_factor_verified` | `boolean` | not null default false; false = pending 2FA |
| `expires_at` | `timestamptz` | not null |
| `ip` | `inet` | nullable |
| `user_agent` | `text` | nullable |
| `created_at` | `timestamptz` | not null default now() |
| `last_used_at` | `timestamptz` | not null default now() |

Indexes: unique `(token_hash)`, `(user_id)`, `(expires_at)`.

### `staff_invitations`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `email` | `citext` | not null |
| `role` | `staff_role` | not null |
| `token_hash` | `text` | not null, unique |
| `invited_by` | `uuid` | FK → users, ON DELETE SET NULL |
| `expires_at` | `timestamptz` | not null |
| `accepted_at` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | not null default now() |

Indexes: `(email)`, `(expires_at)`. Invitations expire in 48 h.

### `audit_log` (append-only)

| Column | Type | Constraints |
|---|---|---|
| `id` | `bigserial` | PK |
| `actor_id` | `uuid` | FK → users, ON DELETE SET NULL; null = system |
| `actor_role` | `staff_role` | nullable snapshot |
| `action` | `text` | not null, e.g. `order.confirm` |
| `entity_type` | `text` | not null |
| `entity_id` | `text` | not null |
| `before` | `jsonb` | nullable |
| `after` | `jsonb` | nullable |
| `ip` | `inet` | nullable |
| `user_agent` | `text` | nullable |
| `request_id` | `text` | nullable |
| `created_at` | `timestamptz` | not null default now() |

Indexes: `(actor_id, created_at DESC)`, `(entity_type, entity_id, created_at DESC)`, `(action, created_at DESC)`.

## 4. Catalogue

### `categories`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `parent_id` | `uuid` | FK → categories, ON DELETE SET NULL |
| `name` | `text` | not null |
| `slug` | `citext` | not null, unique |
| `description` | `text` | nullable |
| `image_key` | `text` | nullable R2 key |
| `sort_order` | `integer` | not null default 0 |
| `is_active` | `boolean` | not null default true |
| `seo_title` | `text` | nullable |
| `seo_description` | `text` | nullable |
| `created_at` | `timestamptz` | not null default now() |
| `updated_at` | `timestamptz` | not null default now() |
| `deleted_at` | `timestamptz` | nullable |

Indexes: unique `(slug)`, `(parent_id, sort_order)`, `(is_active)`.

### `products`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `category_id` | `uuid` | FK → categories, ON DELETE RESTRICT |
| `name` | `text` | not null |
| `slug` | `citext` | not null, unique |
| `brand` | `text` | nullable |
| `short_description` | `text` | nullable |
| `description` | `text` | nullable; sanitized HTML/Markdown |
| `status` | `product_status` | not null default `'DRAFT'` |
| `is_featured` | `boolean` | not null default false |
| `seo_title` | `text` | nullable |
| `seo_description` | `text` | nullable |
| `search_vector` | `tsvector` | generated stored; see below |
| `created_by` | `uuid` | FK → users, ON DELETE SET NULL |
| `updated_by` | `uuid` | FK → users, ON DELETE SET NULL |
| `published_at` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | not null default now() |
| `updated_at` | `timestamptz` | not null default now() |
| `deleted_at` | `timestamptz` | nullable |

Generated search column:

```sql
search_vector tsvector GENERATED ALWAYS AS (
  to_tsvector('simple',
    coalesce(name,'') || ' ' ||
    coalesce(brand,'') || ' ' ||
    coalesce(short_description,'')
  )
) STORED
```

Indexes: unique `(slug)`, `(category_id, status)`, `(status, published_at DESC)`, partial `(is_featured) WHERE status='ACTIVE' AND deleted_at IS NULL`, GIN `(search_vector)`, `(brand)`, `(created_at DESC)`.

### `product_variants`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `product_id` | `uuid` | FK → products, ON DELETE CASCADE |
| `sku` | `text` | not null, unique |
| `title` | `text` | not null, e.g. `Black / M` |
| `options` | `jsonb` | not null default `'{}'` |
| `option_signature` | `text` | not null; canonical key/value string |
| `price_minor` | `integer` | not null, check `>= 0` |
| `compare_at_price_minor` | `integer` | nullable, check `IS NULL OR >= price_minor` |
| `cost_minor` | `integer` | nullable, admin-only, check `>= 0` |
| `weight_grams` | `integer` | not null default 0 |
| `is_active` | `boolean` | not null default true |
| `sort_order` | `integer` | not null default 0 |
| `created_at` | `timestamptz` | not null default now() |
| `updated_at` | `timestamptz` | not null default now() |

Indexes: unique `(sku)`, unique `(product_id, option_signature)`, `(product_id, sort_order)`, `(price_minor)`.

Every product has at least one variant, even single-variant products.

### `product_images`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `product_id` | `uuid` | FK → products, ON DELETE CASCADE |
| `variant_id` | `uuid` | FK → product_variants, ON DELETE SET NULL |
| `r2_key` | `text` | not null; original key |
| `base_url` | `text` | not null; CDN base URL |
| `alt` | `text` | not null default `''` |
| `width` | `integer` | not null |
| `height` | `integer` | not null |
| `blur_hash` | `text` | nullable |
| `sort_order` | `integer` | not null default 0 |
| `is_primary` | `boolean` | not null default false |
| `created_at` | `timestamptz` | not null default now() |

Indexes: `(product_id, sort_order)`, `(variant_id)`, partial unique `(product_id) WHERE is_primary`.

Variant URLs are derived: `products/{productId}/{imageId}/400.avif`, `800.avif`, `1600.avif`, `2400.avif`, plus WebP fallbacks.

### `banners`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `title` | `text` | not null |
| `subtitle` | `text` | nullable |
| `image_key` | `text` | not null |
| `mobile_image_key` | `text` | nullable |
| `href` | `text` | not null |
| `sort_order` | `integer` | not null default 0 |
| `is_active` | `boolean` | not null default true |
| `starts_at` | `timestamptz` | nullable |
| `ends_at` | `timestamptz` | nullable |
| `created_at` | `timestamptz` | not null default now() |
| `updated_at` | `timestamptz` | not null default now() |

Index `(is_active, sort_order)`.

## 5. Inventory

### `inventory`

| Column | Type | Constraints |
|---|---|---|
| `variant_id` | `uuid` | PK, FK → product_variants, ON DELETE CASCADE |
| `on_hand` | `integer` | not null default 0, check `>= 0` |
| `reserved` | `integer` | not null default 0, check `>= 0` |
| `available` | `integer` | generated stored `on_hand - reserved`, check via table `reserved <= on_hand` |
| `low_stock_threshold` | `integer` | not null default 5, check `>= 0` |
| `version` | `integer` | not null default 0 |
| `updated_at` | `timestamptz` | not null default now() |

Table check: `CHECK (reserved <= on_hand)`.

Indexes: `(available)`, partial `(variant_id) WHERE available <= low_stock_threshold`.

### `stock_ledger` (append-only)

| Column | Type | Constraints |
|---|---|---|
| `id` | `bigserial` | PK |
| `variant_id` | `uuid` | FK → product_variants, ON DELETE RESTRICT |
| `order_id` | `uuid` | FK → orders, ON DELETE SET NULL |
| `type` | `stock_ledger_type` | not null |
| `qty` | `integer` | not null, check `> 0` |
| `on_hand_delta` | `integer` | not null |
| `reserved_delta` | `integer` | not null |
| `reason` | `text` | nullable for system; required for manual |
| `actor_id` | `uuid` | FK → users, ON DELETE SET NULL; null = system |
| `idempotency_key` | `text` | nullable, unique |
| `created_at` | `timestamptz` | not null default now() |

Indexes: `(variant_id, created_at DESC)`, `(order_id)`, `(type, created_at DESC)`, unique `(idempotency_key)`.

The ledger is the audit trail. `inventory` is the projection. Nightly reconciliation checks projection vs ledger.

## 6. Orders

### `orders`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `order_number` | `text` | not null, unique, `CK-YYYYMMDD-####` |
| `status` | `order_status` | not null default `'pending'` |
| `payment_method` | `payment_method` | not null default `'cod'` |
| `payment_status` | `payment_status` | not null default `'cod_pending'` |
| `customer_name` | `text` | not null |
| `customer_phone` | `text` | not null; normalized `+8801XXXXXXXXX` |
| `customer_email` | `citext` | nullable |
| `division_id` | `uuid` | FK → divisions, ON DELETE SET NULL |
| `district_id` | `uuid` | FK → districts, ON DELETE SET NULL |
| `upazila_id` | `uuid` | FK → upazilas, ON DELETE SET NULL |
| `division_name` | `text` | not null snapshot |
| `district_name` | `text` | not null snapshot |
| `upazila_name` | `text` | not null snapshot |
| `area` | `text` | nullable |
| `address_line` | `text` | not null |
| `landmark` | `text` | nullable |
| `postcode` | `text` | nullable |
| `customer_note` | `text` | nullable |
| `admin_note` | `text` | nullable |
| `subtotal_minor` | `integer` | not null, check `>= 0` |
| `discount_minor` | `integer` | not null default 0, check `>= 0` |
| `delivery_fee_minor` | `integer` | not null default 0, check `>= 0` |
| `total_minor` | `integer` | not null, check `>= 0` |
| `currency` | `char(3)` | not null default `'BDT'` |
| `item_count` | `integer` | not null, check `> 0` |
| `source` | `order_source` | not null default `'other'` |
| `utm_source` | `text` | nullable |
| `utm_medium` | `text` | nullable |
| `utm_campaign` | `text` | nullable |
| `utm_content` | `text` | nullable |
| `utm_term` | `text` | nullable |
| `fbclid` | `text` | nullable |
| `ip` | `inet` | nullable |
| `user_agent` | `text` | nullable |
| `idempotency_key` | `text` | not null, unique |
| `access_key_hash` | `text` | not null |
| `reservation_expires_at` | `timestamptz` | not null |
| `ship_by` | `timestamptz` | nullable |
| `confirmed_at` | `timestamptz` | nullable |
| `ready_at` | `timestamptz` | nullable |
| `shipped_at` | `timestamptz` | nullable |
| `delivered_at` | `timestamptz` | nullable |
| `failed_at` | `timestamptz` | nullable |
| `cancelled_at` | `timestamptz` | nullable |
| `returned_at` | `timestamptz` | nullable |
| `cancelled_reason` | `text` | nullable |
| `courier_name` | `text` | nullable |
| `tracking_code` | `text` | nullable |
| `version` | `integer` | not null default 0 |
| `created_at` | `timestamptz` | not null default now() |
| `updated_at` | `timestamptz` | not null default now() |

Checks:
- `total_minor = subtotal_minor - discount_minor + delivery_fee_minor`
- `customer_phone ~ '^\+8801[3-9][0-9]{8}$'`
- `customer_email IS NULL OR customer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'`

Indexes:
- unique `(order_number)`, unique `(idempotency_key)`
- `(status, created_at DESC)`
- `(created_at DESC)`
- `(customer_phone)`
- `(district_id)`
- `(updated_at DESC, id)` for SSE/backfill
- partial `(reservation_expires_at) WHERE status IN ('pending','contacted')`
- partial `(ship_by) WHERE status IN ('confirmed','ready')`

### `order_items`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `order_id` | `uuid` | FK → orders, ON DELETE CASCADE |
| `variant_id` | `uuid` | FK → product_variants, ON DELETE SET NULL |
| `product_snapshot` | `jsonb` | not null: name, slug, image, brand, options, sku |
| `sku` | `text` | not null snapshot |
| `unit_price_minor` | `integer` | not null, check `>= 0` |
| `qty` | `integer` | not null, check `> 0` |
| `line_total_minor` | `integer` | not null, check `= unit_price_minor * qty` |
| `created_at` | `timestamptz` | not null default now() |

Indexes: `(order_id)`, `(variant_id)`.

### `order_events`

| Column | Type | Constraints |
|---|---|---|
| `id` | `bigserial` | PK |
| `order_id` | `uuid` | FK → orders, ON DELETE CASCADE |
| `from_status` | `order_status` | nullable |
| `to_status` | `order_status` | not null |
| `actor_id` | `uuid` | FK → users, ON DELETE SET NULL; null = system |
| `note` | `text` | nullable |
| `metadata` | `jsonb` | not null default `'{}'` |
| `created_at` | `timestamptz` | not null default now() |

Index `(order_id, created_at ASC)`. Every transition inserts exactly one row.

### `order_notes`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `order_id` | `uuid` | FK → orders, ON DELETE CASCADE |
| `author_id` | `uuid` | FK → users, ON DELETE SET NULL |
| `body` | `text` | not null |
| `is_pinned` | `boolean` | not null default false |
| `created_at` | `timestamptz` | not null default now() |

Index `(order_id, created_at DESC)`.

## 7. Geo, delivery, settings

### `divisions`

`id uuid PK`, `name text not null`, `bn_name text`, `code text unique not null`.

### `districts`

`id uuid PK`, `division_id uuid FK`, `name text`, `bn_name text`, `code text unique`.

Index `(division_id, name)`.

### `upazilas`

`id uuid PK`, `district_id uuid FK`, `name text`, `bn_name text`, `code text unique`.

Index `(district_id, name)`.

### `delivery_rates`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `district_id` | `uuid` | unique, FK → districts |
| `fee_minor` | `integer` | not null, check `>= 0` |
| `free_over_minor` | `integer` | nullable, check `>= 0` |
| `is_active` | `boolean` | not null default true |
| `updated_at` | `timestamptz` | not null default now() |

### `settings`

`key text PK`, `value jsonb not null`, `description text`, `updated_by uuid FK`, `updated_at timestamptz`.

Seeded keys: `store.name`, `store.phone`, `store.address`, `store.facebook_url`, `checkout.reservation_ttl_hours` (72), `checkout.max_qty_per_line` (5), `checkout.max_items_per_order` (20), `inventory.low_stock_threshold` (5), `delivery.free_over_minor`, `email.from_name`, `email.from_address`, `analytics.meta_pixel_id`, `analytics.ga4_id`, `features.online_payment` (false).

## 8. Notifications

### `email_outbox`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `order_id` | `uuid` | FK → orders, ON DELETE SET NULL |
| `to_email` | `citext` | not null |
| `template` | `text` | not null |
| `payload` | `jsonb` | not null |
| `dedupe_key` | `text` | not null, unique |
| `status` | `email_status` | not null default `'pending'` |
| `attempts` | `integer` | not null default 0 |
| `next_attempt_at` | `timestamptz` | not null default now() |
| `last_error` | `text` | nullable |
| `provider_message_id` | `text` | nullable |
| `created_at` | `timestamptz` | not null default now() |
| `sent_at` | `timestamptz` | nullable |

Indexes: `(status, next_attempt_at)`, `(order_id)`, unique `(dedupe_key)`.

Retries: 1 min → 5 min → 15 min → 1 h → 6 h; max 6; then failed + alert.

## 9. ER diagram

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : has
  USERS ||--o{ STAFF_INVITATIONS : invites
  USERS ||--o{ AUDIT_LOG : acts
  CATEGORIES ||--o{ PRODUCTS : contains
  CATEGORIES ||--o{ CATEGORIES : parent
  PRODUCTS ||--o{ PRODUCT_VARIANTS : has
  PRODUCTS ||--o{ PRODUCT_IMAGES : has
  PRODUCT_VARIANTS ||--|| INVENTORY : tracks
  PRODUCT_VARIANTS ||--o{ STOCK_LEDGER : ledger
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDERS ||--o{ ORDER_EVENTS : timeline
  ORDERS ||--o{ ORDER_NOTES : notes
  ORDERS ||--o{ STOCK_LEDGER : causes
  ORDERS ||--o{ EMAIL_OUTBOX : emails
  DIVISIONS ||--o{ DISTRICTS : has
  DISTRICTS ||--o{ UPAZILAS : has
  DISTRICTS ||--o{ DELIVERY_RATES : priced
```

## 10. Order number and access key

- `order_number`: `CK-YYYYMMDD-####` from a PostgreSQL sequence, formatted in Asia/Dhaka.
- `idempotency_key`: generated once per checkout; unique index.
- `access_key_hash`: SHA-256 of a 32-byte random key returned only in the confirmation redirect. The raw key is never stored or logged.
- Confirmation URL: `/order/{orderNumber}?key={accessKey}`. Tracking requires order number + phone.

## 11. Seed data

Idempotent seeds:

1. 8 divisions, 64 districts, 495 upazilas with dataset codes and Bangla names from `bangladesh-geo-data` (MIT). These are stable dataset IDs, not official BBS codes; replace them with a licensed BBS mapping if one becomes available.
2. Delivery rates: Dhaka ৳80, outside ৳130, free over ৳5,000 (configurable).
3. Settings keys.
4. Owner account via CLI (`scripts/create-owner.ts`), not a default password.
5. Demo catalogue for staging only: 8 categories, 20 products, variants, images, stock.

## 12. Expand-only migrations

1. Change `src/db/schema/index.ts` (or the relevant table group under `src/db/schema/`).
2. `pnpm db:generate` → SQL migration.
3. Review the SQL; no destructive statements without approval.
4. Backup production/staging DB.
5. `pnpm db:migrate` as a separate release step (never app startup).
6. Verify; forward-fix or restore. Never edit a deployed migration.

Pattern for breaking changes: add nullable column → backfill → switch reads → drop old column in a later deploy.

## 13. Retention and integrity

- Orders/items/events: 5 years (verify accounting).
- Audit log: 2 years.
- Sessions/verification tokens: purge expired daily.
- Email outbox: 90 days after sent.
- Backups: 30 daily + 12 weekly.
- Nightly reconciliation: `inventory` vs `stock_ledger`; alert on mismatch.
- No direct SQL stock edits. Corrective adjustment with reason + audit.

## 14. Future tables (Phase 2/3)

`payments`, `refunds`, `shipments`, `coupons`, `coupon_redemptions`, `reviews`, `return_requests`, `purchase_orders`, `newsletter_subscribers`, `webhook_events`. Do not create until the corresponding WP starts.
