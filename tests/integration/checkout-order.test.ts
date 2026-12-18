import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deriveOrderAccessKey, verifyOrderAccessKey } from "@/lib/order-access-key";
import { sendPurchaseAnalytics } from "@/modules/analytics/purchase";
import type { CheckoutOrderInput } from "@/modules/checkout/schemas";
import { createOrder } from "@/modules/checkout/service";
import { getOrderConfirmation } from "@/modules/orders/service";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  : null;

const suffix = randomUUID().slice(0, 8);
const ids = {
  division: randomUUID(),
  district: randomUUID(),
  upazila: randomUUID(),
  category: randomUUID(),
  product: randomUUID(),
  variantA: randomUUID(),
  variantFree: randomUUID(),
  variantOut: randomUUID(),
  variantIdem: randomUUID(),
  variantRollbackA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  variantRollbackB: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  variantLast: randomUUID(),
};

const idempotencyKeys: string[] = [];

function newKey(): string {
  const key = randomUUID();
  idempotencyKeys.push(key);
  return key;
}

function orderInput(overrides: {
  key: string;
  items: CheckoutOrderInput["items"];
  email?: string;
  city?: string;
  shippingMethod?: CheckoutOrderInput["shippingMethod"];
  attribution?: CheckoutOrderInput["attribution"];
}): CheckoutOrderInput & { idempotencyKey: string } {
  return {
    idempotencyKey: overrides.key,
    items: overrides.items,
    customer: {
      name: "Rahim Uddin",
      phone: "01812 345678",
      email: overrides.email ?? "buyer@orders.test.local",
    },
    address: {
      addressLine: "House 12, Road 3, Block B",
      city: overrides.city ?? "Chattogram",
      postcode: "4100",
    },
    shippingMethod: overrides.shippingMethod ?? "inside_ctg",
    note: "Call before delivery",
    turnstileToken: "test-token",
    attribution: overrides.attribution,
    consent: { analytics: true, marketing: false },
  };
}

async function seed() {
  await pool!.query(
    `insert into divisions (id, name, code) values ($1, $2, $3)`,
    [ids.division, `Order Division ${suffix}`, `OD-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district, ids.division, `Order District ${suffix}`, `ODI-${suffix}`],
  );
  await pool!.query(
    `insert into upazilas (id, district_id, name, code) values ($1, $2, $3, $4)`,
    [ids.upazila, ids.district, `Order Upazila ${suffix}`, `OU-${suffix}`],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 8000, 500000, true)`,
    [ids.district],
  );
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Order ${suffix}`, `order-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Order product ${suffix}`, `order-product-${suffix}`],
  );

  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, options, option_signature, price_minor, is_active, sort_order)
     values
       ($1, $2, $3, 'A', '{}'::jsonb, 'a', 100000, true, 0),
       ($4, $2, $5, 'Free-shipping', '{"tier":"free"}'::jsonb, 'tier=free', 600000, true, 1),
       ($6, $2, $7, 'Sold out', '{"tier":"out"}'::jsonb, 'tier=out', 200000, true, 2),
       ($8, $2, $9, 'Idempotent', '{"tier":"idem"}'::jsonb, 'tier=idem', 120000, true, 3),
       ($10, $2, $11, 'Rollback A', '{"tier":"ra"}'::jsonb, 'tier=ra', 150000, true, 4),
       ($12, $2, $13, 'Rollback B', '{"tier":"rb"}'::jsonb, 'tier=rb', 250000, true, 5),
       ($14, $2, $15, 'Last unit', '{"tier":"last"}'::jsonb, 'tier=last', 300000, true, 6)`,
    [
      ids.variantA,
      ids.product,
      `ORDER-A-${suffix}`,
      ids.variantFree,
      `ORDER-FREE-${suffix}`,
      ids.variantOut,
      `ORDER-OUT-${suffix}`,
      ids.variantIdem,
      `ORDER-IDEM-${suffix}`,
      ids.variantRollbackA,
      `ORDER-RA-${suffix}`,
      ids.variantRollbackB,
      `ORDER-RB-${suffix}`,
      ids.variantLast,
      `ORDER-LAST-${suffix}`,
    ],
  );

  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved)
     values
       ($1, 100, 0),
       ($2, 10, 0),
       ($3, 0, 0),
       ($4, 10, 0),
       ($5, 5, 0),
       ($6, 1, 0),
       ($7, 1, 0)`,
    [
      ids.variantA,
      ids.variantFree,
      ids.variantOut,
      ids.variantIdem,
      ids.variantRollbackA,
      ids.variantRollbackB,
      ids.variantLast,
    ],
  );
}

async function cleanup() {
  if (idempotencyKeys.length > 0) {
    const orderIds = `select id from orders where idempotency_key = any($1::text[])`;

    await pool!.query(
      `delete from stock_ledger where order_id in (${orderIds})`,
      [idempotencyKeys],
    );
    await pool!.query(
      `delete from email_outbox where order_id in (${orderIds})`,
      [idempotencyKeys],
    );
    await pool!.query(`delete from orders where idempotency_key = any($1::text[])`, [
      idempotencyKeys,
    ]);
  }

  await pool!.query(`delete from products where id = $1`, [ids.product]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from delivery_rates where district_id = $1`, [ids.district]);
  await pool!.query(`delete from upazilas where id = $1`, [ids.upazila]);
  await pool!.query(`delete from districts where id = $1`, [ids.district]);
  await pool!.query(`delete from divisions where id = $1`, [ids.division]);
}

