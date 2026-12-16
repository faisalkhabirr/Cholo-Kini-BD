import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  inventory,
  orderItems,
  orders,
  products,
  productVariants,
  stockLedger,
  users,
} from "@/db/schema/index";
import { recordAudit } from "@/modules/audit/service";
import { revalidateCatalogCache } from "@/modules/catalog/cache-invalidation";
import { hasPermission } from "@/modules/auth/permissions";
import type { PublicUser } from "@/modules/auth/service";
import { InventoryError } from "./errors";
import type { InventoryListQuery, StockAdjustmentInput } from "./schemas";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type StockLine = {
  variantId: string;
  qty: number;
};

export type StockEffectInput = {
  tx: Transaction;
  orderId: string;
  orderNumber: string;
  lines: StockLine[];
  actorId: string | null;
};

export type InventoryListItem = {
  variantId: string;
  productId: string;
  productName: string;
  productSlug: string;
  productStatus: "DRAFT" | "ACTIVE" | "ARCHIVED";
  variantTitle: string;
  sku: string;
  variantActive: boolean;
  priceMinor: number;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  updatedAt: Date;
};

export type StockLedgerRow = {
  id: number;
  type: string;
  qty: number;
  onHandDelta: number;
  reservedDelta: number;
  reason: string | null;
  orderId: string | null;
  orderNumber: string | null;
  actorName: string | null;
  createdAt: Date;
};

export async function loadOrderStockLines(
  tx: Transaction,
  orderId: string,
): Promise<StockLine[]> {
  const rows = await tx
    .select({ variantId: orderItems.variantId, qty: orderItems.qty })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  const lines: StockLine[] = [];
  for (const row of rows) {
    if (!row.variantId) {
      throw new InventoryError(
        "VARIANT_MISSING",
        409,
        "An order item no longer has a variant and cannot change stock.",
      );
    }
    lines.push({ variantId: row.variantId, qty: row.qty });
  }

  return lines.sort((a, b) => a.variantId.localeCompare(b.variantId));
}

/**
 * Confirm only locks the reservation logically; inventory does not change.
 * A zero-delta ledger row records the lock for reconciliation.
 */
export async function confirmOrderStock(input: StockEffectInput): Promise<void> {
  for (const line of input.lines) {
    await input.tx.insert(stockLedger).values({
      variantId: line.variantId,
      orderId: input.orderId,
      type: "confirm_lock",
      qty: line.qty,
      onHandDelta: 0,
      reservedDelta: 0,
      reason: `Order ${input.orderNumber} confirmed`,
      actorId: input.actorId,
      idempotencyKey: `${input.orderId}:confirm:${line.variantId}`,
    });
  }
}

