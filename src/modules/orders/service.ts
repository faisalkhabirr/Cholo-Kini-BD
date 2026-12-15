import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  emailOutbox,
  orderEvents,
  orderItems,
  orderNotes,
  orders,
  users,
} from "@/db/schema/index";
import { verifyOrderAccessKey } from "@/lib/order-access-key";
import { maskBdPhone, normalizeBdPhone } from "@/lib/phone";
import { sendPurchaseAnalytics } from "@/modules/analytics/purchase";
import { recordAudit } from "@/modules/audit/service";
import { hasPermission } from "@/modules/auth/permissions";
import type { PublicUser } from "@/modules/auth/service";
import { hasCityShippingMismatch, type ShippingMethod } from "@/lib/shipping";
import {
  confirmOrderStock,
  deductOrderForShipment,
  loadOrderStockLines,
  releaseOrderStock,
  returnOrderStock,
} from "@/modules/inventory/service";
import { OrderError } from "./errors";
import { notifyOrderAlert, notifyOrderEvent } from "./realtime";
import type {
  AdminOrderListQuery,
  OrderDetailsUpdateInput,
  OrderNoteInput,
  OrderTransitionInput,
} from "./schemas";
import {
  FULFILMENT_STATUSES,
  ORDER_STATUSES,
  isLegalTransition,
  requiredPermissionForTransition,
  workerCanViewStatus,
  type OrderStatus,
} from "./state-machine";

export type OrderConfirmationItem = {
  sku: string;
  productName: string;
  productSlug: string | null;
  variantTitle: string | null;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
};

export type OrderConfirmation = {
  orderId: string;
  orderNumber: string;
  status: typeof orders.$inferSelect.status;
  customerName: string;
  customerPhoneMasked: string;
  divisionName: string | null;
  districtName: string | null;
  upazilaName: string | null;
  area: string | null;
  addressLine: string;
  city: string | null;
  landmark: string | null;
  postcode: string | null;
  shippingMethod: string | null;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  itemCount: number;
  items: OrderConfirmationItem[];
  createdAt: Date;
  reservationExpiresAt: Date;
  shipBy: Date | null;
};

type ProductSnapshot = {
  productName?: unknown;
  productSlug?: unknown;
  variantTitle?: unknown;
};

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export type AdminOrderListItem = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  districtName: string | null;
  city: string | null;
  shippingMismatch: boolean;
  itemCount: number;
  totalMinor: number;
  createdAt: Date;
  reservationExpiresAt: Date;
  shipBy: Date | null;
};

export type AdminOrderItem = {
  id: string;
  variantId: string | null;
  sku: string;
  productName: string;
  productSlug: string | null;
  variantTitle: string | null;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
};

export type AdminOrderEvent = {
  id: number;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorName: string | null;
  note: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
};

export type AdminOrderNote = {
  id: string;
  body: string;
  isPinned: boolean;
  authorName: string | null;
  createdAt: Date;
};

export type AdminOrderDetail = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  divisionId: string | null;
  districtId: string | null;
  upazilaId: string | null;
  divisionName: string | null;
  districtName: string | null;
  upazilaName: string | null;
  area: string | null;
  addressLine: string;
  city: string | null;
  landmark: string | null;
  postcode: string | null;
  shippingMethod: string | null;
  shippingMismatch: boolean;
  customerNote: string | null;
  adminNote: string | null;
  subtotalMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  currency: string;
  itemCount: number;
  paymentMethod: string;
  paymentStatus: string;
  source: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  fbclid: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  reservationExpiresAt: Date;
  shipBy: Date | null;
  shipAlertSentAt: Date | null;
  shipByExtendedAt: Date | null;
  confirmedAt: Date | null;
  readyAt: Date | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  failedAt: Date | null;
  cancelledAt: Date | null;
  returnedAt: Date | null;
  cancelledReason: string | null;
  courierName: string | null;
  trackingCode: string | null;
  items: AdminOrderItem[];
  events: AdminOrderEvent[];
  notes: AdminOrderNote[];
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const SHIP_BY_MS = 72 * 60 * 60 * 1000;

const STATUS_EMAIL_TEMPLATES: Partial<Record<OrderStatus, string>> = {
  confirmed: "order_confirmed",
  shipped: "order_shipped",
  delivered: "order_delivered",
  cancelled: "order_cancelled",
  failed: "order_failed",
  returned: "order_returned",
};

function workerStatusCondition(): SQL | undefined {
  return inArray(orders.status, [...FULFILMENT_STATUSES]);
}

