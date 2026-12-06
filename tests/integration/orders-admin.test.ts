import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicUser } from "@/modules/auth/service";
import type { CheckoutOrderInput } from "@/modules/checkout/schemas";
import { createOrder } from "@/modules/checkout/service";
import {
  buildDeliveryExport,
  shipDeliveryOrders,
} from "@/modules/delivery/service";
import {
  addOrderNote,
  getOrderAdmin,
  getOrderStatusCounts,
  listOrdersAdmin,
  transitionOrder,
  updateOrderCustomerDetails,
} from "@/modules/orders/service";
import type { OrderDetailsUpdateInput } from "@/modules/orders/schemas";
import type { OrderStatus } from "@/modules/orders/state-machine";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  : null;

const suffix = randomUUID().slice(0, 8);

const ids = {
  division: randomUUID(),
  district: randomUUID(),
  upazila: randomUUID(),
  district2: randomUUID(),
  upazila2: randomUUID(),
  category: randomUUID(),
  product: randomUUID(),
  owner: randomUUID(),
  manager: randomUUID(),
  moderator: randomUUID(),
  worker: randomUUID(),
  contact: randomUUID(),
  confirm: randomUUID(),
  cancel: randomUUID(),
  ship: randomUUID(),
  returnSellable: randomUUID(),
  returnDamaged: randomUUID(),
  stale: randomUUID(),
  workerOrder: randomUUID(),
  bulkReady: randomUUID(),
  bulkConfirmed: randomUUID(),
  details: randomUUID(),
  detailsNoop: randomUUID(),
  detailsStale: randomUUID(),
  detailsAddress: randomUUID(),
  detailsInvalid: randomUUID(),
};

const orderKeys: string[] = [];
const orderIds: string[] = [];

function actor(
  role: "OWNER" | "MANAGER" | "MODERATOR" | "WORKER",
  id: string,
): PublicUser {
  return {
    id,
    name: `${role} Test`,
    email: `${role.toLowerCase()}-${suffix}@orders.test.local`,
    role,
    status: "ACTIVE",
    twoFactorEnabled: false,
    lastLoginAt: null,
  };
}

const owner = actor("OWNER", ids.owner);
const manager = actor("MANAGER", ids.manager);
const moderator = actor("MODERATOR", ids.moderator);
const worker = actor("WORKER", ids.worker);

function orderInput(variantId: string, email = ""): CheckoutOrderInput {
  return {
    items: [{ variantId, qty: 1 }],
    customer: {
      name: "Order Test Customer",
      phone: "01812345678",
      email,
    },
    address: {
      divisionId: ids.division,
      districtId: ids.district,
      upazilaId: ids.upazila,
      area: "Agrabad",
      addressLine: "House 12, Road 3, Block B",
      landmark: "Near Wellpark",
      postcode: "4100",
    },
    note: "Test order",
    turnstileToken: "test-token",
  };
}

async function seedOrder(
  variantId: string,
  options: { email?: string } = {},
): Promise<{ id: string; orderNumber: string; key: string }> {
  const key = randomUUID();
  orderKeys.push(key);

  const result = await createOrder({
    ...orderInput(variantId, options.email ?? ""),
    idempotencyKey: key,
    meta: { ip: null, userAgent: "vitest" },
  });

  const { rows } = await pool!.query<{ id: string }>(
    `select id from orders where order_number = $1`,
    [result.orderNumber],
  );
  const id = rows[0]!.id;
  orderIds.push(id);
  return { id, orderNumber: result.orderNumber, key };
}

async function transition(
  orderId: string,
  from: OrderStatus,
  to: OrderStatus,
  by: PublicUser,
  extra: {
    reason?: string;
    note?: string;
    courierName?: string;
    trackingCode?: string;
    returnCondition?: "sellable" | "damaged";
  } = {},
) {
  return transitionOrder({
    orderId,
    expectedStatus: from,
    toStatus: to,
    actor: by,
    meta: { ip: null, userAgent: "vitest" },
    ...extra,
  });
}

