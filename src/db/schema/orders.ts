import {
  bigserial,
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { citext, inet } from "./custom-types";
import {
  orderSourceEnum,
  orderStatusEnum,
  paymentMethodEnum,
  paymentStatusEnum,
} from "./enums";
import { productVariants } from "./catalog";
import { districts, divisions, upazilas } from "./geo";
import { users } from "./staff";

export const orderNumberSequence = pgSequence("order_number_seq", {
  startWith: 1,
  increment: 1,
});

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: text("order_number").notNull(),
    status: orderStatusEnum("status").notNull().default("pending"),
    paymentMethod: paymentMethodEnum("payment_method").notNull().default("cod"),
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("cod_pending"),

    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerEmail: citext("customer_email"),

    divisionId: uuid("division_id").references(() => divisions.id, { onDelete: "set null" }),
    districtId: uuid("district_id").references(() => districts.id, { onDelete: "set null" }),
    upazilaId: uuid("upazila_id").references(() => upazilas.id, { onDelete: "set null" }),
    divisionName: text("division_name"),
    districtName: text("district_name"),
    upazilaName: text("upazila_name"),
    area: text("area"),
    addressLine: text("address_line").notNull(),
    city: text("city"),
    landmark: text("landmark"),
    postcode: text("postcode"),
    shippingMethod: text("shipping_method"),
    shippingMismatch: boolean("shipping_mismatch").notNull().default(false),
    customerNote: text("customer_note"),
    adminNote: text("admin_note"),

    subtotalMinor: integer("subtotal_minor").notNull(),
    discountMinor: integer("discount_minor").notNull().default(0),
    deliveryFeeMinor: integer("delivery_fee_minor").notNull().default(0),
    totalMinor: integer("total_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("BDT"),
    itemCount: integer("item_count").notNull(),

    source: orderSourceEnum("source").notNull().default("other"),
    analyticsConsent: boolean("analytics_consent").notNull().default(false),
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    fbclid: text("fbclid"),
    ip: inet("ip"),
    userAgent: text("user_agent"),

    idempotencyKey: text("idempotency_key").notNull(),
    accessKeyHash: text("access_key_hash").notNull(),
    reservationExpiresAt: timestamp("reservation_expires_at", {
      withTimezone: true,
    }).notNull(),
    shipBy: timestamp("ship_by", { withTimezone: true }),
    shipAlertSentAt: timestamp("ship_alert_sent_at", { withTimezone: true }),
    shipByExtendedAt: timestamp("ship_by_extended_at", { withTimezone: true }),

    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    cancelledReason: text("cancelled_reason"),
    courierName: text("courier_name"),
    trackingCode: text("tracking_code"),

    version: integer("version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("orders_order_number_unique").on(table.orderNumber),
    uniqueIndex("orders_idempotency_key_unique").on(table.idempotencyKey),
    index("orders_status_created_idx").on(table.status, table.createdAt),
    index("orders_created_at_idx").on(table.createdAt),
    index("orders_customer_phone_idx").on(table.customerPhone),
    index("orders_district_idx").on(table.districtId),
    index("orders_updated_at_id_idx").on(table.updatedAt, table.id),
    index("orders_reservation_expiry_idx")
      .on(table.reservationExpiresAt)
      .where(sql`${table.status} IN ('pending', 'contacted')`),
    index("orders_ship_by_idx")
      .on(table.shipBy)
      .where(sql`${table.status} IN ('confirmed', 'ready')`),
    check(
      "orders_total_check",
      sql`${table.totalMinor} = ${table.subtotalMinor} - ${table.discountMinor} + ${table.deliveryFeeMinor}`,
    ),
    check("orders_item_count_positive", sql`${table.itemCount} > 0`),
    check(
      "orders_amounts_non_negative",
      sql`${table.subtotalMinor} >= 0 AND ${table.discountMinor} >= 0 AND ${table.deliveryFeeMinor} >= 0 AND ${table.totalMinor} >= 0`,
    ),
    check(
      "orders_customer_phone_format",
      sql`customer_phone ~ '^\\+8801[3-9][0-9]{8}$'`,
    ),
    check(
      "orders_shipping_method_check",
      sql`${table.shippingMethod} IS NULL OR ${table.shippingMethod} IN ('inside_ctg', 'outside_ctg')`,
    ),
    check(
      "orders_customer_email_format",
      sql`customer_email IS NULL OR customer_email ~* '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'`,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    productSnapshot: jsonb("product_snapshot").$type<Record<string, unknown>>().notNull(),
    sku: text("sku").notNull(),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    qty: integer("qty").notNull(),
    lineTotalMinor: integer("line_total_minor").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("order_items_order_idx").on(table.orderId),
    index("order_items_variant_idx").on(table.variantId),
    check("order_items_qty_positive", sql`${table.qty} > 0`),
    check("order_items_unit_price_non_negative", sql`${table.unitPriceMinor} >= 0`),
    check(
      "order_items_line_total_check",
      sql`${table.lineTotalMinor} = ${table.unitPriceMinor} * ${table.qty}`,
    ),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: orderStatusEnum("from_status"),
    toStatus: orderStatusEnum("to_status").notNull(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("order_events_order_created_idx").on(table.orderId, table.createdAt)],
);

export const orderNotes = pgTable(
  "order_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    isPinned: boolean("is_pinned").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("order_notes_order_created_idx").on(table.orderId, table.createdAt)],
);
