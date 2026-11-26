import { and, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema/index";
import type { PublicUser } from "@/modules/auth/service";
import { listInventoryAdmin } from "@/modules/inventory/service";
import type { ReportRange } from "./range";

export type ReportCounts = {
  created: number;
  confirmed: number;
  delivered: number;
  cancelled: number;
};

export type ReportDaily = {
  date: string;
  created: number;
  confirmed: number;
  delivered: number;
};

export type ReportRevenue = {
  confirmedPipelineMinor: number;
  deliveredCashMinor: number;
  averageDeliveredOrderMinor: number;
  cancellationRate: number;
};

export type ReportTopProduct = {
  sku: string;
  productName: string;
  qty: number;
  revenueMinor: number;
};

export type ReportCancellation = {
  reason: string;
  count: number;
};

export type ReportLowStock = {
  variantId: string;
  sku: string;
  productName: string;
  variantTitle: string;
  available: number;
  threshold: number;
};

export type ReportData = {
  range: ReportRange;
  limited: boolean;
  counts: ReportCounts;
  daily: ReportDaily[];
  revenue?: ReportRevenue;
  topProducts?: ReportTopProduct[];
  cancellations?: ReportCancellation[];
  lowStock?: ReportLowStock[];
};

async function scalarCount(condition: ReturnType<typeof and>): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(condition);
  return row?.count ?? 0;
}

async function scalarSum(condition: ReturnType<typeof and>): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${orders.totalMinor}), 0)::int` })
    .from(orders)
    .where(condition);
  return row?.total ?? 0;
}

export async function getReportData(input: {
  range: ReportRange;
  viewer: PublicUser;
}): Promise<ReportData> {
  const { range, viewer } = input;
  const limited = viewer.role === "MODERATOR";

  const createdCondition = and(
    gte(orders.createdAt, range.start),
    lt(orders.createdAt, range.endExclusive),
  );
  const confirmedCondition = and(
    isNotNull(orders.confirmedAt),
    gte(orders.confirmedAt, range.start),
    lt(orders.confirmedAt, range.endExclusive),
  );
  const deliveredCondition = and(
    isNotNull(orders.deliveredAt),
    gte(orders.deliveredAt, range.start),
    lt(orders.deliveredAt, range.endExclusive),
  );
  const cancelledCondition = and(
    eq(orders.status, "cancelled"),
    isNotNull(orders.cancelledAt),
    gte(orders.cancelledAt, range.start),
    lt(orders.cancelledAt, range.endExclusive),
  );

  const [
    created,
    confirmed,
    delivered,
    cancelled,
    cancelledCreated,
    confirmedPipelineMinor,
    deliveredCashMinor,
    deliveredCashCount,
    dailyCreated,
    dailyConfirmed,
    dailyDelivered,
  ] = await Promise.all([
    scalarCount(createdCondition),
    scalarCount(confirmedCondition),
    scalarCount(deliveredCondition),
    scalarCount(cancelledCondition),
    scalarCount(and(createdCondition, eq(orders.status, "cancelled"))),
    scalarSum(
      and(
        confirmedCondition,
        inArray(orders.status, ["confirmed", "ready", "shipped", "delivered"]),
      ),
    ),
    scalarSum(and(deliveredCondition, eq(orders.status, "delivered"))),
    scalarCount(and(deliveredCondition, eq(orders.status, "delivered"))),
    db
      .select({
        date: sql<string>`to_char(${orders.createdAt} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(createdCondition)
      .groupBy(sql`1`),
    db
      .select({
        date: sql<string>`to_char(${orders.confirmedAt} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(confirmedCondition)
      .groupBy(sql`1`),
    db
      .select({
        date: sql<string>`to_char(${orders.deliveredAt} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(deliveredCondition)
      .groupBy(sql`1`),
  ]);

  const createdByDate = new Map(dailyCreated.map((row) => [row.date, row.count]));
  const confirmedByDate = new Map(dailyConfirmed.map((row) => [row.date, row.count]));
  const deliveredByDate = new Map(dailyDelivered.map((row) => [row.date, row.count]));

  const daily: ReportDaily[] = range.dateKeys.map((date) => ({
    date,
    created: createdByDate.get(date) ?? 0,
    confirmed: confirmedByDate.get(date) ?? 0,
    delivered: deliveredByDate.get(date) ?? 0,
  }));

  const counts: ReportCounts = { created, confirmed, delivered, cancelled };

  if (limited) {
    return { range, limited, counts, daily };
  }

  const [topRows, cancellationRows, lowStockResult] = await Promise.all([
    db
      .select({
        sku: orderItems.sku,
        productName: sql<string>`coalesce(${orderItems.productSnapshot}->>'productName', ${orderItems.sku})`,
        qty: sql<number>`sum(${orderItems.qty})::int`,
        revenueMinor: sql<number>`sum(${orderItems.lineTotalMinor})::int`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(
        and(
          createdCondition,
          inArray(orders.status, [
            "confirmed",
            "ready",
            "shipped",
            "delivered",
            "returned",
          ]),
        ),
      )
      .groupBy(orderItems.sku, sql`${orderItems.productSnapshot}->>'productName'`)
      .orderBy(desc(sql`sum(${orderItems.qty})`))
      .limit(10),
    db
      .select({
        reason: sql<string>`coalesce(${orders.cancelledReason}, 'Not specified')`,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(cancelledCondition)
      .groupBy(sql`coalesce(${orders.cancelledReason}, 'Not specified')`)
      .orderBy(desc(sql`count(*)`)),
    listInventoryAdmin({ lowStock: "true", page: 1, pageSize: 10 }),
  ]);

  return {
    range,
    limited,
    counts,
    daily,
    revenue: {
      confirmedPipelineMinor,
      deliveredCashMinor,
      averageDeliveredOrderMinor:
        deliveredCashCount > 0
          ? Math.round(deliveredCashMinor / deliveredCashCount)
          : 0,
      cancellationRate: created > 0 ? cancelledCreated / created : 0,
    },
    topProducts: topRows,
    cancellations: cancellationRows,
    lowStock: lowStockResult.items.map((item) => ({
      variantId: item.variantId,
      sku: item.sku,
      productName: item.productName,
      variantTitle: item.variantTitle,
      available: item.available,
      threshold: item.lowStockThreshold,
    })),
  };
}