function toAdminItem(row: {
  id: string;
  variantId: string | null;
  sku: string;
  snapshot: Record<string, unknown>;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
}): AdminOrderItem {
  const snapshot = row.snapshot as ProductSnapshot;
  return {
    id: row.id,
    variantId: row.variantId,
    sku: row.sku,
    productName:
      typeof snapshot.productName === "string" ? snapshot.productName : row.sku,
    productSlug: textOrNull(snapshot.productSlug),
    variantTitle: textOrNull(snapshot.variantTitle),
    unitPriceMinor: row.unitPriceMinor,
    qty: row.qty,
    lineTotalMinor: row.lineTotalMinor,
  };
}

async function queueStatusEmail(
  tx: Transaction,
  input: {
    orderId: string;
    orderNumber: string;
    toStatus: OrderStatus;
    customerEmail: string | null;
    occurredAt: Date;
  },
): Promise<void> {
  if (!input.customerEmail) return;
  const template = STATUS_EMAIL_TEMPLATES[input.toStatus];
  if (!template) return;

  await tx.insert(emailOutbox).values({
    orderId: input.orderId,
    toEmail: input.customerEmail,
    template,
    payload: {
      orderNumber: input.orderNumber,
      status: input.toStatus,
      updatedAt: input.occurredAt.toISOString(),
    },
    dedupeKey: `order-${input.toStatus}:${input.orderId}`,
  });
}

async function loadOrderConfirmationRow(
  orderNumber: string,
): Promise<{ order: OrderConfirmation; accessKeyHash: string } | null> {
  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      divisionName: orders.divisionName,
      districtName: orders.districtName,
      upazilaName: orders.upazilaName,
      area: orders.area,
      addressLine: orders.addressLine,
      city: orders.city,
      landmark: orders.landmark,
      postcode: orders.postcode,
      shippingMethod: orders.shippingMethod,
      subtotalMinor: orders.subtotalMinor,
      deliveryFeeMinor: orders.deliveryFeeMinor,
      discountMinor: orders.discountMinor,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      itemCount: orders.itemCount,
      createdAt: orders.createdAt,
      reservationExpiresAt: orders.reservationExpiresAt,
      shipBy: orders.shipBy,
      accessKeyHash: orders.accessKeyHash,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);

  if (!order) return null;

  const items = await db
    .select({
      sku: orderItems.sku,
      snapshot: orderItems.productSnapshot,
      unitPriceMinor: orderItems.unitPriceMinor,
      qty: orderItems.qty,
      lineTotalMinor: orderItems.lineTotalMinor,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(orderItems.createdAt));

  return {
    accessKeyHash: order.accessKeyHash,
    order: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      customerName: order.customerName,
      customerPhoneMasked: maskBdPhone(order.customerPhone.replace(/^\+880/, "0")),
      divisionName: order.divisionName,
      districtName: order.districtName,
      upazilaName: order.upazilaName,
      area: order.area,
      addressLine: order.addressLine,
      city: order.city,
      landmark: order.landmark,
      postcode: order.postcode,
      shippingMethod: order.shippingMethod,
      subtotalMinor: order.subtotalMinor,
      deliveryFeeMinor: order.deliveryFeeMinor,
      discountMinor: order.discountMinor,
      totalMinor: order.totalMinor,
      currency: order.currency,
      itemCount: order.itemCount,
      items: items.map((item) => {
        const snapshot = item.snapshot as ProductSnapshot;
        return {
          sku: item.sku,
          productName:
            typeof snapshot.productName === "string" ? snapshot.productName : item.sku,
          productSlug: textOrNull(snapshot.productSlug),
          variantTitle: textOrNull(snapshot.variantTitle),
          unitPriceMinor: item.unitPriceMinor,
          qty: item.qty,
          lineTotalMinor: item.lineTotalMinor,
        };
      }),
      createdAt: order.createdAt,
      reservationExpiresAt: order.reservationExpiresAt,
      shipBy: order.shipBy,
    },
  };
}

/** Legacy access-key verification used by old emailed links. */
export async function getOrderConfirmation(
  orderNumber: string,
  accessKey: string,
): Promise<OrderConfirmation | null> {
  const row = await loadOrderConfirmationRow(orderNumber);
  if (!row || !verifyOrderAccessKey(accessKey, row.accessKeyHash)) {
    return null;
  }
  return row.order;
}

/**
 * Caller MUST have verified the customer first (tracking phone check, signed
 * cookie, or legacy access key). Never expose this directly to unauthenticated input.
 */
export async function getOrderConfirmationByNumber(
  orderNumber: string,
): Promise<OrderConfirmation | null> {
  const row = await loadOrderConfirmationRow(orderNumber);
  return row?.order ?? null;
}

