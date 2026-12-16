import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicUser } from "@/modules/auth/service";
import type { StockAdjustmentInput } from "@/modules/inventory/schemas";
import {
  adjustStock,
  getInventoryDetail,
  listInventoryAdmin,
  listStockLedger,
  reconcileInventory,
} from "@/modules/inventory/service";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  : null;

const suffix = randomUUID().slice(0, 8);
const ids = {
  category: randomUUID(),
  product: randomUUID(),
  variant: randomUUID(),
  worker: randomUUID(),
  manager: randomUUID(),
};

const worker: PublicUser = {
  id: ids.worker,
  name: "Inventory Worker",
  email: `inventory-worker-${suffix}@test.local`,
  role: "WORKER",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};

const manager: PublicUser = {
  id: ids.manager,
  name: "Inventory Manager",
  email: `inventory-manager-${suffix}@test.local`,
  role: "MANAGER",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};

async function seed() {
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Inventory ${suffix}`, `inventory-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Inventory product ${suffix}`, `inventory-product-${suffix}`],
  );
  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, options, option_signature, price_minor, is_active)
     values ($1, $2, $3, 'Default', '{}'::jsonb, 'default', 100000, true)`,
    [ids.variant, ids.product, `INV-${suffix}`],
  );
  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved, low_stock_threshold)
     values ($1, 10, 0, 5)`,
    [ids.variant],
  );
  await pool!.query(
    `insert into stock_ledger
       (variant_id, type, qty, on_hand_delta, reserved_delta, reason, idempotency_key)
     values ($1, 'initial', 10, 10, 0, 'Test opening stock', $2)`,
    [ids.variant, `initial:${ids.variant}`],
  );

  for (const user of [worker, manager]) {
    await pool!.query(
      `insert into users (id, name, email, password_hash, role, status)
       values ($1, $2, $3, 'not-a-real-hash', $4, 'ACTIVE')`,
      [user.id, user.name, user.email, user.role],
    );
  }
}

async function cleanup() {
  await pool!.query(`delete from stock_ledger where variant_id = $1`, [ids.variant]);
  await pool!.query(`delete from audit_log where entity_id = $1`, [ids.variant]);
  await pool!.query(`delete from products where id = $1`, [ids.product]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from users where id = any($1::uuid[])`, [
    [worker.id, manager.id],
  ]);
}

async function inventoryRow() {
  const { rows } = await pool!.query<{
    on_hand: number;
    reserved: number;
    available: number;
  }>(`select on_hand, reserved, available from inventory where variant_id = $1`, [
    ids.variant,
  ]);
  return rows[0]!;
}

async function adjust(
  delta: number,
  type: StockAdjustmentInput["type"],
  actor: PublicUser,
  key: string,
) {
  return adjustStock({
    variantId: ids.variant,
    adjustment: { delta, type, reason: `Test ${type} ${delta}` },
    idempotencyKey: key,
    actor,
    meta: { ip: null, userAgent: "vitest" },
  });
}

describe.skipIf(!runIntegration)("inventory operations", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("lists and searches inventory with low-stock state", async () => {
    const all = await listInventoryAdmin({ page: 1, pageSize: 50 });
    const item = all.items.find((row) => row.variantId === ids.variant);
    expect(item).toMatchObject({
      sku: `INV-${suffix}`,
      onHand: 10,
      reserved: 0,
      available: 10,
      isLowStock: false,
    });

    const search = await listInventoryAdmin({
      q: `INV-${suffix}`,
      page: 1,
      pageSize: 50,
    });
    expect(search.items.some((row) => row.variantId === ids.variant)).toBe(true);

    const detail = await getInventoryDetail(ids.variant);
    expect(detail?.onHand).toBe(10);
  });

  it("restocks with idempotency and records the ledger and audit", async () => {
    const key = randomUUID();
    const first = await adjust(5, "restock", worker, key);
    expect(first).toMatchObject({ duplicate: false, onHand: 15, available: 15 });

    const duplicate = await adjust(5, "restock", worker, key);
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.onHand).toBe(15);
    expect(await inventoryRow()).toEqual({ on_hand: 15, reserved: 0, available: 15 });

    const ledger = await listStockLedger(ids.variant);
    expect(
      ledger.filter((row) => row.type === "restock" && row.onHandDelta === 5),
    ).toHaveLength(1);

    const { rows: audit } = await pool!.query<{ action: string }>(
      `select action from audit_log where entity_id = $1 and action = 'inventory.restocked'`,
      [ids.variant],
    );
    expect(audit).toHaveLength(1);
  });

  it("allows a manager correction but blocks Worker write-offs", async () => {
    await expect(adjust(-1, "damage", worker, randomUUID())).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });

    const result = await adjust(-3, "adjustment", manager, randomUUID());
    expect(result).toMatchObject({ duplicate: false, onHand: 12, available: 12 });
  });

  it("rejects adjustments that would put on-hand below reserved", async () => {
    await pool!.query(`update inventory set reserved = 5 where variant_id = $1`, [
      ids.variant,
    ]);

    await expect(
      adjust(-8, "adjustment", manager, randomUUID()),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", status: 409 });

    expect(await inventoryRow()).toEqual({ on_hand: 12, reserved: 5, available: 7 });

    await pool!.query(`update inventory set reserved = 0 where variant_id = $1`, [
      ids.variant,
    ]);
  });

  it("reports low stock below the threshold", async () => {
    await adjust(-8, "adjustment", manager, randomUUID());
    expect(await inventoryRow()).toEqual({ on_hand: 4, reserved: 0, available: 4 });

    const low = await listInventoryAdmin({
      lowStock: "true",
      page: 1,
      pageSize: 50,
    });
    const item = low.items.find((row) => row.variantId === ids.variant);
    expect(item?.isLowStock).toBe(true);
  });

  it("reconciles the ledger against the inventory projection", async () => {
    const clean = await reconcileInventory();
    expect(clean.mismatches).toHaveLength(0);
    expect(clean.checked).toBeGreaterThanOrEqual(1);

    await pool!.query(
      `update inventory set on_hand = on_hand + 1 where variant_id = $1`,
      [ids.variant],
    );

    const dirty = await reconcileInventory();
    expect(dirty.mismatches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          variantId: ids.variant,
          onHand: 5,
          ledgerOnHand: 4,
        }),
      ]),
    );

    await pool!.query(
      `update inventory set on_hand = on_hand - 1 where variant_id = $1`,
      [ids.variant],
    );
    expect((await reconcileInventory()).mismatches).toHaveLength(0);
  });
});
