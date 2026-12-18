import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  emailOutbox,
  inventory,
  orderEvents,
  orderItems,
  orders,
  stockLedger,
} from "@/db/schema/index";
import { deriveOrderAccessKey, hashOrderAccessKey } from "@/lib/order-access-key";
import { normalizeBdPhone } from "@/lib/phone";
import {
  hasCityShippingMismatch,
  shippingFeeMinor,
  shippingMethodLabel,
  type ShippingMethod,
} from "@/lib/shipping";
import { revalidateCatalogCache } from "@/modules/catalog/cache-invalidation";
import { getPublicCheckoutVariants } from "@/modules/catalog/public";
import { notifyOrderEvent } from "@/modules/orders/realtime";
import { CheckoutError } from "./errors";
import {
  MAX_QTY_PER_ITEM,
  customerEmailSchema,
  type CheckoutOrderInput,
  type QuoteRequest,
} from "./schemas";

export type CheckoutQuoteLine = {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantTitle: string;
  sku: string;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
  inStock: boolean;
};

export type CheckoutQuote = {
  lines: CheckoutQuoteLine[];
  subtotalMinor: number;
  delivery: {
    method: ShippingMethod;
    label: string;
    feeMinor: number;
  } | null;
  deliveryFeeMinor: number | null;
  totalMinor: number | null;
};

/**
 * Read-only price and delivery quote. Order creation and stock reservation
 * belong to the transactional checkout API (WP8).
 */
export async function getCheckoutQuote(input: QuoteRequest): Promise<CheckoutQuote> {
  const qtyByVariant = new Map<string, number>();

  for (const line of input.items) {
    const qty = (qtyByVariant.get(line.variantId) ?? 0) + line.qty;
    if (qty > MAX_QTY_PER_ITEM) {
      throw new CheckoutError(
        "CART_QTY_LIMIT",
        400,
        `The maximum quantity for one item is ${MAX_QTY_PER_ITEM}.`,
      );
    }
    qtyByVariant.set(line.variantId, qty);
  }

  const variantIds = [...qtyByVariant.keys()];
  const rows = await getPublicCheckoutVariants(variantIds);
  const byId = new Map(rows.map((row) => [row.variantId, row]));
  if (rows.length !== variantIds.length) {
    throw new CheckoutError(
      "CART_ITEM_UNAVAILABLE",
      400,
      "One or more items are no longer available. Remove them and try again.",
    );
  }

  const lines = variantIds.map((variantId) => {
    const row = byId.get(variantId)!;
    const qty = qtyByVariant.get(variantId)!;
    return {
      variantId,
      productId: row.productId,
      productSlug: row.productSlug,
      productName: row.productName,
      variantTitle: row.variantTitle,
      sku: row.sku,
      unitPriceMinor: row.unitPriceMinor,
      qty,
      lineTotalMinor: row.unitPriceMinor * qty,
      inStock: row.inStock,
    };
  });

  const subtotalMinor = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);

  let delivery: CheckoutQuote["delivery"] = null;
  if (input.shippingMethod) {
    delivery = {
      method: input.shippingMethod,
      label: shippingMethodLabel(input.shippingMethod) ?? input.shippingMethod,
      feeMinor: shippingFeeMinor(input.shippingMethod),
    };
  }

  const deliveryFeeMinor = delivery ? delivery.feeMinor : null;

  return {
    lines,
    subtotalMinor,
    delivery,
    deliveryFeeMinor,
    totalMinor: deliveryFeeMinor === null ? null : subtotalMinor + deliveryFeeMinor,
  };
}

export type OrderStatus = typeof orders.$inferSelect.status;

export type CreateOrderInput = CheckoutOrderInput & {
  idempotencyKey: string;
  meta: {
    ip: string | null;
    userAgent: string | null;
  };
};

export type CreateOrderResult = {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  totalMinor: number;
  currency: "BDT";
  reservationExpiresAt: Date;
  created: boolean;
};

type OrderSummaryRow = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  totalMinor: number;
  reservationExpiresAt: Date;
};

const RESERVATION_TTL_MS = 72 * 60 * 60 * 1000;

function toOrderResult(
  row: OrderSummaryRow,
  created: boolean,
): CreateOrderResult {
  return {
    orderId: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    totalMinor: row.totalMinor,
    currency: "BDT",
    reservationExpiresAt: row.reservationExpiresAt,
    created,
  };
}

async function findOrderByIdempotencyKey(
  idempotencyKey: string,
): Promise<OrderSummaryRow | null> {
  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      totalMinor: orders.totalMinor,
      reservationExpiresAt: orders.reservationExpiresAt,
    })
    .from(orders)
    .where(eq(orders.idempotencyKey, idempotencyKey))
    .limit(1);

  return order ?? null;
}

type IdempotencyMatchInput = {
  orderId: string;
  input: CreateOrderInput;
  customerPhone: string;
  customerEmail: string;
};

/**
 * Idempotency keys are client-generated. Only return the existing order (and
 * re-issue its tracking cookie) when the request is truly a retry of the same
 * order; otherwise a leaked/reused key could expose another customer's order.
 */