export async function listOrdersAdmin(
  query: AdminOrderListQuery,
  viewer: PublicUser,
): Promise<{
  items: AdminOrderListItem[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}> {
  const conditions: SQL[] = [];

  if (viewer.role === "WORKER") {
    const workerScope = workerStatusCondition();
    if (workerScope) conditions.push(workerScope);
  }

  if (query.status) {
    if (viewer.role === "WORKER" && !workerCanViewStatus(query.status)) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        pageCount: 0,
      };
    }
    conditions.push(eq(orders.status, query.status));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    const normalizedPhone = normalizeBdPhone(query.q);
    const phoneSearch = normalizedPhone.ok
      ? inArray(orders.customerPhone, [
          normalizedPhone.phone,
          `+880${normalizedPhone.phone.slice(1)}`,
        ])
      : ilike(orders.customerPhone, pattern);
    const search = or(
      ilike(orders.orderNumber, pattern),
      phoneSearch,
      ilike(orders.customerName, pattern),
    );
    if (search) conditions.push(search);
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.pageSize;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        districtName: orders.districtName,
        city: orders.city,
        shippingMismatch: orders.shippingMismatch,
        itemCount: orders.itemCount,
        totalMinor: orders.totalMinor,
        createdAt: orders.createdAt,
        reservationExpiresAt: orders.reservationExpiresAt,
        shipBy: orders.shipBy,
      })
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(query.pageSize)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(orders)
      .where(where),
  ]);

  const total = totalRows[0]?.total ?? 0;

  return {
    items: rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
  };
}

export type DeliveryOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  districtName: string | null;
  upazilaName: string | null;
  area: string | null;
  addressLine: string;
  city: string | null;
  landmark: string | null;
  postcode: string | null;
  shippingMethod: string | null;
  shippingMismatch: boolean;
  itemCount: number;
  totalMinor: number;
  customerNote: string | null;
  shipBy: Date | null;
  createdAt: Date;
};

export async function listDeliveryOrders(): Promise<DeliveryOrder[]> {
  return db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      districtName: orders.districtName,
      upazilaName: orders.upazilaName,
      area: orders.area,
      addressLine: orders.addressLine,
      city: orders.city,
      landmark: orders.landmark,
      postcode: orders.postcode,
      shippingMethod: orders.shippingMethod,
      shippingMismatch: orders.shippingMismatch,
      itemCount: orders.itemCount,
      totalMinor: orders.totalMinor,
      customerNote: orders.customerNote,
      shipBy: orders.shipBy,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(inArray(orders.status, ["confirmed", "ready"]))
    .orderBy(asc(orders.city), asc(orders.districtName), asc(orders.createdAt));
}

export async function getOrderStatusCounts(
  viewer: PublicUser,
): Promise<Record<OrderStatus, number>> {
  const conditions: SQL[] = [];
  if (viewer.role === "WORKER") {
    const workerScope = workerStatusCondition();
    if (workerScope) conditions.push(workerScope);
  }

  const rows = await db
    .select({
      status: orders.status,
      total: sql<number>`count(*)::int`,
    })
    .from(orders)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(orders.status);

  const counts = Object.fromEntries(
    ORDER_STATUSES.map((status) => [status, 0]),
  ) as Record<OrderStatus, number>;

  for (const row of rows) {
    counts[row.status] = row.total;
  }

  return counts;
}

