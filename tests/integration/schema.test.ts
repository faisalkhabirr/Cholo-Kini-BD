import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { Pool } from "pg";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    })
  : null;

let categoryId: string | null = null;
let productId: string | null = null;
let variantId: string | null = null;
let orderId: string | null = null;

async function createVariant() {
  categoryId = randomUUID();
  productId = randomUUID();
  variantId = randomUUID();

  const suffix = randomUUID().slice(0, 8);

  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [categoryId, `Test Category ${suffix}`, `test-category-${suffix}`],
  );

  await pool!.query(
    `insert into products (id, category_id, name, slug, status)
     values ($1, $2, $3, $4, 'ACTIVE')`,
    [productId, categoryId, `Test Product ${suffix}`, `test-product-${suffix}`],
  );

  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, option_signature, price_minor)
     values ($1, $2, $3, 'Default', 'default', 10000)`,
    [variantId, productId, `TEST-${suffix}`],
  );

  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved, low_stock_threshold)
     values ($1, 5, 0, 2)`,
    [variantId],
  );
}

async function createOrder(options?: {
  idempotencyKey?: string;
  totalMinor?: number;
  subtotalMinor?: number;
  discountMinor?: number;
  deliveryFeeMinor?: number;
}) {
  orderId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  const subtotal = options?.subtotalMinor ?? 10000;
  const discount = options?.discountMinor ?? 0;
  const delivery = options?.deliveryFeeMinor ?? 0;
  const total = options?.totalMinor ?? subtotal - discount + delivery;
  const idempotencyKey = options?.idempotencyKey ?? `idem-${suffix}`;

  await pool!.query(
    `insert into orders
       (id, order_number, customer_name, customer_phone, division_name,
        district_name, upazila_name, address_line, subtotal_minor,
        discount_minor, delivery_fee_minor, total_minor, item_count,
        idempotency_key, access_key_hash, reservation_expires_at)
     values ($1, $2, 'Test Customer', '+8801712345678', 'Dhaka',
             'Dhaka', 'Dhanmondi', 'House 1', $3, $4, $5, $6, 1,
             $7, 'test-access-hash', now() + interval '72 hours')`,
    [
      orderId,
      `TEST-${suffix}`,
      subtotal,
      discount,
      delivery,
      total,
      idempotencyKey,
    ],
  );

  return { orderId, idempotencyKey, suffix };
}

async function cleanup() {
  if (orderId) {
    await pool!.query(`delete from orders where id = $1`, [orderId]);
    orderId = null;
  }
  if (variantId) {
    await pool!.query(`delete from stock_ledger where variant_id = $1`, [variantId]);
    await pool!.query(`delete from product_variants where id = $1`, [variantId]);
    variantId = null;
  }
  if (productId) {
    await pool!.query(`delete from product_images where product_id = $1`, [productId]);
    await pool!.query(`delete from products where id = $1`, [productId]);
    productId = null;
  }
  if (categoryId) {
    await pool!.query(`delete from categories where id = $1`, [categoryId]);
    categoryId = null;
  }
}

describe.skipIf(!runIntegration)("schema constraints", () => {
  afterEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("computes available as on_hand - reserved", async () => {
    await createVariant();
    await pool!.query(`update inventory set reserved = 2 where variant_id = $1`, [variantId]);

    const result = await pool!.query<{ available: number }>(
      `select available from inventory where variant_id = $1`,
      [variantId],
    );

    expect(result.rows[0]?.available).toBe(3);
  });

  it("rejects reserved greater than on_hand", async () => {
    await createVariant();

    await expect(
      pool!.query(`update inventory set reserved = 6 where variant_id = $1`, [variantId]),
    ).rejects.toThrow();
  });

  it("rejects a bad order total", async () => {
    await expect(
      createOrder({ subtotalMinor: 10000, totalMinor: 9999 }),
    ).rejects.toThrow();
  });

  it("rejects a bad order item line total", async () => {
    const { orderId: testOrderId } = await createOrder();

    await expect(
      pool!.query(
        `insert into order_items
           (order_id, product_snapshot, sku, unit_price_minor, qty, line_total_minor)
         values ($1, '{}'::jsonb, 'TEST-SKU', 10000, 1, 9999)`,
        [testOrderId],
      ),
    ).rejects.toThrow();
  });

  it("rejects duplicate order idempotency keys", async () => {
    const { idempotencyKey } = await createOrder();

    const secondOrderId = randomUUID();
    await expect(
      pool!.query(
        `insert into orders
           (id, order_number, customer_name, customer_phone, division_name,
            district_name, upazila_name, address_line, subtotal_minor,
            total_minor, item_count, idempotency_key, access_key_hash,
            reservation_expires_at)
         values ($1, $2, 'Test Customer', '+8801712345678', 'Dhaka',
                 'Dhaka', 'Dhanmondi', 'House 2', 10000, 10000, 1,
                 $3, 'test-access-hash', now() + interval '72 hours')`,
        [secondOrderId, `TEST-${randomUUID().slice(0, 8)}`, idempotencyKey],
      ),
    ).rejects.toThrow();
  });

  it("rejects duplicate stock ledger idempotency keys", async () => {
    await createVariant();
    const ledgerKey = `ledger-${randomUUID()}`;

    await pool!.query(
      `insert into stock_ledger
         (variant_id, type, qty, on_hand_delta, reserved_delta, idempotency_key)
       values ($1, 'reserve', 1, 0, 1, $2)`,
      [variantId, ledgerKey],
    );

    await expect(
      pool!.query(
        `insert into stock_ledger
           (variant_id, type, qty, on_hand_delta, reserved_delta, idempotency_key)
         values ($1, 'reserve', 1, 0, 1, $2)`,
        [variantId, ledgerKey],
      ),
    ).rejects.toThrow();
  });

  it("allows only one primary image per product", async () => {
    await createVariant();

    await pool!.query(
      `insert into product_images
         (product_id, r2_key, base_url, width, height, is_primary)
       values ($1, 'test/1.jpg', 'https://cdn.test/1', 1000, 1000, true)`,
      [productId],
    );

    await expect(
      pool!.query(
        `insert into product_images
           (product_id, r2_key, base_url, width, height, is_primary)
         values ($1, 'test/2.jpg', 'https://cdn.test/2', 1000, 1000, true)`,
        [productId],
      ),
    ).rejects.toThrow();
  });

  it("rejects an invalid product status", async () => {
    await createVariant();

    await expect(
      pool!.query(
        `insert into products (category_id, name, slug, status)
         values ($1, 'Bad Status', $2, 'BOGUS')`,
        [categoryId, `bad-status-${randomUUID().slice(0, 8)}`],
      ),
    ).rejects.toThrow();
  });
});