async function assertIdempotentRequestMatches(
  match: IdempotencyMatchInput,
): Promise<void> {
  const [existing] = await db
    .select({
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerEmail: orders.customerEmail,
      addressLine: orders.addressLine,
      city: orders.city,
      postcode: orders.postcode,
      shippingMethod: orders.shippingMethod,
      customerNote: orders.customerNote,
    })
    .from(orders)
    .where(eq(orders.id, match.orderId))
    .limit(1);

  if (!existing) {
    throw new CheckoutError(
      "IDEMPOTENCY_CONFLICT",
      409,
      "This Idempotency-Key was already used. Refresh checkout and try again.",
    );
  }

  const existingItems = await db
    .select({ variantId: orderItems.variantId, qty: orderItems.qty })
    .from(orderItems)
    .where(eq(orderItems.orderId, match.orderId));

  const aggregate = (
    rows: Array<{ variantId: string | null; qty: number }>,
  ): string =>
    [...rows
      .reduce((map, row) => {
        const key = row.variantId ?? "";
        map.set(key, (map.get(key) ?? 0) + row.qty);
        return map;
      }, new Map<string, number>())
      .entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([variantId, qty]) => `${variantId}:${qty}`)
      .join("|");

  const normalizedPostcode = (value: string | null | undefined) =>
    (value ?? "").trim() || "";

  const same =
    existing.customerName.trim() === match.input.customer.name.trim() &&
    existing.customerPhone === match.customerPhone &&
    (existing.customerEmail ?? "").trim().toLowerCase() === match.customerEmail &&
    existing.addressLine.trim() === match.input.address.addressLine.trim() &&
    (existing.city ?? "").trim() === match.input.address.city.trim() &&
    normalizedPostcode(existing.postcode) ===
      normalizedPostcode(match.input.address.postcode) &&
    existing.shippingMethod === match.input.shippingMethod &&
    (existing.customerNote ?? "").trim() === (match.input.note ?? "").trim() &&
    aggregate(existingItems) ===
      aggregate(
        match.input.items.map((item) => ({
          variantId: item.variantId,
          qty: item.qty,
        })),
      );

  if (!same) {
    throw new CheckoutError(
      "IDEMPOTENCY_CONFLICT",
      409,
      "This Idempotency-Key was already used for a different order. Refresh checkout and try again.",
    );
  }
}

function getOrderSource(
  attribution: CheckoutOrderInput["attribution"],
): "facebook" | "direct" | "google" | "other" {
  if (attribution?.source) return attribution.source;

  const utm = attribution?.utmSource?.toLowerCase();
  if (attribution?.fbclid || utm === "facebook" || utm === "fb" || utm === "meta") {
    return "facebook";
  }
  if (utm === "google") return "google";
  if (attribution?.utmSource || attribution?.utmMedium || attribution?.fbclid) {
    return "other";
  }
  return "direct";
}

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

function outOfStockDetail(lines: Array<{ productName: string }>): string {
  const names = [...new Set(lines.map((line) => line.productName))];
  if (names.length === 1) {
    return `${names[0]} just went out of stock. Remove it from your cart and try again.`;
  }
  return `These items just went out of stock: ${names.join(", ")}. Remove them and try again.`;
}

