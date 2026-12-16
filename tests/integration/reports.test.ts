import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicUser } from "@/modules/auth/service";
import type { CheckoutOrderInput } from "@/modules/checkout/schemas";
import { createOrder } from "@/modules/checkout/service";
import { dhakaDateString, resolveReportRange } from "@/modules/reports/range";
import { getReportData } from "@/modules/reports/service";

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
  variant: randomUUID(),
  variantLow: randomUUID(),
};

const manager: PublicUser = {
  id: randomUUID(),
  name: "Report Manager",
  email: `report-manager-${suffix}@test.local`,
  role: "MANAGER",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};
const moderator: PublicUser = {
  id: randomUUID(),
  name: "Report Moderator",
  email: `report-moderator-${suffix}@test.local`,
  role: "MODERATOR",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};

const orderKeys: string[] = [];
const orderIds: string[] = [];

function orderInput(variantId: string, qty: number): CheckoutOrderInput {
  return {
    items: [{ variantId, qty }],
    customer: {
      name: "Report Customer",
      phone: "01812345678",
      email: "report@test.local",
    },
    address: {
      addressLine: "House 1, Road 2",
      city: "Chattogram",
    },
    shippingMethod: "inside_ctg",
    turnstileToken: "test-token",
  };
}

async function seedOrder(variantId: string, qty: number): Promise<{ id: string }> {
  const key = randomUUID();
  orderKeys.push(key);
  const result = await createOrder({
    ...orderInput(variantId, qty),
    idempotencyKey: key,
    meta: { ip: null, userAgent: "vitest" },
  });
  const { rows } = await pool!.query<{ id: string }>(
    `select id from orders where order_number = $1`,
    [result.orderNumber],
  );
  const id = rows[0]!.id;
  orderIds.push(id);
  return { id };
}

async function seed() {
  await pool!.query(
    `insert into divisions (id, name, code) values ($1, $2, $3)`,
    [ids.division, `Report Division ${suffix}`, `RP-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district, ids.division, `Report District ${suffix}`, `RPD-${suffix}`],
  );
  await pool!.query(
    `insert into upazilas (id, district_id, name, code) values ($1, $2, $3, $4)`,
    [ids.upazila, ids.district, `Report Upazila ${suffix}`, `RPU-${suffix}`],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 8000, 500000, true)`,
    [ids.district],
  );
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Report ${suffix}`, `report-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Report product ${suffix}`, `report-product-${suffix}`],
  );
  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, options, option_signature, price_minor, is_active, sort_order)
     values
       ($1, $3, $4, 'Default', '{}'::jsonb, 'default', 100000, true, 0),
       ($2, $3, $5, 'Low stock', '{"tier":"low"}'::jsonb, 'tier=low', 100000, true, 1)`,
    [
      ids.variant,
      ids.variantLow,
      ids.product,
      `REPORT-${suffix}`,
      `REPORT-LOW-${suffix}`,
    ],
  );
  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved, low_stock_threshold)
     values ($1, 20, 0, 5), ($2, 1, 0, 5)`,
    [ids.variant, ids.variantLow],
  );
}

async function cleanup() {
  if (orderKeys.length > 0) {
    const orderIdsSql = `select id from orders where idempotency_key = any($1::text[])`;
    await pool!.query(
      `delete from stock_ledger where order_id in (${orderIdsSql})`,
      [orderKeys],
    );
    await pool!.query(
      `delete from email_outbox where order_id in (${orderIdsSql})`,
      [orderKeys],
    );
    await pool!.query(`delete from orders where idempotency_key = any($1::text[])`, [
      orderKeys,
    ]);
  }
  if (orderIds.length > 0) {
    await pool!.query(`delete from audit_log where entity_id = any($1::text[])`, [
      orderIds,
    ]);
  }

  await pool!.query(`delete from products where id = $1`, [ids.product]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from delivery_rates where district_id = $1`, [ids.district]);
  await pool!.query(`delete from upazilas where id = $1`, [ids.upazila]);
  await pool!.query(`delete from districts where id = $1`, [ids.district]);
  await pool!.query(`delete from divisions where id = $1`, [ids.division]);
}

