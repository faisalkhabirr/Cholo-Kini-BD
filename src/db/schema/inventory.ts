import {
  bigserial,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { productVariants } from "./catalog";
import { stockLedgerTypeEnum } from "./enums";
import { orders } from "./orders";
import { users } from "./staff";

export const inventory = pgTable(
  "inventory",
  {
    variantId: uuid("variant_id")
      .primaryKey()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    onHand: integer("on_hand").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    available: integer("available").generatedAlwaysAs(sql`on_hand - reserved`),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("inventory_on_hand_non_negative", sql`${table.onHand} >= 0`),
    check("inventory_reserved_non_negative", sql`${table.reserved} >= 0`),
    check("inventory_reserved_lte_on_hand", sql`${table.reserved} <= ${table.onHand}`),
    check(
      "inventory_low_stock_threshold_non_negative",
      sql`${table.lowStockThreshold} >= 0`,
    ),
    index("inventory_available_idx").on(table.available),
    index("inventory_low_stock_idx")
      .on(table.variantId)
      .where(sql`${table.available} <= ${table.lowStockThreshold}`),
  ],
);

export const stockLedger = pgTable(
  "stock_ledger",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    type: stockLedgerTypeEnum("type").notNull(),
    qty: integer("qty").notNull(),
    onHandDelta: integer("on_hand_delta").notNull(),
    reservedDelta: integer("reserved_delta").notNull(),
    reason: text("reason"),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("stock_ledger_variant_created_idx").on(table.variantId, table.createdAt),
    index("stock_ledger_order_idx").on(table.orderId),
    index("stock_ledger_type_created_idx").on(table.type, table.createdAt),
    uniqueIndex("stock_ledger_idempotency_key_unique").on(table.idempotencyKey),
    check("stock_ledger_qty_positive", sql`${table.qty} > 0`),
  ],
);
