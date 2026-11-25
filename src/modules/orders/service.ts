import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema/index";
import { verifyOrderAccessKey } from "@/lib/order-access-key";
import { maskBdPhone } from "@/lib/phone";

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
  orderNumber: string;
  status: typeof orders.$inferSelect.status;
  customerName: string;
  customerPhoneMasked: string;
  divisionName: string;
  districtName: string;
  upazilaName: string;
  area: string | null;
  addressLine: string;
  landmark: string | null;
  postcode: string | null;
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

export async function getOrderConfirmation(
  orderNumber: string,
  accessKey: string,
): Promise<OrderConfirmation | null> {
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
      landmark: orders.landmark,
      postcode: orders.postcode,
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

  if (!order || !verifyOrderAccessKey(accessKey, order.accessKeyHash)) {
    return null;
  }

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
    orderNumber: order.orderNumber,
    status: order.status,
    customerName: order.customerName,
    customerPhoneMasked: maskBdPhone(order.customerPhone.replace(/^\+880/, "0")),
    divisionName: order.divisionName,
    districtName: order.districtName,
    upazilaName: order.upazilaName,
    area: order.area,
    addressLine: order.addressLine,
    landmark: order.landmark,
    postcode: order.postcode,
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
  };
}
