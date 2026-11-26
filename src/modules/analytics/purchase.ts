import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema/index";
import { env } from "@/lib/env";

export type AnalyticsOrder = {
  id: string;
  orderNumber: string;
  totalMinor: number;
  customerEmail: string | null;
  customerPhone: string;
  analyticsConsent: boolean;
  marketingConsent: boolean;
};

export type AnalyticsItem = {
  sku: string;
  productName: string;
  variantTitle: string | null;
  qty: number;
  unitPriceMinor: number;
};

export type MetaPurchasePayload = {
  event_name: "Purchase";
  event_time: number;
  event_id: string;
  action_source: "website";
  event_source_url: string;
  user_data: {
    em?: string[];
    ph?: string[];
    external_id: string[];
  };
  custom_data: {
    currency: "BDT";
    value: number;
    order_id: string;
    num_items: number;
    content_type: "product";
    content_ids: string[];
    contents: Array<{ id: string; quantity: number; item_price: number }>;
  };
};

export type Ga4PurchasePayload = {
  client_id: string;
  events: Array<{
    name: "purchase";
    params: {
      transaction_id: string;
      value: number;
      currency: "BDT";
      items: Array<{
        item_id: string;
        item_name: string;
        item_variant?: string;
        quantity: number;
        price: number;
      }>;
    };
  }>;
};

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function buildMetaPurchasePayload(
  order: AnalyticsOrder,
  items: AnalyticsItem[],
  appUrl: string,
  eventTime = Math.floor(Date.now() / 1000),
): MetaPurchasePayload {
  const userData: MetaPurchasePayload["user_data"] = {
    external_id: [sha256(order.id)],
  };

  if (order.customerEmail) {
    userData.em = [sha256(order.customerEmail.trim().toLowerCase())];
  }
  userData.ph = [sha256(order.customerPhone.replace(/\D/g, ""))];

  return {
    event_name: "Purchase",
    event_time: eventTime,
    event_id: `purchase:${order.id}`,
    action_source: "website",
    event_source_url: appUrl.replace(/\/+$/, ""),
    user_data: userData,
    custom_data: {
      currency: "BDT",
      value: order.totalMinor / 100,
      order_id: order.orderNumber,
      num_items: items.reduce((sum, item) => sum + item.qty, 0),
      content_type: "product",
      content_ids: items.map((item) => item.sku),
      contents: items.map((item) => ({
        id: item.sku,
        quantity: item.qty,
        item_price: item.unitPriceMinor / 100,
      })),
    },
  };
}

export function buildGa4PurchasePayload(
  order: AnalyticsOrder,
  items: AnalyticsItem[],
): Ga4PurchasePayload {
  return {
    client_id: sha256(order.id).slice(0, 32),
    events: [
      {
        name: "purchase",
        params: {
          transaction_id: order.orderNumber,
          value: order.totalMinor / 100,
          currency: "BDT",
          items: items.map((item) => ({
            item_id: item.sku,
            item_name: item.productName,
            ...(item.variantTitle ? { item_variant: item.variantTitle } : {}),
            quantity: item.qty,
            price: item.unitPriceMinor / 100,
          })),
        },
      },
    ],
  };
}

export type PurchaseAnalyticsConfig = {
  appUrl: string;
  metaPixelId?: string | null;
  metaAccessToken?: string | null;
  metaTestEventCode?: string | null;
  ga4MeasurementId?: string | null;
  ga4ApiSecret?: string | null;
};

export function purchaseAnalyticsConfigFromEnv(): PurchaseAnalyticsConfig {
  return {
    appUrl: env.APP_URL,
    metaPixelId: env.META_PIXEL_ID ?? env.NEXT_PUBLIC_META_PIXEL_ID,
    metaAccessToken: env.META_CAPI_ACCESS_TOKEN,
    metaTestEventCode: env.META_TEST_EVENT_CODE,
    ga4MeasurementId:
      env.GA4_MEASUREMENT_ID ?? env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
    ga4ApiSecret: env.GA4_API_SECRET,
  };
}

async function postJson(
  fetcher: typeof fetch,
  url: string,
  body: unknown,
): Promise<void> {
  const response = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`Analytics request failed (HTTP ${response.status}).`);
  }
}

export async function sendPurchaseAnalytics(
  orderId: string,
  options: {
    config?: PurchaseAnalyticsConfig;
    fetcher?: typeof fetch;
  } = {},
): Promise<void> {
  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      totalMinor: orders.totalMinor,
      customerEmail: orders.customerEmail,
      customerPhone: orders.customerPhone,
      analyticsConsent: orders.analyticsConsent,
      marketingConsent: orders.marketingConsent,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) return;

  const config = options.config ?? purchaseAnalyticsConfigFromEnv();
  const fetcher = options.fetcher ?? fetch;

  const items = await db
    .select({
      sku: orderItems.sku,
      snapshot: orderItems.productSnapshot,
      qty: orderItems.qty,
      unitPriceMinor: orderItems.unitPriceMinor,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.createdAt));

  const analyticsItems: AnalyticsItem[] = items.map((item) => {
    const snapshot = item.snapshot as {
      productName?: unknown;
      variantTitle?: unknown;
    };
    return {
      sku: item.sku,
      productName:
        typeof snapshot.productName === "string" ? snapshot.productName : item.sku,
      variantTitle:
        typeof snapshot.variantTitle === "string"
          ? snapshot.variantTitle
          : null,
      qty: item.qty,
      unitPriceMinor: item.unitPriceMinor,
    };
  });

  if (
    order.marketingConsent &&
    config.metaPixelId &&
    config.metaAccessToken
  ) {
    const payload = buildMetaPurchasePayload(
      order,
      analyticsItems,
      config.appUrl,
    );
    const url = `https://graph.facebook.com/v21.0/${config.metaPixelId}/events?access_token=${encodeURIComponent(config.metaAccessToken)}`;
    await postJson(fetcher, url, {
      data: [payload],
      ...(config.metaTestEventCode
        ? { test_event_code: config.metaTestEventCode }
        : {}),
    });
  }

  if (
    order.analyticsConsent &&
    config.ga4MeasurementId &&
    config.ga4ApiSecret
  ) {
    const payload = buildGa4PurchasePayload(order, analyticsItems);
    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(config.ga4MeasurementId)}&api_secret=${encodeURIComponent(config.ga4ApiSecret)}`;
    await postJson(fetcher, url, payload);
  }
}
