import { describe, expect, it } from "vitest";
import {
  buildGa4PurchasePayload,
  buildMetaPurchasePayload,
  sha256,
  type AnalyticsItem,
  type AnalyticsOrder,
} from "@/modules/analytics/purchase";
import { parseAttribution } from "@/lib/attribution";
import { parseConsent } from "@/lib/consent";

const order: AnalyticsOrder = {
  id: "11111111-1111-4111-8111-111111111111",
  orderNumber: "CK-20261126-0001",
  totalMinor: 208000,
  customerEmail: "Buyer@Example.com",
  customerPhone: "+8801812345678",
  analyticsConsent: true,
  marketingConsent: true,
};
const items: AnalyticsItem[] = [
  {
    sku: "SKU-1",
    productName: "Test charger",
    variantTitle: "Black",
    qty: 2,
    unitPriceMinor: 100000,
  },
];

describe("purchase analytics payloads", () => {
  it("hashes user data and never includes raw PII", () => {
    const payload = buildMetaPurchasePayload(
      order,
      items,
      "https://cholokinibd.shop",
      1_700_000_000,
    );
    const serialized = JSON.stringify(payload);

    expect(payload.event_name).toBe("Purchase");
    expect(payload.event_id).toBe(`purchase:${order.id}`);
    expect(payload.user_data.em).toEqual([sha256("buyer@example.com")]);
    expect(payload.user_data.ph).toEqual([sha256("8801812345678")]);
    expect(payload.custom_data).toMatchObject({
      currency: "BDT",
      value: 2080,
      order_id: "CK-20261126-0001",
      num_items: 2,
      content_ids: ["SKU-1"],
    });
    expect(serialized).not.toContain("Buyer@Example.com");
    expect(serialized).not.toContain("+8801812345678");
    expect(serialized).not.toContain("buyer@example.com");
  });

  it("builds a GA4 purchase without PII", () => {
    const payload = buildGa4PurchasePayload(order, items);
    const serialized = JSON.stringify(payload);

    expect(payload.events[0]?.name).toBe("purchase");
    expect(payload.events[0]?.params.transaction_id).toBe("CK-20261126-0001");
    expect(payload.client_id).toBe(sha256(order.id).slice(0, 32));
    expect(serialized).not.toContain("buyer@example.com");
    expect(serialized).not.toContain("+8801812345678");
  });
});

describe("consent parsing", () => {
  it("accepts a valid consent cookie and rejects malformed values", () => {
    const valid = parseConsent(
      encodeURIComponent(
        JSON.stringify({
          necessary: true,
          analytics: true,
          marketing: false,
          version: 1,
          updatedAt: "2026-11-26T00:00:00.000Z",
        }),
      ),
    );
    expect(valid).toMatchObject({ analytics: true, marketing: false, version: 1 });

    expect(parseConsent("nope")).toBeNull();
    expect(parseConsent(encodeURIComponent(JSON.stringify({ version: 2 })))).toBeNull();
  });
});

describe("attribution parsing", () => {
  it("captures UTM and fbclid values", () => {
    const result = parseAttribution(
      "?utm_source=facebook&utm_medium=paid_social&utm_campaign=nov&fbclid=abc123",
    );
    expect(result).toMatchObject({
      utmSource: "facebook",
      utmMedium: "paid_social",
      utmCampaign: "nov",
      fbclid: "abc123",
    });
    expect(result?.capturedAt).toBeTruthy();
  });

  it("returns null when no attribution parameters exist", () => {
    expect(parseAttribution("?q=charger")).toBeNull();
  });

  it("truncates long values", () => {
    const result = parseAttribution(`?utm_source=${"x".repeat(300)}`);
    expect(result?.utmSource).toHaveLength(200);
  });
});