async function inventoryFor(variantId: string) {
  const { rows } = await pool!.query<{
    on_hand: number;
    reserved: number;
    available: number;
  }>(
    `select on_hand, reserved, available from inventory where variant_id = $1`,
    [variantId],
  );
  return rows[0]!;
}

describe.skipIf(!runIntegration)("checkout order creation", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("creates an order, reserves stock, and writes every transactional row", async () => {
    const key = newKey();
    const result = await createOrder({
      ...orderInput({
        key,
        items: [{ variantId: ids.variantA, qty: 2 }],
        email: "buyer@orders.test.local",
        attribution: { utmSource: "facebook", fbclid: "fbclid-test" },
      }),
      meta: { ip: null, userAgent: "vitest" },
    });

    expect(result.created).toBe(true);
    expect(result.orderNumber).toMatch(/^TC-\d{8}-\d{4,}$/);
    expect(result.status).toBe("pending");
    expect(result.totalMinor).toBe(208000);
    const derivedKey = deriveOrderAccessKey(key);

    const { rows: orderRows } = await pool!.query<{
      id: string;
      customer_phone: string;
      customer_email: string;
      customer_name: string;
      source: string;
      item_count: number;
      access_key_hash: string;
      reservation_expires_at: Date;
      analytics_consent: boolean;
      marketing_consent: boolean;
    }>(`select * from orders where idempotency_key = $1`, [key]);
    const order = orderRows[0]!;
    expect(order.customer_phone).toBe("+8801812345678");
    expect(order.customer_email).toBe("buyer@orders.test.local");
    expect(order.source).toBe("facebook");
    expect(order.item_count).toBe(2);
    expect(order.analytics_consent).toBe(true);
    expect(order.marketing_consent).toBe(false);
    expect(verifyOrderAccessKey(derivedKey, order.access_key_hash)).toBe(true);
    expect(order.reservation_expires_at.getTime()).toBeGreaterThan(Date.now());

    const stock = await inventoryFor(ids.variantA);
    expect(stock).toEqual({ on_hand: 100, reserved: 2, available: 98 });

    const { rows: itemRows } = await pool!.query<{
      qty: number;
      unit_price_minor: number;
      line_total_minor: number;
      product_snapshot: { productName: string; variantTitle: string };
    }>(`select * from order_items where order_id = $1`, [order.id]);
    expect(itemRows).toHaveLength(1);
    expect(itemRows[0]).toMatchObject({
      qty: 2,
      unit_price_minor: 100000,
      line_total_minor: 200000,
    });
    expect(itemRows[0]!.product_snapshot.productName).toContain("Order product");

    const { rows: eventRows } = await pool!.query<{
      from_status: string | null;
      to_status: string;
      actor_id: string | null;
    }>(
      `select from_status, to_status, actor_id from order_events where order_id = $1`,
      [order.id],
    );
    expect(eventRows).toEqual([
      { from_status: null, to_status: "pending", actor_id: null },
    ]);

    const { rows: ledgerRows } = await pool!.query<{
      type: string;
      qty: number;
      on_hand_delta: number;
      reserved_delta: number;
    }>(
      `select type, qty, on_hand_delta, reserved_delta from stock_ledger where order_id = $1`,
      [order.id],
    );
    expect(ledgerRows).toEqual([
      { type: "reserve", qty: 2, on_hand_delta: 0, reserved_delta: 2 },
    ]);

    const { rows: outboxRows } = await pool!.query<{
      template: string;
      to_email: string;
      payload: { orderNumber: string };
    }>(`select * from email_outbox where order_id = $1`, [order.id]);
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0]!.template).toBe("order_confirmation");
    expect(outboxRows[0]!.to_email).toBe("buyer@orders.test.local");
    expect(outboxRows[0]!.payload.orderNumber).toBe(result.orderNumber);

    const confirmation = await getOrderConfirmation(result.orderNumber, derivedKey);
    expect(confirmation).not.toBeNull();
    expect(confirmation!.orderNumber).toBe(result.orderNumber);
    expect(confirmation!.customerPhoneMasked).toBe("018****678");
    expect(confirmation!.items[0]!.productName).toContain("Order product");
    expect(
      await getOrderConfirmation(result.orderNumber, `${derivedKey}wrong`),
    ).toBeNull();

    const calls: Array<{ url: string; body: string }> = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: String(init?.body ?? "") });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const analyticsConfig = {
      appUrl: "https://threecartbd.shop",
      metaPixelId: "pixel-test",
      metaAccessToken: "meta-token",
      ga4MeasurementId: "G-TEST",
      ga4ApiSecret: "ga-secret",
    };

    await sendPurchaseAnalytics(order.id, {
      config: analyticsConfig,
      fetcher,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain("google-analytics.com");
    expect(calls[0]!.url).not.toContain("graph.facebook.com");

    await pool!.query(
      `update orders set marketing_consent = true where id = $1`,
      [order.id],
    );
    await sendPurchaseAnalytics(order.id, {
      config: analyticsConfig,
      fetcher,
    });
    expect(calls).toHaveLength(3);
    expect(calls.some((call) => call.url.includes("graph.facebook.com"))).toBe(
      true,
    );
    expect(calls.filter((call) => call.url.includes("google-analytics.com"))).toHaveLength(2);
    expect(calls.map((call) => call.body).join("")).not.toContain(
      "buyer@orders.test.local",
    );
    expect(calls.map((call) => call.body).join("")).not.toContain(
      "+8801812345678",
    );
  });

  it("returns the same order for an idempotent retry without reserving twice", async () => {
    const key = newKey();
    const input = {
      ...orderInput({
        key,
        items: [{ variantId: ids.variantIdem, qty: 1 }],
      }),
      meta: { ip: null, userAgent: "vitest" },
    };

    const first = await createOrder(input);
    const second = await createOrder(input);

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.orderNumber).toBe(first.orderNumber);
    expect(second.orderId).toBe(first.orderId);

    const { rows: orderRows } = await pool!.query<{ id: string }>(
      `select id from orders where idempotency_key = $1`,
      [key],
    );
    expect(orderRows).toHaveLength(1);
    expect((await inventoryFor(ids.variantIdem)).reserved).toBe(1);

    const { rows: ledgerRows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from stock_ledger where order_id = $1`,
      [orderRows[0]!.id],
    );
    expect(ledgerRows[0]!.count).toBe(1);
  });

  it("rejects reusing an idempotency key for a different order payload", async () => {
    const key = newKey();
    const input = {
      ...orderInput({
        key,
        items: [{ variantId: ids.variantIdem, qty: 1 }],
      }),
      meta: { ip: null, userAgent: "vitest" },
    };

    const first = await createOrder(input);
    expect(first.created).toBe(true);
    const reservedBefore = await inventoryFor(ids.variantIdem);

    await expect(
      createOrder({
        ...input,
        customer: {
          ...input.customer,
          email: "someone-else@orders.test.local",
        },
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });

    await expect(
      createOrder({
        ...input,
        items: [{ variantId: ids.variantIdem, qty: 2 }],
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });

    expect(await inventoryFor(ids.variantIdem)).toEqual(reservedBefore);
    const { rows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]!.count).toBe(1);
  });

  it("handles two identical requests racing on one idempotency key", async () => {
    const key = newKey();
    const input = {
      ...orderInput({
        key,
        items: [{ variantId: ids.variantIdem, qty: 1 }],
      }),
      meta: { ip: null, userAgent: "vitest" },
    };

    const [first, second] = await Promise.all([createOrder(input), createOrder(input)]);

    expect([first.created, second.created].sort()).toEqual([false, true]);
    expect(first.orderNumber).toBe(second.orderNumber);
    expect(first.orderId).toBe(second.orderId);

    const { rows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]!.count).toBe(1);
  });

  it("stores the server-computed shipping fee and the city/shipping mismatch flag", async () => {
    const key = newKey();
    const result = await createOrder({
      ...orderInput({
        key,
        items: [{ variantId: ids.variantFree, qty: 1 }],
        shippingMethod: "outside_ctg",
        city: "Chattogram",
      }),
      meta: { ip: null, userAgent: "vitest" },
    });

    // 600000 subtotal + 13000 outside-CTG fee; the city says Chattogram, so staff see a mismatch.
    expect(result.totalMinor).toBe(613000);
    const { rows } = await pool!.query<{
      delivery_fee_minor: number;
      shipping_method: string;
      shipping_mismatch: boolean;
      city: string;
    }>(
      `select delivery_fee_minor, shipping_method, shipping_mismatch, city
       from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]).toEqual({
      delivery_fee_minor: 13000,
      shipping_method: "outside_ctg",
      shipping_mismatch: true,
      city: "Chattogram",
    });
  });

  it("does not flag a matching city/shipping pair", async () => {
    const key = newKey();
    const result = await createOrder({
      ...orderInput({
        key,
        items: [{ variantId: ids.variantFree, qty: 1 }],
        shippingMethod: "inside_ctg",
        city: "Chattogram",
      }),
      meta: { ip: null, userAgent: "vitest" },
    });
    expect(result.totalMinor).toBe(608000);
    const { rows } = await pool!.query<{ delivery_fee_minor: number; shipping_mismatch: boolean }>(
      `select delivery_fee_minor, shipping_mismatch from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]).toEqual({ delivery_fee_minor: 8000, shipping_mismatch: false });
  });

  it("rejects an order without an email even if the API validation is bypassed", async () => {
    const key = newKey();
    await expect(
      createOrder({
        ...orderInput({
          key,
          items: [{ variantId: ids.variantA, qty: 1 }],
          email: "",
        }),
        meta: { ip: null, userAgent: "vitest" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_EMAIL", status: 400 });

    const { rows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]!.count).toBe(0);
  });

  it("rejects out-of-stock items before creating an order", async () => {
    const key = newKey();
    await expect(
      createOrder({
        ...orderInput({
          key,
          items: [{ variantId: ids.variantOut, qty: 1 }],
        }),
        meta: { ip: null, userAgent: "vitest" },
      }),
    ).rejects.toMatchObject({
      code: "OUT_OF_STOCK",
      status: 409,
      message: expect.stringContaining(`Order product ${suffix} just went out of stock`),
    });

    const { rows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]!.count).toBe(0);
  });

  it("rolls back every reservation when one line exceeds available stock", async () => {
    const key = newKey();
    await expect(
      createOrder({
        ...orderInput({
          key,
          items: [
            { variantId: ids.variantRollbackA, qty: 1 },
            { variantId: ids.variantRollbackB, qty: 5 },
          ],
        }),
        meta: { ip: null, userAgent: "vitest" },
      }),
    ).rejects.toMatchObject({ code: "OUT_OF_STOCK", status: 409 });

    expect((await inventoryFor(ids.variantRollbackA)).reserved).toBe(0);
    expect((await inventoryFor(ids.variantRollbackB)).reserved).toBe(0);

    const { rows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from orders where idempotency_key = $1`,
      [key],
    );
    expect(rows[0]!.count).toBe(0);

    const { rows: ledgerRows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from stock_ledger where variant_id in ($1, $2)`,
      [ids.variantRollbackA, ids.variantRollbackB],
    );
    expect(ledgerRows[0]!.count).toBe(0);
  });

  it("sells exactly one last unit under 50 concurrent orders", { timeout: 30_000 }, async () => {
    const concurrentKeys = Array.from({ length: 50 }, () => newKey());

    const results = await Promise.allSettled(
      concurrentKeys.map((key) =>
        createOrder({
          ...orderInput({
            key,
            items: [{ variantId: ids.variantLast, qty: 1 }],
          }),
          meta: { ip: null, userAgent: "vitest" },
        }),
      ),
    );

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(49);
    for (const result of rejected) {
      expect((result as PromiseRejectedResult).reason).toMatchObject({
        code: "OUT_OF_STOCK",
        status: 409,
      });
    }

    const stock = await inventoryFor(ids.variantLast);
    expect(stock).toEqual({ on_hand: 1, reserved: 1, available: 0 });

    const { rows: orderRows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from orders where idempotency_key = any($1::text[])`,
      [concurrentKeys],
    );
    expect(orderRows[0]!.count).toBe(1);

    const { rows: ledgerRows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from stock_ledger where variant_id = $1 and type = 'reserve'`,
      [ids.variantLast],
    );
    expect(ledgerRows[0]!.count).toBe(1);
  });
});