export async function getOrderAdmin(
  id: string,
  viewer: PublicUser,
): Promise<AdminOrderDetail | null> {
  const conditions: SQL[] = [eq(orders.id, id)];
  if (viewer.role === "WORKER") {
    const workerScope = workerStatusCondition();
    if (workerScope) conditions.push(workerScope);
  }

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerEmail: orders.customerEmail,
      divisionId: orders.divisionId,
      districtId: orders.districtId,
      upazilaId: orders.upazilaId,
      divisionName: orders.divisionName,
      districtName: orders.districtName,
      upazilaName: orders.upazilaName,
      area: orders.area,
      addressLine: orders.addressLine,
      city: orders.city,
      landmark: orders.landmark,
      postcode: orders.postcode,
      shippingMethod: orders.shippingMethod,
      shippingMismatch: orders.shippingMismatch,
      customerNote: orders.customerNote,
      adminNote: orders.adminNote,
      subtotalMinor: orders.subtotalMinor,
      discountMinor: orders.discountMinor,
      deliveryFeeMinor: orders.deliveryFeeMinor,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      itemCount: orders.itemCount,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      source: orders.source,
      utmSource: orders.utmSource,
      utmMedium: orders.utmMedium,
      utmCampaign: orders.utmCampaign,
      fbclid: orders.fbclid,
      version: orders.version,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
      reservationExpiresAt: orders.reservationExpiresAt,
      shipBy: orders.shipBy,
      shipAlertSentAt: orders.shipAlertSentAt,
      shipByExtendedAt: orders.shipByExtendedAt,
      confirmedAt: orders.confirmedAt,
      readyAt: orders.readyAt,
      shippedAt: orders.shippedAt,
      deliveredAt: orders.deliveredAt,
      failedAt: orders.failedAt,
      cancelledAt: orders.cancelledAt,
      returnedAt: orders.returnedAt,
      cancelledReason: orders.cancelledReason,
      courierName: orders.courierName,
      trackingCode: orders.trackingCode,
    })
    .from(orders)
    .where(and(...conditions))
    .limit(1);

  if (!order) return null;

  const [itemRows, eventRows, noteRows] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        variantId: orderItems.variantId,
        sku: orderItems.sku,
        snapshot: orderItems.productSnapshot,
        unitPriceMinor: orderItems.unitPriceMinor,
        qty: orderItems.qty,
        lineTotalMinor: orderItems.lineTotalMinor,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, id))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.sku)),
    db
      .select({
        id: orderEvents.id,
        fromStatus: orderEvents.fromStatus,
        toStatus: orderEvents.toStatus,
        actorName: users.name,
        note: orderEvents.note,
        metadata: orderEvents.metadata,
        createdAt: orderEvents.createdAt,
      })
      .from(orderEvents)
      .leftJoin(users, eq(orderEvents.actorId, users.id))
      .where(eq(orderEvents.orderId, id))
      .orderBy(asc(orderEvents.id)),
    db
      .select({
        id: orderNotes.id,
        body: orderNotes.body,
        isPinned: orderNotes.isPinned,
        authorName: users.name,
        createdAt: orderNotes.createdAt,
      })
      .from(orderNotes)
      .leftJoin(users, eq(orderNotes.authorId, users.id))
      .where(eq(orderNotes.orderId, id))
      .orderBy(desc(orderNotes.isPinned), desc(orderNotes.createdAt)),
  ]);

  return {
    ...order,
    items: itemRows.map(toAdminItem),
    events: eventRows.map((event) => ({
      ...event,
      metadata: (event.metadata ?? {}) as Record<string, unknown>,
    })),
    notes: noteRows,
  };
}

export type TransitionOrderInput = OrderTransitionInput & {
  orderId: string;
  actor: PublicUser;
  meta?: {
    ip: string | null;
    userAgent: string | null;
  };
};

export type TransitionOrderResult = {
  changed: boolean;
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  eventId: number | null;
};