export async function releaseOrderStock(input: StockEffectInput): Promise<void> {
  for (const line of input.lines) {
    const updated = await input.tx
      .update(inventory)
      .set({
        reserved: sql`${inventory.reserved} - ${line.qty}`,
        version: sql`${inventory.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(inventory.variantId, line.variantId),
          sql`${inventory.reserved} >= ${line.qty}`,
        ),
      )
      .returning({ variantId: inventory.variantId });

    if (updated.length !== 1) {
      throw new InventoryError(
        "RESERVATION_MISMATCH",
        409,
        "Reserved stock does not match this order. Reconcile inventory before retrying.",
      );
    }

    await input.tx.insert(stockLedger).values({
      variantId: line.variantId,
      orderId: input.orderId,
      type: "release",
      qty: line.qty,
      onHandDelta: 0,
      reservedDelta: -line.qty,
      reason: `Order ${input.orderNumber} released`,
      actorId: input.actorId,
      idempotencyKey: `${input.orderId}:release:${line.variantId}`,
    });
  }
}

export async function deductOrderForShipment(
  input: StockEffectInput,
): Promise<void> {
  for (const line of input.lines) {
    const updated = await input.tx
      .update(inventory)
      .set({
        onHand: sql`${inventory.onHand} - ${line.qty}`,
        reserved: sql`${inventory.reserved} - ${line.qty}`,
        version: sql`${inventory.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(inventory.variantId, line.variantId),
          sql`${inventory.reserved} >= ${line.qty}`,
          sql`${inventory.onHand} >= ${line.qty}`,
        ),
      )
      .returning({ variantId: inventory.variantId });

    if (updated.length !== 1) {
      throw new InventoryError(
        "INVENTORY_MISMATCH",
        409,
        "On-hand or reserved stock does not match this order. Reconcile inventory before shipping.",
      );
    }

    await input.tx.insert(stockLedger).values({
      variantId: line.variantId,
      orderId: input.orderId,
      type: "ship_deduct",
      qty: line.qty,
      onHandDelta: -line.qty,
      reservedDelta: -line.qty,
      reason: `Order ${input.orderNumber} shipped`,
      actorId: input.actorId,
      idempotencyKey: `${input.orderId}:ship:${line.variantId}`,
    });
  }
}

export async function returnOrderStock(
  input: StockEffectInput & { condition: "sellable" | "damaged" },
): Promise<void> {
  for (const line of input.lines) {
    if (input.condition === "sellable") {
      const updated = await input.tx
        .update(inventory)
        .set({
          onHand: sql`${inventory.onHand} + ${line.qty}`,
          version: sql`${inventory.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(inventory.variantId, line.variantId))
        .returning({ variantId: inventory.variantId });

      if (updated.length !== 1) {
        throw new InventoryError(
          "INVENTORY_MISMATCH",
          409,
          "Inventory is missing for an order item. Reconcile before restocking.",
        );
      }
    }

    await input.tx.insert(stockLedger).values({
      variantId: line.variantId,
      orderId: input.orderId,
      type: input.condition === "sellable" ? "return_restock" : "damage",
      qty: line.qty,
      onHandDelta: input.condition === "sellable" ? line.qty : 0,
      reservedDelta: 0,
      reason: `Order ${input.orderNumber} returned (${input.condition})`,
      actorId: input.actorId,
      idempotencyKey: `${input.orderId}:return:${line.variantId}`,
    });
  }
}

const inventorySelection = {
  variantId: inventory.variantId,
  productId: products.id,
  productName: products.name,
  productSlug: products.slug,
  productStatus: products.status,
  variantTitle: productVariants.title,
  sku: productVariants.sku,
  variantActive: productVariants.isActive,
  priceMinor: productVariants.priceMinor,
  onHand: inventory.onHand,
  reserved: inventory.reserved,
  available: inventory.available,
  lowStockThreshold: inventory.lowStockThreshold,
  updatedAt: inventory.updatedAt,
};

function inventoryWhere(query: InventoryListQuery): SQL | undefined {
  const conditions: SQL[] = [];

  if (query.q) {
    const pattern = `%${query.q}%`;
    const search = or(
      ilike(productVariants.sku, pattern),
      ilike(productVariants.title, pattern),
      ilike(products.name, pattern),
    );
    if (search) conditions.push(search);
  }

  if (query.lowStock === "true") {
    conditions.push(sql`${inventory.available} <= ${inventory.lowStockThreshold}`);
  }
  if (query.lowStock === "false") {
    conditions.push(sql`${inventory.available} > ${inventory.lowStockThreshold}`);
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function listInventoryAdmin(query: InventoryListQuery): Promise<{
  items: InventoryListItem[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}> {
  const where = inventoryWhere(query);
  const offset = (query.page - 1) * query.pageSize;

  const [rows, totalRows] = await Promise.all([
    db
      .select(inventorySelection)
      .from(inventory)
      .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(where)
      .orderBy(
        sql`${inventory.available} <= ${inventory.lowStockThreshold} DESC`,
        asc(products.name),
        asc(productVariants.sortOrder),
      )
      .limit(query.pageSize)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(inventory)
      .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(where),
  ]);

  const total = totalRows[0]?.total ?? 0;

  return {
    items: rows.map((row) => {
      const available = row.available ?? row.onHand - row.reserved;
      return {
        ...row,
        available,
        isLowStock: available <= row.lowStockThreshold,
      };
    }),
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
  };
}

export async function getInventoryDetail(
  variantId: string,
): Promise<InventoryListItem | null> {
  const [row] = await db
    .select(inventorySelection)
    .from(inventory)
    .innerJoin(productVariants, eq(inventory.variantId, productVariants.id))
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(eq(inventory.variantId, variantId))
    .limit(1);

  if (!row) return null;

  const available = row.available ?? row.onHand - row.reserved;
  return {
    ...row,
    available,
    isLowStock: available <= row.lowStockThreshold,
  };
}

export async function listStockLedger(
  variantId: string,
  limit = 100,
): Promise<StockLedgerRow[]> {
  return db
    .select({
      id: stockLedger.id,
      type: stockLedger.type,
      qty: stockLedger.qty,
      onHandDelta: stockLedger.onHandDelta,
      reservedDelta: stockLedger.reservedDelta,
      reason: stockLedger.reason,
      orderId: stockLedger.orderId,
      orderNumber: orders.orderNumber,
      actorName: users.name,
      createdAt: stockLedger.createdAt,
    })
    .from(stockLedger)
    .leftJoin(orders, eq(stockLedger.orderId, orders.id))
    .leftJoin(users, eq(stockLedger.actorId, users.id))
    .where(eq(stockLedger.variantId, variantId))
    .orderBy(desc(stockLedger.id))
    .limit(Math.min(Math.max(limit, 1), 500));
}

export type StockAdjustmentResult = {
  duplicate: boolean;
  ledgerId: number;
  onHand: number;
  reserved: number;
  available: number;
};

function unwrapPgError(error: unknown): { code?: string; constraint?: string } {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
    const candidate = current as {
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (typeof candidate.code === "string") {
      return {
        code: candidate.code,
        constraint:
          typeof candidate.constraint === "string" ? candidate.constraint : undefined,
      };
    }
    current = candidate.cause;
  }
  return {};
}

async function existingAdjustment(
  idempotencyKey: string,
): Promise<{ ledgerId: number; variantId: string } | null> {
  const [row] = await db
    .select({ ledgerId: stockLedger.id, variantId: stockLedger.variantId })
    .from(stockLedger)
    .where(eq(stockLedger.idempotencyKey, idempotencyKey))
    .limit(1);
  return row ?? null;
}

async function currentInventory(variantId: string) {
  const [row] = await db
    .select({
      onHand: inventory.onHand,
      reserved: inventory.reserved,
      available: inventory.available,
    })
    .from(inventory)
    .where(eq(inventory.variantId, variantId))
    .limit(1);
  if (!row) return null;
  return {
    ...row,
    available: row.available ?? row.onHand - row.reserved,
  };
}

export async function adjustStock(input: {
  variantId: string;
  adjustment: StockAdjustmentInput;
  idempotencyKey: string;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<StockAdjustmentResult> {
  const permission =
    input.adjustment.delta > 0 ? "inventory.restock" : "inventory.adjust";
  if (!hasPermission(input.actor.role, permission)) {
    throw new InventoryError(
      "FORBIDDEN",
      403,
      "You do not have permission for this stock adjustment.",
    );
  }

  const existing = await existingAdjustment(input.idempotencyKey);
  if (existing) {
    if (existing.variantId !== input.variantId) {
      throw new InventoryError(
        "IDEMPOTENCY_CONFLICT",
        409,
        "This idempotency key was used for a different variant.",
      );
    }
    const current = await currentInventory(input.variantId);
    if (!current) {
      throw new InventoryError("VARIANT_NOT_FOUND", 404, "Variant not found.");
    }
    return { duplicate: true, ledgerId: existing.ledgerId, ...current };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [before] = await tx
        .select({
          onHand: inventory.onHand,
          reserved: inventory.reserved,
        })
        .from(inventory)
        .where(eq(inventory.variantId, input.variantId))
        .limit(1);

      if (!before) {
        throw new InventoryError("VARIANT_NOT_FOUND", 404, "Variant not found.");
      }

      const [updated] = await tx
        .update(inventory)
        .set({
          onHand: sql`${inventory.onHand} + ${input.adjustment.delta}`,
          version: sql`${inventory.version} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventory.variantId, input.variantId),
            sql`${inventory.onHand} + ${input.adjustment.delta} >= ${inventory.reserved}`,
          ),
        )
        .returning({
          onHand: inventory.onHand,
          reserved: inventory.reserved,
          available: inventory.available,
        });

      if (!updated) {
        throw new InventoryError(
          "INSUFFICIENT_STOCK",
          409,
          "This adjustment would make on-hand stock lower than reserved stock.",
        );
      }

      const [ledger] = await tx
        .insert(stockLedger)
        .values({
          variantId: input.variantId,
          type: input.adjustment.type,
          qty: Math.abs(input.adjustment.delta),
          onHandDelta: input.adjustment.delta,
          reservedDelta: 0,
          reason: input.adjustment.reason,
          actorId: input.actor.id,
          idempotencyKey: input.idempotencyKey,
        })
        .returning({ id: stockLedger.id });

      return {
        before,
        after: {
          onHand: updated.onHand,
          reserved: updated.reserved,
          available: updated.available ?? updated.onHand - updated.reserved,
        },
        ledgerId: ledger!.id,
      };
    });

    await recordAudit({
      actorId: input.actor.id,
      actorRole: input.actor.role,
      action:
        input.adjustment.delta > 0 ? "inventory.restocked" : "inventory.adjusted",
      entityType: "inventory",
      entityId: input.variantId,
      before: result.before,
      after: {
        ...result.after,
        delta: input.adjustment.delta,
        type: input.adjustment.type,
        reason: input.adjustment.reason,
      },
      ip: input.meta?.ip ?? null,
      userAgent: input.meta?.userAgent ?? null,
    });

    revalidateCatalogCache();

    return {
      duplicate: false,
      ledgerId: result.ledgerId,
      ...result.after,
    };
  } catch (error) {
    const pgError = unwrapPgError(error);
    if (
      pgError.code === "23505" &&
      pgError.constraint === "stock_ledger_idempotency_key_unique"
    ) {
      const raced = await existingAdjustment(input.idempotencyKey);
      if (raced && raced.variantId === input.variantId) {
        const current = await currentInventory(input.variantId);
        if (current) {
          return { duplicate: true, ledgerId: raced.ledgerId, ...current };
        }
      }
    }
    throw error;
  }
}

