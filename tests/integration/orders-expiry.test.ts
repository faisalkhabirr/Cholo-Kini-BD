import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicUser } from "@/modules/auth/service";
import type { CheckoutOrderInput } from "@/modules/checkout/schemas";
import { createOrder } from "@/modules/checkout/service";
import {
  alertShipDeadlines,
  expireDueOrders,
  extendShipBy,
  transitionOrder,
} from "@/modules/orders/service";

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
  reservation: randomUUID(),
  deadline: randomUUID(),
  alert: randomUUID(),
  extension: randomUUID(),
  manager: randomUUID(),
  moderator: randomUUID(),
  worker: randomUUID(),
};

const manager: PublicUser = {
  id: ids.manager,
  name: "Expiry Manager",
  email: `expiry-manager-${suffix}@test.local`,
  role: "MANAGER",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};
const moderator: PublicUser = {
  id: ids.moderator,
  name: "Expiry Moderator",
  email: `expiry-moderator-${suffix}@test.local`,
  role: "MODERATOR",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};
const worker: PublicUser = {
  id: ids.worker,
  name: "Expiry Worker",
  email: `expiry-worker-${suffix}@test.local`,
  role: "WORKER",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};

const orderKeys: string[] = [];
const orderIds: string[] = [];

function orderInput(variantId: string): CheckoutOrderInput {
  return {
    items: [{ variantId, qty: 1 }],
    customer: {
      name: "Expiry Test Customer",
      phone: "01812345678",
      email: "expiry@test.local",
    },
    address: {
      addressLine: "House 12, Road 3",
      city: "Chattogram",
    },
    shippingMethod: "inside_ctg",
    turnstileToken: "test-token",
  };
}

