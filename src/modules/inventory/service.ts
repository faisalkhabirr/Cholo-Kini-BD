import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { inventory, orderItems, stockLedger } from "@/db/schema/index";
import { InventoryError } from "./errors";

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