export async function transitionOrder(
  input: TransitionOrderInput,
): Promise<TransitionOrderResult> {
  const [current] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      customerEmail: orders.customerEmail,
    })
    .from(orders)
    .where(eq(orders.id, input.orderId))
    .limit(1);

  if (!current) {
    throw new OrderError("ORDER_NOT_FOUND", 404, "Order not found.");
  }

  if (
    input.actor.role === "WORKER" &&
    !workerCanViewStatus(current.status)
  ) {
    throw new OrderError("ORDER_NOT_FOUND", 404, "Order not found.");
  }

  if (current.status === input.toStatus) {
    return {
      changed: false,
      orderId: current.id,
      orderNumber: current.orderNumber,
      status: current.status,
      eventId: null,
    };
  }

  if (current.status !== input.expectedStatus) {
    throw new OrderError(
      "STALE_STATUS",
      409,
      `This order is now ${current.status}. Refresh and try again.`,
    );
  }

  if (!isLegalTransition(current.status, input.toStatus)) {
    throw new OrderError(
      "INVALID_TRANSITION",
      409,
      `An order cannot move from ${current.status} to ${input.toStatus}.`,
    );
  }

  const permission = requiredPermissionForTransition(
    current.status,
    input.toStatus,
  );
  if (!permission || !hasPermission(input.actor.role, permission)) {
    throw new OrderError(
      "FORBIDDEN",
      403,
      "You do not have permission for this order transition.",
    );
  }

  if (
    (input.toStatus === "cancelled" ||
      input.toStatus === "failed" ||
      input.toStatus === "returned" ||
      input.toStatus === "expired") &&
    !input.reason?.trim()
  ) {
    throw new OrderError("REASON_REQUIRED", 400, "A reason is required.");
  }

  if (input.toStatus === "shipped" && !input.courierName?.trim()) {
    throw new OrderError("COURIER_REQUIRED", 400, "A courier name is required.");
  }

  if (input.toStatus === "returned" && !input.returnCondition) {
    throw new OrderError(
      "RETURN_CONDITION_REQUIRED",
      400,
      "Choose whether the return is sellable or damaged.",
    );
  }

  const now = new Date();
  const updates: Partial<Omit<typeof orders.$inferInsert, "version">> & {
    version?: number | SQL;
  } = {
    status: input.toStatus,
    updatedAt: now,
    version: sql`${orders.version} + 1`,
  };

  if (input.toStatus === "confirmed") {
    updates.confirmedAt = now;
    updates.shipBy = new Date(now.getTime() + SHIP_BY_MS);
  }
  if (input.toStatus === "ready") updates.readyAt = now;
  if (input.toStatus === "shipped") {
    updates.shippedAt = now;
    updates.courierName = input.courierName!.trim();
    updates.trackingCode = input.trackingCode?.trim() || null;
  }
  if (input.toStatus === "delivered") {
    updates.deliveredAt = now;
    updates.paymentStatus = "cod_collected";
  }
  if (input.toStatus === "failed") updates.failedAt = now;
  if (input.toStatus === "cancelled") {
    updates.cancelledAt = now;
    updates.cancelledReason = input.reason!.trim();
  }
  if (input.toStatus === "returned") updates.returnedAt = now;

  const result = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set(updates)
      .where(
        and(
          eq(orders.id, input.orderId),
          eq(orders.status, input.expectedStatus),
        ),
      )
      .returning({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        customerEmail: orders.customerEmail,
      });

    if (!updated) {
      throw new OrderError(
        "STALE_STATUS",
        409,
        "This order changed while you were working. Refresh and try again.",
      );
    }

    const lines = await loadOrderStockLines(tx, input.orderId);
    const stockInput = {
      tx,
      orderId: input.orderId,
      orderNumber: current.orderNumber,
      lines,
      actorId: input.actor.id,
    };

    if (input.toStatus === "confirmed") {
      await confirmOrderStock(stockInput);
    } else if (input.toStatus === "cancelled" || input.toStatus === "expired") {
      await releaseOrderStock(stockInput);
    } else if (input.toStatus === "shipped") {
      await deductOrderForShipment(stockInput);
    } else if (input.toStatus === "returned") {
      await returnOrderStock({
        ...stockInput,
        condition: input.returnCondition!,
      });
    }

    await queueStatusEmail(tx, {
      orderId: input.orderId,
      orderNumber: current.orderNumber,
      toStatus: input.toStatus,
      customerEmail: updated.customerEmail,
      occurredAt: now,
    });

    const eventNote =
      input.note?.trim() ||
      `Status changed from ${current.status} to ${input.toStatus}.`;

    const [event] = await tx
      .insert(orderEvents)
      .values({
        orderId: input.orderId,
        fromStatus: current.status,
        toStatus: input.toStatus,
        actorId: input.actor.id,
        note: eventNote,
        metadata: {
          reason: input.reason?.trim() || undefined,
          courierName: input.courierName?.trim() || undefined,
          trackingCode: input.trackingCode?.trim() || undefined,
          returnCondition: input.returnCondition ?? undefined,
        },
      })
      .returning({ id: orderEvents.id });

    return {
      eventId: event!.id,
      status: updated.status,
      orderNumber: updated.orderNumber,
    };
  });

  await notifyOrderEvent({
    eventId: result.eventId,
    type: "order.updated",
    orderId: input.orderId,
    orderNumber: result.orderNumber,
    status: result.status,
    previousStatus: current.status,
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: `order.${input.toStatus}`,
    entityType: "order",
    entityId: input.orderId,
    before: { status: current.status },
    after: {
      status: input.toStatus,
      reason: input.reason?.trim() || undefined,
      courierName: input.courierName?.trim() || undefined,
      trackingCode: input.trackingCode?.trim() || undefined,
      returnCondition: input.returnCondition ?? undefined,
    },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });

  if (input.toStatus === "confirmed") {
    void sendPurchaseAnalytics(input.orderId).catch((error) => {
      console.error(
        "Purchase analytics failed",
        error instanceof Error ? error.message : error,
      );
    });
  }

  return {
    changed: true,
    orderId: input.orderId,
    orderNumber: result.orderNumber,
    status: result.status,
    eventId: result.eventId,
  };
}