function detailsInput(
  overrides: Partial<OrderDetailsUpdateInput> = {},
): OrderDetailsUpdateInput {
  return {
    version: 0,
    customerName: "Order Test Customer",
    customerPhone: "01812345678",
    customerEmail: null,
    divisionId: ids.division,
    districtId: ids.district,
    upazilaId: ids.upazila,
    area: "Agrabad",
    addressLine: "House 12, Road 3, Block B",
    landmark: "Near Wellpark",
    postcode: "4100",
    reason: "Customer corrected the details",
    ...overrides,
  };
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
    [ids.division, `Admin Order Division ${suffix}`, `AOD-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district, ids.division, `Admin Order District ${suffix}`, `AODI-${suffix}`],
  );
  await pool!.query(
    `insert into upazilas (id, district_id, name, code) values ($1, $2, $3, $4)`,
    [ids.upazila, ids.district, `Admin Order Upazila ${suffix}`, `AOU-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district2, ids.division, `Admin Order District 2 ${suffix}`, `AOD2-${suffix}`],
  );
  await pool!.query(
    `insert into upazilas (id, district_id, name, code) values ($1, $2, $3, $4)`,
    [ids.upazila2, ids.district2, `Admin Order Upazila 2 ${suffix}`, `AOU2-${suffix}`],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 8000, 500000, true)`,
    [ids.district],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 12000, 500000, true)`,
    [ids.district2],
  );
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Admin orders ${suffix}`, `admin-orders-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Admin order product ${suffix}`, `admin-order-${suffix}`],
  );

  const variants = [
    [ids.contact, "Contact", "contact"],
    [ids.confirm, "Confirm", "confirm"],
    [ids.cancel, "Cancel", "cancel"],
    [ids.ship, "Ship", "ship"],
    [ids.returnSellable, "Return sellable", "return-sellable"],
    [ids.returnDamaged, "Return damaged", "return-damaged"],
    [ids.stale, "Stale", "stale"],
    [ids.workerOrder, "Worker order", "worker-order"],
    [ids.bulkReady, "Bulk ready", "bulk-ready"],
    [ids.bulkConfirmed, "Bulk confirmed", "bulk-confirmed"],
    [ids.details, "Details", "details"],
    [ids.detailsNoop, "Details noop", "details-noop"],
    [ids.detailsStale, "Details stale", "details-stale"],
    [ids.detailsAddress, "Details address", "details-address"],
    [ids.detailsInvalid, "Details invalid", "details-invalid"],
  ] as const;

  for (const [id, title, signature] of variants) {
    await pool!.query(
      `insert into product_variants
         (id, product_id, sku, title, options, option_signature, price_minor, is_active, sort_order)
       values ($1, $2, $3, $4, $5::jsonb, $6, 100000, true, 0)`,
      [
        id,
        ids.product,
        `ADMIN-${signature.toUpperCase()}-${suffix}`,
        title,
        JSON.stringify({ tier: signature }),
        `tier=${signature}`,
      ],
    );
    await pool!.query(
      `insert into inventory (variant_id, on_hand, reserved) values ($1, 10, 0)`,
      [id],
    );
  }

  for (const user of [owner, manager, moderator, worker]) {
    await pool!.query(
      `insert into users (id, name, email, password_hash, role, status)
       values ($1, $2, $3, 'not-a-real-hash', $4, 'ACTIVE')`,
      [user.id, user.name, user.email, user.role],
    );
  }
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
  await pool!.query(`delete from audit_log where entity_type = 'delivery'`);

  await pool!.query(`delete from products where id = $1`, [ids.product]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from delivery_rates where district_id = $1`, [ids.district]);
  await pool!.query(`delete from delivery_rates where district_id = $1`, [ids.district2]);
  await pool!.query(`delete from upazilas where id = $1`, [ids.upazila]);
  await pool!.query(`delete from upazilas where id = $1`, [ids.upazila2]);
  await pool!.query(`delete from districts where id = $1`, [ids.district]);
  await pool!.query(`delete from districts where id = $1`, [ids.district2]);
  await pool!.query(`delete from divisions where id = $1`, [ids.division]);
  await pool!.query(`delete from users where id = any($1::uuid[])`, [
    [owner.id, manager.id, moderator.id, worker.id],
  ]);
}