export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const accessKey = deriveOrderAccessKey(input.idempotencyKey);
  const accessKeyHash = hashOrderAccessKey(accessKey);

  const normalizedPhone = normalizeBdPhone(input.customer.phone);
  if (!normalizedPhone.ok) {
    throw new CheckoutError("INVALID_PHONE", 400, normalizedPhone.error);
  }
  const customerPhone = `+880${normalizedPhone.phone.slice(1)}`;

  // Backend guard: never rely on the frontend having validated the email.
  const parsedEmail = customerEmailSchema.safeParse(input.customer.email);
  if (!parsedEmail.success) {
    throw new CheckoutError(
      "INVALID_EMAIL",
      400,
      parsedEmail.error.issues[0]?.message ?? "Enter a valid email address.",
    );
  }
  const customerEmail = parsedEmail.data;

  const existing = await findOrderByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    await assertIdempotentRequestMatches({
      orderId: existing.id,
      input,
      customerPhone,
      customerEmail,
    });
    return toOrderResult(existing, false);
  }

  const quote = await getCheckoutQuote({
    items: input.items,
    shippingMethod: input.shippingMethod,
  });

  const unavailableLines = quote.lines.filter((line) => !line.inStock);
  if (unavailableLines.length > 0) {
    throw new CheckoutError(
      "OUT_OF_STOCK",
      409,
      outOfStockDetail(unavailableLines),
    );
  }

  if (!quote.delivery || quote.totalMinor === null) {
    throw new CheckoutError(
      "DELIVERY_UNAVAILABLE",
      400,
      "Choose a shipping method before placing the order.",
    );
  }

  const deliveryFeeMinor = quote.delivery.feeMinor;
  const totalMinor = quote.totalMinor;
  const shippingMismatch = hasCityShippingMismatch(
    input.address.city,
    input.shippingMethod,
  );

  const itemCount = quote.lines.reduce((sum, line) => sum + line.qty, 0);
  const now = new Date();
  const reservationExpiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
  const source = getOrderSource(input.attribution);
  const userAgent = input.meta.userAgent?.slice(0, 500) ?? null;

  try {
    const order = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(orders)
        .values({
          orderNumber: sql`'TC-' || to_char(now() at time zone 'Asia/Dhaka', 'YYYYMMDD') || '-' || lpad(nextval('order_number_seq')::text, 4, '0')`,
          customerName: input.customer.name,
          customerPhone,
          customerEmail,
          addressLine: input.address.addressLine,
          city: input.address.city,
          postcode: input.address.postcode || null,
          shippingMethod: input.shippingMethod,
          shippingMismatch,
          customerNote: input.note,
          subtotalMinor: quote.subtotalMinor,
          deliveryFeeMinor,
          totalMinor,
          itemCount,
          source,
          analyticsConsent: input.consent?.analytics ?? false,
          marketingConsent: input.consent?.marketing ?? false,
          utmSource: input.attribution?.utmSource,
          utmMedium: input.attribution?.utmMedium,
          utmCampaign: input.attribution?.utmCampaign,
          utmContent: input.attribution?.utmContent,
          utmTerm: input.attribution?.utmTerm,
          fbclid: input.attribution?.fbclid,
          ip: input.meta.ip,
          userAgent,
          idempotencyKey: input.idempotencyKey,
          accessKeyHash,
          reservationExpiresAt,
        })
        .returning({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          totalMinor: orders.totalMinor,
          reservationExpiresAt: orders.reservationExpiresAt,
        });

      if (!created) {
        throw new CheckoutError("ORDER_CREATE_FAILED", 500, "Could not create the order.");
      }

      await tx.insert(orderItems).values(
        quote.lines.map((line) => ({
          orderId: created.id,
          variantId: line.variantId,
          productSnapshot: {
            productId: line.productId,
            productName: line.productName,
            productSlug: line.productSlug,
            variantTitle: line.variantTitle,
            sku: line.sku,
          },
          sku: line.sku,
          unitPriceMinor: line.unitPriceMinor,
          qty: line.qty,
          lineTotalMinor: line.lineTotalMinor,
        })),
      );

      const reservationLines = [...quote.lines].sort((a, b) =>
        a.variantId.localeCompare(b.variantId),
      );

      for (const line of reservationLines) {
        const updated = await tx
          .update(inventory)
          .set({
            reserved: sql`${inventory.reserved} + ${line.qty}`,
            version: sql`${inventory.version} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(inventory.variantId, line.variantId),
              sql`${inventory.available} >= ${line.qty}`,
            ),
          )
          .returning({ variantId: inventory.variantId });

        if (updated.length !== 1) {
          throw new CheckoutError(
            "OUT_OF_STOCK",
            409,
            outOfStockDetail([line]),
          );
        }

        await tx.insert(stockLedger).values({
          variantId: line.variantId,
          orderId: created.id,
          type: "reserve",
          qty: line.qty,
          onHandDelta: 0,
          reservedDelta: line.qty,
          reason: `Order ${created.orderNumber} placed`,
          idempotencyKey: `${created.id}:reserve:${line.variantId}`,
        });
      }

      const [createdEvent] = await tx
        .insert(orderEvents)
        .values({
          orderId: created.id,
          fromStatus: null,
          toStatus: "pending",
          note: "Order placed by customer",
          metadata: { source, itemCount },
        })
        .returning({ id: orderEvents.id });

      // Email is mandatory, so the confirmation is always queued with the order.
      // A later provider failure is retried by the worker and never blocks the order.
      await tx.insert(emailOutbox).values({
        orderId: created.id,
        toEmail: customerEmail,
        template: "order_confirmation",
        payload: {
          orderNumber: created.orderNumber,
          customerName: input.customer.name,
          currency: "BDT",
          totalMinor: created.totalMinor,
          reservationExpiresAt: reservationExpiresAt.toISOString(),
          items: quote.lines.map((line) => ({
            productName: line.productName,
            variantTitle: line.variantTitle,
            qty: line.qty,
            lineTotalMinor: line.lineTotalMinor,
          })),
        },
        dedupeKey: `order-confirmation:${created.id}`,
      });

      return { ...created, eventId: createdEvent!.id };
    });

    const { eventId, ...createdOrder } = order;

    await notifyOrderEvent({
      eventId,
      type: "order.created",
      orderId: createdOrder.id,
      orderNumber: createdOrder.orderNumber,
      status: createdOrder.status,
      previousStatus: null,
    });
    revalidateCatalogCache();

    return toOrderResult(createdOrder, true);
  } catch (error) {
    const pgError = unwrapPgError(error);
    if (
      pgError.code === "23505" &&
      pgError.constraint === "orders_idempotency_key_unique"
    ) {
      const raced = await findOrderByIdempotencyKey(input.idempotencyKey);
      if (raced) {
        await assertIdempotentRequestMatches({
          orderId: raced.id,
          input,
          customerPhone,
          customerEmail,
        });
        return toOrderResult(raced, false);
      }
    }
    throw error;
  }
}