export async function addOrderNote(input: {
  orderId: string;
  note: OrderNoteInput;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<AdminOrderNote> {
  const conditions: SQL[] = [eq(orders.id, input.orderId)];
  if (input.actor.role === "WORKER") {
    const workerScope = workerStatusCondition();
    if (workerScope) conditions.push(workerScope);
  }

  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(...conditions))
    .limit(1);

  if (!order) {
    throw new OrderError("ORDER_NOT_FOUND", 404, "Order not found.");
  }

  const [note] = await db
    .insert(orderNotes)
    .values({
      orderId: input.orderId,
      authorId: input.actor.id,
      body: input.note.body,
      isPinned: input.note.isPinned,
    })
    .returning({
      id: orderNotes.id,
      body: orderNotes.body,
      isPinned: orderNotes.isPinned,
      createdAt: orderNotes.createdAt,
    });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "order.note_added",
    entityType: "order",
    entityId: input.orderId,
    after: { noteId: note!.id, isPinned: input.note.isPinned },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });

  return {
    ...note!,
    authorName: input.actor.name,
  };
}

export async function expireOrderSystem(input: {
  orderId: string;
  expectedStatus: OrderStatus;
  reason: "RESERVATION_EXPIRED" | "SHIP_DEADLINE_EXCEEDED";
}): Promise<boolean> {
  const [current] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
    })
    .from(orders)
    .where(eq(orders.id, input.orderId))
    .limit(1);

  if (!current || current.status !== input.expectedStatus) {
    return false;
  }

  if (
    !["pending", "contacted", "confirmed", "ready"].includes(current.status)
  ) {
    return false;
  }

  const now = new Date();
  const result = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({
        status: "expired",
        updatedAt: now,
        version: sql`${orders.version} + 1`,
      })
      .where(
        and(
          eq(orders.id, input.orderId),
          eq(orders.status, input.expectedStatus),
        ),
      )
      .returning({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
      });

    if (!updated) return null;

    const lines = await loadOrderStockLines(tx, input.orderId);
    await releaseOrderStock({
      tx,
      orderId: input.orderId,
      orderNumber: updated.orderNumber,
      lines,
      actorId: null,
    });

    const [event] = await tx
      .insert(orderEvents)
      .values({
        orderId: input.orderId,
        fromStatus: input.expectedStatus,
        toStatus: "expired",
        actorId: null,
        note: `Order expired: ${input.reason}`,
        metadata: { reason: input.reason, system: true },
      })
      .returning({ id: orderEvents.id });

    return { eventId: event!.id, orderNumber: updated.orderNumber };
  });

  if (!result) return false;

  await notifyOrderEvent({
    eventId: result.eventId,
    type: "order.updated",
    orderId: input.orderId,
    orderNumber: result.orderNumber,
    status: "expired",
    previousStatus: input.expectedStatus,
  });

  await recordAudit({
    actorId: null,
    actorRole: null,
    action: "order.expired",
    entityType: "order",
    entityId: input.orderId,
    before: { status: input.expectedStatus },
    after: { status: "expired", reason: input.reason, system: true },
  });

  return true;
}

export async function expireDueOrders(now = new Date()): Promise<{
  reservationExpired: number;
  shipDeadlineExpired: number;
}> {
  const staleReservations = await db
    .select({
      id: orders.id,
      status: orders.status,
    })
    .from(orders)
    .where(
      and(
        inArray(orders.status, ["pending", "contacted"]),
        lte(orders.reservationExpiresAt, now),
      ),
    )
    .limit(100);

  let reservationExpired = 0;
  for (const order of staleReservations) {
    const expired = await expireOrderSystem({
      orderId: order.id,
      expectedStatus: order.status,
      reason: "RESERVATION_EXPIRED",
    });
    if (expired) reservationExpired += 1;
  }

  const staleShipments = await db
    .select({
      id: orders.id,
      status: orders.status,
    })
    .from(orders)
    .where(
      and(
        inArray(orders.status, ["confirmed", "ready"]),
        lte(orders.shipBy, now),
      ),
    )
    .limit(100);

  let shipDeadlineExpired = 0;
  for (const order of staleShipments) {
    const expired = await expireOrderSystem({
      orderId: order.id,
      expectedStatus: order.status,
      reason: "SHIP_DEADLINE_EXCEEDED",
    });
    if (expired) shipDeadlineExpired += 1;
  }

  return { reservationExpired, shipDeadlineExpired };
}