describe.skipIf(!runIntegration)("admin order workflow", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("marks contacted without changing stock", async () => {
    const order = await seedOrder(ids.contact);
    const before = await inventoryFor(ids.contact);

    const result = await transition(order.id, "pending", "contacted", moderator);

    expect(result.changed).toBe(true);
    expect(result.status).toBe("contacted");
    expect(await inventoryFor(ids.contact)).toEqual(before);

    const { rows: events } = await pool!.query<{
      to_status: string;
      actor_id: string | null;
    }>(
      `select to_status, actor_id from order_events where order_id = $1 order by id`,
      [order.id],
    );
    expect(events).toHaveLength(2);
    expect(events[1]).toEqual({ to_status: "contacted", actor_id: moderator.id });

    const { rows: audit } = await pool!.query<{ action: string }>(
      `select action from audit_log where entity_id = $1 and action = 'order.contacted'`,
      [order.id],
    );
    expect(audit).toHaveLength(1);

    const noop = await transition(order.id, "contacted", "contacted", moderator);
    expect(noop.changed).toBe(false);
    expect(noop.eventId).toBeNull();
  });

  it("confirms, sets the 72-hour deadline, writes confirm-lock, and queues email", async () => {
    const order = await seedOrder(ids.confirm, { email: "confirm@orders.test.local" });

    await transition(order.id, "pending", "confirmed", moderator);

    const { rows } = await pool!.query<{
      status: string;
      confirmed_at: Date;
      ship_by: Date;
    }>(`select status, confirmed_at, ship_by from orders where id = $1`, [order.id]);
    expect(rows[0]!.status).toBe("confirmed");
    expect(rows[0]!.ship_by.getTime() - rows[0]!.confirmed_at.getTime()).toBe(
      72 * 60 * 60 * 1000,
    );

    expect((await inventoryFor(ids.confirm)).reserved).toBe(1);

    const { rows: ledger } = await pool!.query<{
      type: string;
      on_hand_delta: number;
      reserved_delta: number;
    }>(
      `select type, on_hand_delta, reserved_delta from stock_ledger
       where order_id = $1 and type = 'confirm_lock'`,
      [order.id],
    );
    expect(ledger).toEqual([
      { type: "confirm_lock", on_hand_delta: 0, reserved_delta: 0 },
    ]);

    const { rows: outbox } = await pool!.query<{ template: string }>(
      `select template from email_outbox where order_id = $1`,
      [order.id],
    );
    expect(outbox.map((row) => row.template).sort()).toEqual([
      "order_confirmation",
      "order_confirmed",
    ]);
  });

  it("cancels a pending order and releases the reservation", async () => {
    const order = await seedOrder(ids.cancel);

    await transition(order.id, "pending", "cancelled", moderator, {
      reason: "Customer unreachable",
    });

    expect(await inventoryFor(ids.cancel)).toEqual({
      on_hand: 10,
      reserved: 0,
      available: 10,
    });

    const { rows } = await pool!.query<{
      status: string;
      cancelled_reason: string;
    }>(`select status, cancelled_reason from orders where id = $1`, [order.id]);
    expect(rows[0]).toEqual({ status: "cancelled", cancelled_reason: "Customer unreachable" });

    const { rows: ledger } = await pool!.query<{
      type: string;
      reserved_delta: number;
    }>(
      `select type, reserved_delta from stock_ledger
       where order_id = $1 and type = 'release'`,
      [order.id],
    );
    expect(ledger).toEqual([{ type: "release", reserved_delta: -1 }]);
  });

  it("moves confirmed to ready to shipped and deducts stock once", async () => {
    const order = await seedOrder(ids.ship);

    await transition(order.id, "pending", "confirmed", moderator);
    await transition(order.id, "confirmed", "ready", worker);
    await transition(order.id, "ready", "shipped", worker, {
      courierName: "Pathao",
      trackingCode: "TRK-1",
    });

    expect(await inventoryFor(ids.ship)).toEqual({
      on_hand: 9,
      reserved: 0,
      available: 9,
    });

    const { rows } = await pool!.query<{
      status: string;
      courier_name: string;
      tracking_code: string;
    }>(`select status, courier_name, tracking_code from orders where id = $1`, [
      order.id,
    ]);
    expect(rows[0]).toEqual({
      status: "shipped",
      courier_name: "Pathao",
      tracking_code: "TRK-1",
    });

    const { rows: ledger } = await pool!.query<{
      on_hand_delta: number;
      reserved_delta: number;
    }>(
      `select on_hand_delta, reserved_delta from stock_ledger
       where order_id = $1 and type = 'ship_deduct'`,
      [order.id],
    );
    expect(ledger).toEqual([{ on_hand_delta: -1, reserved_delta: -1 }]);
  });

  it("restocks sellable returns and records damaged returns without stock", async () => {
    const sellable = await seedOrder(ids.returnSellable);
    await transition(sellable.id, "pending", "confirmed", moderator);
    await transition(sellable.id, "confirmed", "ready", worker);
    await transition(sellable.id, "ready", "shipped", worker, { courierName: "Pathao" });
    await transition(sellable.id, "shipped", "returned", manager, {
      reason: "Customer return",
      returnCondition: "sellable",
    });

    expect((await inventoryFor(ids.returnSellable)).on_hand).toBe(10);
    const { rows: sellableLedger } = await pool!.query<{
      type: string;
      on_hand_delta: number;
    }>(
      `select type, on_hand_delta from stock_ledger
       where order_id = $1 and type = 'return_restock'`,
      [sellable.id],
    );
    expect(sellableLedger).toEqual([{ type: "return_restock", on_hand_delta: 1 }]);

    const damaged = await seedOrder(ids.returnDamaged);
    await transition(damaged.id, "pending", "confirmed", moderator);
    await transition(damaged.id, "confirmed", "ready", worker);
    await transition(damaged.id, "ready", "shipped", worker, { courierName: "Pathao" });
    await transition(damaged.id, "shipped", "returned", manager, {
      reason: "Damaged in transit",
      returnCondition: "damaged",
    });

    expect((await inventoryFor(ids.returnDamaged)).on_hand).toBe(9);
    const { rows: damagedLedger } = await pool!.query<{
      type: string;
      on_hand_delta: number;
    }>(
      `select type, on_hand_delta from stock_ledger
       where order_id = $1 and type = 'damage'`,
      [damaged.id],
    );
    expect(damagedLedger).toEqual([{ type: "damage", on_hand_delta: 0 }]);
  });

  it("rejects stale and illegal transitions", async () => {
    const order = await seedOrder(ids.stale);
    await transition(order.id, "pending", "contacted", moderator);

    await expect(
      transition(order.id, "pending", "confirmed", moderator),
    ).rejects.toMatchObject({ code: "STALE_STATUS", status: 409 });

    await expect(
      transition(order.id, "contacted", "ready", moderator),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION", status: 409 });
  });

  it("enforces worker scope and permissions, and allows notes", async () => {
    const order = await seedOrder(ids.workerOrder);

    expect(await getOrderAdmin(order.id, worker)).toBeNull();

    await expect(
      transition(order.id, "pending", "confirmed", worker),
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", status: 404 });

    await transition(order.id, "pending", "confirmed", moderator);

    expect(await getOrderAdmin(order.id, worker)).not.toBeNull();

    await expect(
      transition(order.id, "confirmed", "cancelled", worker, { reason: "Nope" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    const note = await addOrderNote({
      orderId: order.id,
      note: { body: "Customer asked for an evening call.", isPinned: true },
      actor: worker,
      meta: { ip: null, userAgent: "vitest" },
    });
    expect(note.authorName).toBe(worker.name);

    const detail = await getOrderAdmin(order.id, worker);
    expect(detail!.notes[0]).toMatchObject({
      body: "Customer asked for an evening call.",
      isPinned: true,
    });

    const list = await listOrdersAdmin({ page: 1, pageSize: 100 }, worker);
    expect(
      list.items.every((item) =>
        (
          [
            "confirmed",
            "ready",
            "shipped",
            "delivered",
            "failed",
            "returned",
          ] as string[]
        ).includes(item.status),
      ),
    ).toBe(true);
    expect(list.items.some((item) => item.id === order.id)).toBe(true);

    const counts = await getOrderStatusCounts(worker);
    expect(counts.pending).toBe(0);
    expect(counts.contacted).toBe(0);
    expect(counts.confirmed).toBeGreaterThanOrEqual(1);
  });

  it("allows an owner to cancel a confirmed order", async () => {
    const order = await seedOrder(ids.cancel);
    await transition(order.id, "pending", "confirmed", moderator);

    await transition(order.id, "confirmed", "cancelled", owner, {
      reason: "Duplicate order",
    });

    expect((await inventoryFor(ids.cancel)).reserved).toBe(0);
  });

  it("bulk-ships ready orders and reports confirmed orders as failures", async () => {
    const ready = await seedOrder(ids.bulkReady);
    const confirmed = await seedOrder(ids.bulkConfirmed);

    await transition(ready.id, "pending", "confirmed", moderator);
    await transition(ready.id, "confirmed", "ready", worker);

    await transition(confirmed.id, "pending", "confirmed", moderator);

    const result = await shipDeliveryOrders({
      orderIds: [ready.id, confirmed.id],
      courierName: "Pathao",
      trackingCode: "BULK-1",
      actor: worker,
      meta: { ip: null, userAgent: "vitest" },
    });

    expect(result.shipped).toEqual([
      { orderId: ready.id, orderNumber: ready.orderNumber },
    ]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]).toMatchObject({
      orderId: confirmed.id,
      code: "STALE_STATUS",
    });

    expect(await inventoryFor(ids.bulkReady)).toEqual({
      on_hand: 9,
      reserved: 0,
      available: 9,
    });

    const { rows } = await pool!.query<{ status: string }>(
      `select status from orders where id = $1`,
      [confirmed.id],
    );
    expect(rows[0]!.status).toBe("confirmed");

    const exported = await buildDeliveryExport({
      actor: worker,
      meta: { ip: null, userAgent: "vitest" },
    });
    expect(exported.csv.startsWith("\uFEFF")).toBe(true);
    expect(exported.csv).toContain("Order,Customer,Phone");
    expect(exported.csv).toContain(confirmed.orderNumber);
    expect(exported.csv).not.toContain(ready.orderNumber);
    expect(exported.csv).toContain("'+8801812345678");

    const { rows: audit } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from audit_log where entity_type = 'delivery' and action = 'delivery.exported'`,
    );
    expect(audit[0]!.count).toBeGreaterThanOrEqual(1);
  });

  it("corrects customer details before shipping and recomputes the fee", async () => {
    const order = await seedOrder(ids.details);
    const before = await getOrderAdmin(order.id, owner);
    expect(before).not.toBeNull();

    const result = await updateOrderCustomerDetails({
      orderId: order.id,
      actor: manager,
      meta: { ip: null, userAgent: "vitest" },
      values: detailsInput({
        version: before!.version,
        customerPhone: "+8801711111111",
        districtId: ids.district2,
        upazilaId: ids.upazila2,
        area: "Halishahar",
        addressLine: "House 9, Road 2, Block C",
        reason: "Customer moved to another district",
      }),
    });

    expect(result.changed).toEqual(
      expect.arrayContaining(["phone", "address", "delivery fee"]),
    );
    expect(result.deliveryFeeMinor).toBe(12000);
    expect(result.totalMinor).toBe(before!.subtotalMinor + 12000);
    expect(result.version).toBe(before!.version + 1);

    const after = await getOrderAdmin(order.id, owner);
    expect(after).toMatchObject({
      customerPhone: "+8801711111111",
      districtName: expect.stringContaining("District 2"),
      upazilaName: expect.stringContaining("Upazila 2"),
      area: "Halishahar",
      deliveryFeeMinor: 12000,
      totalMinor: before!.subtotalMinor + 12000,
      version: before!.version + 1,
      status: "pending",
    });
    expect(await inventoryFor(ids.details)).toEqual({
      on_hand: 10,
      reserved: 1,
      available: 9,
    });

    const { rows: events } = await pool!.query<{
      from_status: string;
      to_status: string;
      metadata: { kind: string };
    }>(
      `select from_status, to_status, metadata from order_events
       where order_id = $1 order by id desc limit 1`,
      [order.id],
    );
    expect(events[0]).toMatchObject({
      from_status: "pending",
      to_status: "pending",
    });
    expect(events[0]!.metadata.kind).toBe("customer_details_updated");

    const { rows: audit } = await pool!.query<{ action: string }>(
      `select action from audit_log
       where entity_id = $1 and action = 'order.details_updated'`,
      [order.id],
    );
    expect(audit).toHaveLength(1);
  });

  it("does not write an event when the details did not change", async () => {
    const order = await seedOrder(ids.detailsNoop);
    const before = await getOrderAdmin(order.id, owner);

    const result = await updateOrderCustomerDetails({
      orderId: order.id,
      actor: manager,
      values: detailsInput({ version: before!.version }),
    });

    expect(result.changed).toEqual([]);
    expect(result.eventId).toBe(0);
    expect(result.version).toBe(before!.version);

    const { rows } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from order_events where order_id = $1`,
      [order.id],
    );
    expect(rows[0]!.count).toBe(1);
  });

  it("refuses detail edits after shipping and on a stale version", async () => {
    const shipped = await seedOrder(ids.detailsStale);
    await transition(shipped.id, "pending", "confirmed", manager);
    await transition(shipped.id, "confirmed", "ready", manager);
    await transition(shipped.id, "ready", "shipped", manager, {
      courierName: "Pathao",
    });

    const afterShip = await getOrderAdmin(shipped.id, owner);
    await expect(
      updateOrderCustomerDetails({
        orderId: shipped.id,
        actor: manager,
        values: detailsInput({ version: afterShip!.version }),
      }),
    ).rejects.toMatchObject({ code: "ORDER_NOT_EDITABLE", status: 409 });

    const stale = await seedOrder(ids.detailsAddress);
    const current = await getOrderAdmin(stale.id, owner);
    await expect(
      updateOrderCustomerDetails({
        orderId: stale.id,
        actor: manager,
        values: detailsInput({ version: current!.version + 5 }),
      }),
    ).rejects.toMatchObject({ code: "STALE_STATUS", status: 409 });
  });

  it("rejects an invalid phone and a mismatched address chain", async () => {
    const order = await seedOrder(ids.detailsInvalid);
    const before = await getOrderAdmin(order.id, owner);

    await expect(
      updateOrderCustomerDetails({
        orderId: order.id,
        actor: manager,
        values: detailsInput({ version: before!.version, customerPhone: "123" }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_PHONE", status: 400 });

    await expect(
      updateOrderCustomerDetails({
        orderId: order.id,
        actor: manager,
        values: detailsInput({
          version: before!.version,
          districtId: ids.district2,
          upazilaId: ids.upazila,
        }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_ADDRESS", status: 400 });
  });
});