async function seedOrder(variantId: string): Promise<{ id: string }> {
  const key = randomUUID();
  orderKeys.push(key);
  const result = await createOrder({
    ...orderInput(variantId),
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

async function inventoryFor(variantId: string) {
  const { rows } = await pool!.query<{
    on_hand: number;
    reserved: number;
    available: number;
  }>(`select on_hand, reserved, available from inventory where variant_id = $1`, [
    variantId,
  ]);
  return rows[0]!;
}

async function seed() {
  await pool!.query(
    `insert into divisions (id, name, code) values ($1, $2, $3)`,
    [ids.division, `Expiry Division ${suffix}`, `EXP-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district, ids.division, `Expiry District ${suffix}`, `EXPD-${suffix}`],
  );
  await pool!.query(
    `insert into upazilas (id, district_id, name, code) values ($1, $2, $3, $4)`,
    [ids.upazila, ids.district, `Expiry Upazila ${suffix}`, `EXPU-${suffix}`],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 8000, 500000, true)`,
    [ids.district],
  );
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Expiry ${suffix}`, `expiry-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Expiry product ${suffix}`, `expiry-product-${suffix}`],
  );

  const variants = [
    [ids.reservation, "Reservation", "reservation"],
    [ids.deadline, "Deadline", "deadline"],
    [ids.alert, "Alert", "alert"],
    [ids.extension, "Extension", "extension"],
  ] as const;

  for (const [id, title, signature] of variants) {
    await pool!.query(
      `insert into product_variants
         (id, product_id, sku, title, options, option_signature, price_minor, is_active)
       values ($1, $2, $3, $4, $5::jsonb, $6, 100000, true)`,
      [
        id,
        ids.product,
        `EXP-${signature.toUpperCase()}-${suffix}`,
        title,
        JSON.stringify({ tier: signature }),
        `tier=${signature}`,
      ],
    );
    await pool!.query(
      `insert into inventory (variant_id, on_hand, reserved) values ($1, 10, 0)`,
      [id],
    );
    await pool!.query(
      `insert into stock_ledger
         (variant_id, type, qty, on_hand_delta, reserved_delta, reason, idempotency_key)
       values ($1, 'initial', 10, 10, 0, 'Test opening stock', $2)`,
      [id, `initial:${id}`],
    );
  }

  for (const user of [manager, moderator, worker]) {
    await pool!.query(
      `insert into users (id, name, email, password_hash, role, status)
       values ($1, $2, $3, 'not-a-real-hash', $4, 'ACTIVE')`,
      [user.id, user.name, user.email, user.role],
    );
  }
}

async function cleanup() {
  await pool!.query(
    `delete from stock_ledger where variant_id in
       (select id from product_variants where product_id = $1)`,
    [ids.product],
  );

  if (orderKeys.length > 0) {
    const orderIdsSql = `select id from orders where idempotency_key = any($1::text[])`;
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
  await pool!.query(`delete from users where id = any($1::uuid[])`, [
    [manager.id, moderator.id, worker.id],
  ]);
}

async function confirm(orderId: string) {
  await transitionOrder({
    orderId,
    expectedStatus: "pending",
    toStatus: "confirmed",
    actor: moderator,
    meta: { ip: null, userAgent: "vitest" },
  });
}

describe.skipIf(!runIntegration)("order expiry and deadline operations", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("expires a stale pending reservation and releases stock once", async () => {
    const order = await seedOrder(ids.reservation);
    await pool!.query(
      `update orders set reservation_expires_at = now() - interval '1 minute' where id = $1`,
      [order.id],
    );

    const first = await expireDueOrders();
    expect(first.reservationExpired).toBeGreaterThanOrEqual(1);

    const { rows } = await pool!.query<{ status: string }>(
      `select status from orders where id = $1`,
      [order.id],
    );
    expect(rows[0]!.status).toBe("expired");
    expect(await inventoryFor(ids.reservation)).toEqual({
      on_hand: 10,
      reserved: 0,
      available: 10,
    });

    const { rows: ledger } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from stock_ledger where order_id = $1 and type = 'release'`,
      [order.id],
    );
    expect(ledger[0]!.count).toBe(1);

    const { rows: audit } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from audit_log where entity_id = $1 and action = 'order.expired'`,
      [order.id],
    );
    expect(audit[0]!.count).toBe(1);

    const second = await expireDueOrders();
    expect(second.reservationExpired).toBe(0);
  });

  it("expires a confirmed order at the dispatch deadline", async () => {
    const order = await seedOrder(ids.deadline);
    await confirm(order.id);
    await pool!.query(
      `update orders set ship_by = now() - interval '1 minute' where id = $1`,
      [order.id],
    );

    const result = await expireDueOrders();
    expect(result.shipDeadlineExpired).toBeGreaterThanOrEqual(1);

    const { rows } = await pool!.query<{
      status: string;
      cancelled_reason: string | null;
    }>(`select status, cancelled_reason from orders where id = $1`, [order.id]);
    expect(rows[0]!.status).toBe("expired");
    expect(await inventoryFor(ids.deadline)).toEqual({
      on_hand: 10,
      reserved: 0,
      available: 10,
    });
  });

  it("marks a T-12h dispatch alert once", async () => {
    const order = await seedOrder(ids.alert);
    await confirm(order.id);
    await pool!.query(
      `update orders set ship_by = now() + interval '10 hours', ship_alert_sent_at = null where id = $1`,
      [order.id],
    );

    expect(await alertShipDeadlines()).toBeGreaterThanOrEqual(1);

    const { rows } = await pool!.query<{ ship_alert_sent_at: Date | null }>(
      `select ship_alert_sent_at from orders where id = $1`,
      [order.id],
    );
    expect(rows[0]!.ship_alert_sent_at).not.toBeNull();

    expect(await alertShipDeadlines()).toBe(0);
  });

  it("extends a dispatch deadline once and audits it", async () => {
    const order = await seedOrder(ids.extension);
    await confirm(order.id);

    const { rows: beforeRows } = await pool!.query<{ ship_by: Date }>(
      `select ship_by from orders where id = $1`,
      [order.id],
    );
    const before = beforeRows[0]!.ship_by;

    const result = await extendShipBy({
      orderId: order.id,
      reason: "Courier capacity delayed",
      actor: manager,
      meta: { ip: null, userAgent: "vitest" },
    });
    expect(result.shipBy.getTime() - before.getTime()).toBe(24 * 60 * 60 * 1000);

    const { rows: afterRows } = await pool!.query<{
      ship_by_extended_at: Date | null;
      ship_alert_sent_at: Date | null;
    }>(
      `select ship_by_extended_at, ship_alert_sent_at from orders where id = $1`,
      [order.id],
    );
    expect(afterRows[0]!.ship_by_extended_at).not.toBeNull();
    expect(afterRows[0]!.ship_alert_sent_at).toBeNull();

    const { rows: notes } = await pool!.query<{ body: string }>(
      `select body from order_notes where order_id = $1`,
      [order.id],
    );
    expect(notes[0]!.body).toContain("Courier capacity delayed");

    const { rows: audit } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from audit_log where entity_id = $1 and action = 'order.ship_by_extended'`,
      [order.id],
    );
    expect(audit[0]!.count).toBe(1);

    await expect(
      extendShipBy({
        orderId: order.id,
        reason: "Second attempt",
        actor: manager,
        meta: { ip: null, userAgent: "vitest" },
      }),
    ).rejects.toMatchObject({ code: "ALREADY_EXTENDED", status: 409 });

    await expect(
      extendShipBy({
        orderId: order.id,
        reason: "Worker attempt",
        actor: worker,
        meta: { ip: null, userAgent: "vitest" },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });
});