describe.skipIf(!runIntegration)("reports", () => {
  const today = dhakaDateString();
  const todayRange = resolveReportRange({ from: today, to: today });
  const previousRange = resolveReportRange({
    from: new Date(new Date(`${today}T00:00:00Z`).getTime() - 86_400_000)
      .toISOString()
      .slice(0, 10),
    to: new Date(new Date(`${today}T00:00:00Z`).getTime() - 86_400_000)
      .toISOString()
      .slice(0, 10),
  });

  beforeAll(async () => {
    await seed();
    if (!todayRange.ok || !previousRange.ok) throw new Error("range setup failed");

    const now = new Date(`${today}T06:00:00Z`);
    const justAfterMidnight = new Date(`${today}T00:30:00+06:00`);

    const delivered = await seedOrder(ids.variant, 2);
    const confirmed = await seedOrder(ids.variant, 1);
    const cancelled = await seedOrder(ids.variant, 1);
    const boundary = await seedOrder(ids.variant, 1);

    await pool!.query(
      `update orders set status='delivered', payment_status='cod_collected',
         created_at=$2, confirmed_at=$2, delivered_at=$2 where id=$1`,
      [delivered.id, now],
    );
    await pool!.query(
      `update orders set status='confirmed', created_at=$2, confirmed_at=$2 where id=$1`,
      [confirmed.id, now],
    );
    await pool!.query(
      `update orders set status='cancelled', created_at=$2, cancelled_at=$2,
         cancelled_reason='Customer unreachable' where id=$1`,
      [cancelled.id, now],
    );
    await pool!.query(
      `update orders set status='pending', created_at=$2 where id=$1`,
      [boundary.id, justAfterMidnight],
    );
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("reconciles counts, revenue, daily rows, and top products", async () => {
    if (!todayRange.ok) throw new Error("range");
    const data = await getReportData({
      range: todayRange.range,
      viewer: manager,
    });

    expect(data.limited).toBe(false);
    expect(data.counts).toEqual({
      created: 4,
      confirmed: 2,
      delivered: 1,
      cancelled: 1,
    });
    expect(data.revenue).toEqual({
      confirmedPipelineMinor: 316000,
      deliveredCashMinor: 208000,
      averageDeliveredOrderMinor: 208000,
      cancellationRate: 0.25,
    });
    expect(data.daily).toEqual([
      { date: today, created: 4, confirmed: 2, delivered: 1 },
    ]);
    expect(data.topProducts?.[0]).toMatchObject({
      sku: `REPORT-${suffix}`,
      productName: `Report product ${suffix}`,
      qty: 3,
      revenueMinor: 300000,
    });
    expect(data.cancellations).toEqual([
      { reason: "Customer unreachable", count: 1 },
    ]);
    expect(data.lowStock?.some((item) => item.variantId === ids.variantLow)).toBe(
      true,
    );
  });

  it("uses Dhaka boundaries for date ranges", async () => {
    if (!todayRange.ok || !previousRange.ok) throw new Error("range");
    const previous = await getReportData({
      range: previousRange.range,
      viewer: manager,
    });
    expect(previous.counts.created).toBe(0);
    expect(previous.revenue?.deliveredCashMinor).toBe(0);
  });

  it("limits Moderator reports to order counts", async () => {
    if (!todayRange.ok) throw new Error("range");
    const data = await getReportData({
      range: todayRange.range,
      viewer: moderator,
    });

    expect(data.limited).toBe(true);
    expect(data.counts.created).toBe(4);
    expect(data.daily[0]?.created).toBe(4);
    expect(data.revenue).toBeUndefined();
    expect(data.topProducts).toBeUndefined();
    expect(data.lowStock).toBeUndefined();
  });
});