export type InventoryMismatch = {
  variantId: string;
  sku: string;
  productName: string;
  onHand: number;
  reserved: number;
  ledgerOnHand: number;
  ledgerReserved: number;
};

export async function reconcileInventory(): Promise<{
  checked: number;
  mismatches: InventoryMismatch[];
}> {
  const result = await db.execute(sql`
    select
      i.variant_id,
      pv.sku,
      p.name as product_name,
      i.on_hand,
      i.reserved,
      coalesce(sum(sl.on_hand_delta), 0)::int as ledger_on_hand,
      coalesce(sum(sl.reserved_delta), 0)::int as ledger_reserved
    from inventory i
    inner join product_variants pv on pv.id = i.variant_id
    inner join products p on p.id = pv.product_id
    left join stock_ledger sl on sl.variant_id = i.variant_id
    group by i.variant_id, pv.sku, p.name, i.on_hand, i.reserved
    having
      i.on_hand <> coalesce(sum(sl.on_hand_delta), 0)
      or i.reserved <> coalesce(sum(sl.reserved_delta), 0)
    order by p.name, pv.sku
  `);

  const rows = result.rows as Array<{
    variant_id: string;
    sku: string;
    product_name: string;
    on_hand: number;
    reserved: number;
    ledger_on_hand: number;
    ledger_reserved: number;
  }>;

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(inventory);

  return {
    checked: countRow?.total ?? 0,
    mismatches: rows.map((row) => ({
      variantId: row.variant_id,
      sku: row.sku,
      productName: row.product_name,
      onHand: row.on_hand,
      reserved: row.reserved,
      ledgerOnHand: row.ledger_on_hand,
      ledgerReserved: row.ledger_reserved,
    })),
  };
}
