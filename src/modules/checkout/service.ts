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
import { getPublicCheckoutVariants } from "@/modules/catalog/public";
import { getAddressNames, getDeliveryRate } from "@/modules/delivery/service";
import { notifyOrderEvent } from "@/modules/orders/realtime";
import { CheckoutError } from "./errors";
import {
  MAX_QTY_PER_ITEM,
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
    districtId: string;
    feeMinor: number;
    freeOverMinor: number | null;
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
  if (input.districtId) {
    const rate = await getDeliveryRate(input.districtId);

    if (!rate) {
      throw new CheckoutError(
        "DELIVERY_UNAVAILABLE",
        400,
        "Delivery is not available in this district yet.",
      );
    }

    const feeMinor =
      rate.freeOverMinor !== null && subtotalMinor >= rate.freeOverMinor
        ? 0
        : rate.feeMinor;

    delivery = {
      districtId: input.districtId,
      feeMinor,
      freeOverMinor: rate.freeOverMinor,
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
  orderNumber: string;
  accessKey: string;
  status: OrderStatus;
  totalMinor: number;
  currency: "BDT";
  reservationExpiresAt: Date;
  created: boolean;
};

type OrderSummaryRow = {
  orderNumber: string;
  status: OrderStatus;
  totalMinor: number;
  reservationExpiresAt: Date;
};

const RESERVATION_TTL_MS = 72 * 60 * 60 * 1000;

function toOrderResult(
  row: OrderSummaryRow,
  accessKey: string,
  created: boolean,
): CreateOrderResult {
  return {
    orderNumber: row.orderNumber,
    accessKey,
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

export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const accessKey = deriveOrderAccessKey(input.idempotencyKey);
  const accessKeyHash = hashOrderAccessKey(accessKey);

  const existing = await findOrderByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    return toOrderResult(existing, accessKey, false);
  }

  const normalizedPhone = normalizeBdPhone(input.customer.phone);
  if (!normalizedPhone.ok) {
    throw new CheckoutError("INVALID_PHONE", 400, normalizedPhone.error);
  }
  const customerPhone = `+880${normalizedPhone.phone.slice(1)}`;
  const customerEmail = input.customer.email?.trim()
    ? input.customer.email.trim().toLowerCase()
    : null;

  const quote = await getCheckoutQuote({
    items: input.items,
    districtId: input.address.districtId,
  });

  if (quote.lines.some((line) => !line.inStock)) {
    throw new CheckoutError(
      "OUT_OF_STOCK",
      409,
      "One or more items are out of stock. Remove them and try again.",
    );
  }

  if (!quote.delivery || quote.totalMinor === null) {
    throw new CheckoutError(
      "DELIVERY_UNAVAILABLE",
      400,
      "Delivery is not available in this district yet.",
    );
  }

  const deliveryFeeMinor = quote.delivery.feeMinor;
  const totalMinor = quote.totalMinor;

  const addressNames = await getAddressNames(input.address);
  if (!addressNames) {
    throw new CheckoutError(
      "INVALID_ADDRESS",
      400,
      "The selected division, district, and upazila do not match.",
    );
  }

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
          orderNumber: sql`'CK-' || to_char(now() at time zone 'Asia/Dhaka', 'YYYYMMDD') || '-' || lpad(nextval('order_number_seq')::text, 4, '0')`,
          customerName: input.customer.name,
          customerPhone,
          customerEmail,
          divisionId: input.address.divisionId,
          districtId: input.address.districtId,
          upazilaId: input.address.upazilaId,
          divisionName: addressNames.divisionName,
          districtName: addressNames.districtName,
          upazilaName: addressNames.upazilaName,
          area: input.address.area,
          addressLine: input.address.addressLine,
          landmark: input.address.landmark,
          postcode: input.address.postcode || null,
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
            "One or more items just sold out. Remove them and try again.",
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

      if (customerEmail) {
        await tx.insert(emailOutbox).values({
          orderId: created.id,
          toEmail: customerEmail,
          template: "order_confirmation",
          payload: {
            orderNumber: created.orderNumber,
            accessKey,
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
      }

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

    return toOrderResult(createdOrder, accessKey, true);
  } catch (error) {
    const pgError = unwrapPgError(error);
    if (
      pgError.code === "23505" &&
      pgError.constraint === "orders_idempotency_key_unique"
    ) {
      const raced = await findOrderByIdempotencyKey(input.idempotencyKey);
      if (raced) {
        return toOrderResult(raced, accessKey, false);
      }
    }
    throw error;
  }
}
