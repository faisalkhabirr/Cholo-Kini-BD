import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { districts, divisions, upazilas } from "@/db/schema/index";
import { dhakaDateStamp, toCsv } from "@/lib/csv";
import { shippingMethodLabel } from "@/lib/shipping";
import { recordAudit } from "@/modules/audit/service";
import type { PublicUser } from "@/modules/auth/service";
import { OrderError } from "@/modules/orders/errors";
import {
  listDeliveryOrders,
  transitionOrder,
  type DeliveryOrder,
} from "@/modules/orders/service";
import { manualCourierAdapter } from "./courier";

export async function listDivisions() {
  return db
    .select({ id: divisions.id, name: divisions.name, bnName: divisions.bnName })
    .from(divisions)
    .orderBy(asc(divisions.name));
}

export async function listDistricts(divisionId: string) {
  return db
    .select({ id: districts.id, name: districts.name, bnName: districts.bnName })
    .from(districts)
    .where(eq(districts.divisionId, divisionId))
    .orderBy(asc(districts.name));
}

export async function listUpazilas(districtId: string) {
  return db
    .select({ id: upazilas.id, name: upazilas.name, bnName: upazilas.bnName })
    .from(upazilas)
    .where(eq(upazilas.districtId, districtId))
    .orderBy(asc(upazilas.name));
}

export type DeliveryExportStatus = "confirmed" | "ready";

export async function buildDeliveryExport(input: {
  status?: DeliveryExportStatus;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<{ csv: string; filename: string; count: number }> {
  const all = await listDeliveryOrders();
  const orders = input.status
    ? all.filter((order) => order.status === input.status)
    : all;

  const rows = [
    [
      "Order",
      "Customer",
      "Phone",
      "Address",
      "City",
      "Postcode",
      "Shipping method",
      "COD (BDT)",
      "Items",
      "Note",
      "Status",
      "Dispatch by",
    ],
    ...orders.map((order) => {
      const legacyCity = order.districtName
        ? [order.upazilaName, order.districtName].filter(Boolean).join(", ")
        : "";
      const legacyAddress = `${order.addressLine}${order.area ? `, ${order.area}` : ""}${order.landmark ? ` (${order.landmark})` : ""}`;
      return [
        order.orderNumber,
        order.customerName,
        order.customerPhone,
        order.city ? order.addressLine : legacyAddress,
        order.city ?? legacyCity,
        order.postcode ?? "",
        shippingMethodLabel(order.shippingMethod) ?? "",
        (order.totalMinor / 100).toFixed(2),
        order.itemCount,
        order.customerNote ?? "",
        order.status,
        order.shipBy ? order.shipBy.toISOString() : "",
      ];
    }),
  ];

  const csv = toCsv(rows);
  const filename = `threecart-delivery-${input.status ?? "all"}-${dhakaDateStamp()}.csv`;

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "delivery.exported",
    entityType: "delivery",
    entityId: `delivery:${input.status ?? "all"}`,
    after: { count: orders.length, status: input.status ?? "all" },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });

  return { csv, filename, count: orders.length };
}

export type BulkShipResult = {
  shipped: Array<{ orderId: string; orderNumber: string }>;
  failed: Array<{ orderId: string; code: string; detail: string }>;
};

export async function shipDeliveryOrders(input: {
  orderIds: string[];
  courierName: string;
  trackingCode?: string;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<BulkShipResult> {
  const uniqueIds = [...new Set(input.orderIds)].slice(0, 100);
  const result: BulkShipResult = { shipped: [], failed: [] };

  for (const orderId of uniqueIds) {
    try {
      const shipment = await manualCourierAdapter.createShipment({
        orderId,
        courierName: input.courierName.trim(),
        trackingCode: input.trackingCode,
      });

      const transition = await transitionOrder({
        orderId,
        expectedStatus: "ready",
        toStatus: "shipped",
        actor: input.actor,
        courierName: shipment.courierName,
        trackingCode: shipment.trackingCode ?? undefined,
        meta: input.meta,
      });

      result.shipped.push({
        orderId,
        orderNumber: transition.orderNumber,
      });
    } catch (error) {
      if (error instanceof OrderError) {
        result.failed.push({
          orderId,
          code: error.code,
          detail: error.message,
        });
        continue;
      }

      result.failed.push({
        orderId,
        code: "UNKNOWN",
        detail: "This order could not be shipped.",
      });
    }
  }

  return result;
}

export type DeliveryQueue = Array<{
  status: "confirmed" | "ready";
  order: DeliveryOrder;
}>;

export async function getDeliveryQueue(): Promise<DeliveryQueue> {
  const orders = await listDeliveryOrders();
  return orders.map((order) => ({
    status: order.status === "confirmed" ? "confirmed" : "ready",
    order,
  }));
}