export async function alertShipDeadlines(now = new Date()): Promise<number> {
  const threshold = new Date(now.getTime() + 12 * 60 * 60 * 1000);

  const due = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      shipBy: orders.shipBy,
    })
    .from(orders)
    .where(
      and(
        inArray(orders.status, ["confirmed", "ready"]),
        lte(orders.shipBy, threshold),
        sql`${orders.shipBy} > ${now}`,
        isNull(orders.shipAlertSentAt),
      ),
    )
    .limit(100);

  let alerts = 0;
  for (const order of due) {
    if (!order.shipBy) continue;

    const [updated] = await db
      .update(orders)
      .set({ shipAlertSentAt: now })
      .where(
        and(
          eq(orders.id, order.id),
          inArray(orders.status, ["confirmed", "ready"]),
          isNull(orders.shipAlertSentAt),
        ),
      )
      .returning({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        shipBy: orders.shipBy,
      });

    if (!updated) continue;

    await notifyOrderAlert({
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      status: updated.status,
      message: `Dispatch deadline in less than 12 hours: ${updated.shipBy?.toISOString() ?? ""}`,
    });
    alerts += 1;
  }

  return alerts;
}

export async function extendShipBy(input: {
  orderId: string;
  reason: string;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<{ shipBy: Date; status: OrderStatus }> {
  if (!hasPermission(input.actor.role, "orders.extend_ship_by")) {
    throw new OrderError(
      "FORBIDDEN",
      403,
      "You do not have permission to extend a dispatch deadline.",
    );
  }

  const reason = input.reason.trim();
  if (!reason) {
    throw new OrderError("REASON_REQUIRED", 400, "A reason is required.");
  }

  const [current] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      shipBy: orders.shipBy,
      shipByExtendedAt: orders.shipByExtendedAt,
    })
    .from(orders)
    .where(eq(orders.id, input.orderId))
    .limit(1);

  if (!current) {
    throw new OrderError("ORDER_NOT_FOUND", 404, "Order not found.");
  }

  if (!["confirmed", "ready"].includes(current.status)) {
    throw new OrderError(
      "INVALID_STATE",
      409,
      "Only confirmed or ready orders can be extended.",
    );
  }

  if (current.shipByExtendedAt) {
    throw new OrderError(
      "ALREADY_EXTENDED",
      409,
      "The dispatch deadline has already been extended once.",
    );
  }

  const now = new Date();
  const result = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({
        shipBy: sql`${orders.shipBy} + interval '24 hours'`,
        shipAlertSentAt: null,
        shipByExtendedAt: now,
        updatedAt: now,
        version: sql`${orders.version} + 1`,
      })
      .where(
        and(
          eq(orders.id, input.orderId),
          inArray(orders.status, ["confirmed", "ready"]),
          isNull(orders.shipByExtendedAt),
        ),
      )
      .returning({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        shipBy: orders.shipBy,
      });

    if (!updated || !updated.shipBy) {
      throw new OrderError(
        "ALREADY_EXTENDED",
        409,
        "The dispatch deadline has already been extended once.",
      );
    }

    await tx.insert(orderNotes).values({
      orderId: input.orderId,
      authorId: input.actor.id,
      body: `Dispatch deadline extended by 24 hours: ${reason}`,
    });

    return updated;
  });

  if (!result.shipBy) {
    throw new OrderError(
      "DEADLINE_MISSING",
      409,
      "The order has no dispatch deadline to extend.",
    );
  }

  await notifyOrderAlert({
    orderId: result.id,
    orderNumber: result.orderNumber,
    status: result.status,
    message: `Dispatch deadline extended by 24 hours to ${result.shipBy.toISOString()}`,
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "order.ship_by_extended",
    entityType: "order",
    entityId: input.orderId,
    before: { shipBy: current.shipBy?.toISOString() ?? null },
    after: { shipBy: result.shipBy.toISOString(), reason },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });

  return { shipBy: result.shipBy, status: result.status };
}

const EDITABLE_DETAIL_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "pending",
  "contacted",
  "confirmed",
  "ready",
]);

export type OrderDetailsUpdateResult = {
  changed: string[];
  orderId: string;
  orderNumber: string;
  version: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  eventId: number;
};

/**
 * Corrects the customer's contact and delivery details while the order is
 * still in our hands. The delivery fee is NOT recomputed: it was fixed on the
 * order at checkout. Shipping closes this window: after that the parcel is
 * with the courier.
 */
export async function updateOrderCustomerDetails(input: {
  orderId: string;
  values: OrderDetailsUpdateInput;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<OrderDetailsUpdateResult> {
  const [current] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      version: orders.version,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerEmail: orders.customerEmail,
      addressLine: orders.addressLine,
      city: orders.city,
      postcode: orders.postcode,
      shippingMethod: orders.shippingMethod,
      shippingMismatch: orders.shippingMismatch,
      subtotalMinor: orders.subtotalMinor,
      discountMinor: orders.discountMinor,
      deliveryFeeMinor: orders.deliveryFeeMinor,
      totalMinor: orders.totalMinor,
    })
    .from(orders)
    .where(eq(orders.id, input.orderId))
    .limit(1);

  if (!current) {
    throw new OrderError("ORDER_NOT_FOUND", 404, "Order not found.");
  }

  if (!EDITABLE_DETAIL_STATUSES.has(current.status)) {
    throw new OrderError(
      "ORDER_NOT_EDITABLE",
      409,
      "Customer details can only be changed before the order ships.",
    );
  }

  if (current.version !== input.values.version) {
    throw new OrderError(
      "STALE_STATUS",
      409,
      "This order changed while you were working. Refresh and try again.",
    );
  }

  const phone = normalizeBdPhone(input.values.customerPhone);
  if (!phone.ok) {
    throw new OrderError("INVALID_PHONE", 400, phone.error);
  }

  // Shipping fee is fixed on the order at checkout; editing customer details
  // never recalculates it, so later price changes cannot alter old orders.
  const deliveryFeeMinor = current.deliveryFeeMinor;
  const totalMinor = current.totalMinor;

  const shippingMismatch = current.shippingMethod
    ? hasCityShippingMismatch(
        input.values.city,
        current.shippingMethod as ShippingMethod,
      )
    : current.shippingMismatch;

  const next = {
    customerName: input.values.customerName,
    customerPhone: `+880${phone.phone.slice(1)}`,
    customerEmail: input.values.customerEmail ?? null,
    addressLine: input.values.addressLine,
    city: input.values.city,
    postcode: input.values.postcode ?? null,
    shippingMismatch,
  };

  const changed: string[] = [];
  if (next.customerName !== current.customerName) changed.push("name");
  if (next.customerPhone !== current.customerPhone) changed.push("phone");
  if (next.customerEmail !== current.customerEmail) changed.push("email");

  const addressChanged =
    next.addressLine !== current.addressLine ||
    next.city !== current.city ||
    next.postcode !== current.postcode;
  if (addressChanged) changed.push("address");

  if (changed.length === 0) {
    return {
      changed,
      orderId: current.id,
      orderNumber: current.orderNumber,
      version: current.version,
      deliveryFeeMinor: current.deliveryFeeMinor,
      totalMinor: current.totalMinor,
      eventId: 0,
    };
  }

  const now = new Date();
  const reason = input.values.reason.trim();

  const result = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({
        ...next,
        deliveryFeeMinor,
        totalMinor,
        updatedAt: now,
        version: sql`${orders.version} + 1`,
      })
      .where(
        and(
          eq(orders.id, input.orderId),
          eq(orders.version, input.values.version),
          inArray(orders.status, [...EDITABLE_DETAIL_STATUSES]),
        ),
      )
      .returning({
        orderNumber: orders.orderNumber,
        version: orders.version,
      });

    if (!updated) {
      throw new OrderError(
        "STALE_STATUS",
        409,
        "This order changed while you were working. Refresh and try again.",
      );
    }

    const [event] = await tx
      .insert(orderEvents)
      .values({
        orderId: input.orderId,
        fromStatus: current.status,
        toStatus: current.status,
        actorId: input.actor.id,
        note: `Customer details updated: ${changed.join(", ")}.`,
        metadata: {
          kind: "customer_details_updated",
          reason,
          changed,
          deliveryFee: {
            from: current.deliveryFeeMinor,
            to: deliveryFeeMinor,
          },
          total: { from: current.totalMinor, to: totalMinor },
        },
      })
      .returning({ id: orderEvents.id });

    return {
      eventId: event!.id,
      version: updated.version,
      orderNumber: updated.orderNumber,
    };
  });

  await notifyOrderEvent({
    eventId: result.eventId,
    type: "order.updated",
    orderId: input.orderId,
    orderNumber: result.orderNumber,
    status: current.status,
    previousStatus: current.status,
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "order.details_updated",
    entityType: "order",
    entityId: input.orderId,
    before: {
      customerName: current.customerName,
      customerPhone: current.customerPhone,
      customerEmail: current.customerEmail,
      addressLine: current.addressLine,
      city: current.city,
      postcode: current.postcode,
      shippingMethod: current.shippingMethod,
      shippingMismatch: current.shippingMismatch,
      deliveryFeeMinor: current.deliveryFeeMinor,
      totalMinor: current.totalMinor,
    },
    after: {
      ...next,
      deliveryFeeMinor,
      totalMinor,
      reason,
      changed,
    },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });

  return {
    changed,
    orderId: current.id,
    orderNumber: result.orderNumber,
    version: result.version,
    deliveryFeeMinor,
    totalMinor,
    eventId: result.eventId,
  };
}
