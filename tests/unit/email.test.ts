import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { renderOrderEmail, escapeHtml } from "@/modules/notifications/templates";
import { verifySvixSignature } from "@/modules/notifications/webhook";

const baseOrder = {
  orderNumber: "TC-20261126-0001",
  customerName: "Rahim <script>alert(1)</script>",
  status: "pending",
  subtotalMinor: 100000,
  deliveryFeeMinor: 8000,
  totalMinor: 108000,
  itemCount: 1,
  customerPhone: "+8801812345678",
  addressLine: "House 1, Road 2",
  city: "Chattogram",
  postcode: "4100",
  shippingMethod: "inside_ctg",
  divisionName: null,
  districtName: null,
  upazilaName: null,
  area: null,
  cancelledReason: null,
  items: [
    {
      productName: "Test <b>charger</b>",
      variantTitle: "Black",
      qty: 1,
      lineTotalMinor: 100000,
    },
  ],
};

describe("renderOrderEmail", () => {
  it("renders a confirmation with the tracking link, new address fields and shipping method", () => {
    const email = renderOrderEmail({
      template: "order_confirmation",
      order: baseOrder,
      to: "buyer@example.com",
      from: "ThreeCart <orders@example.com>",
      storeName: "ThreeCart",
      appUrl: "https://threecartbd.shop",
    });

    expect(email.subject).toBe("Order TC-20261126-0001 received — ThreeCart");
    expect(email.to).toBe("buyer@example.com");
    expect(email.html).toContain(
      "https://threecartbd.shop/track?order=TC-20261126-0001",
    );
    expect(email.html).not.toContain("?key=");
    expect(email.html).toContain("Inside CTG");
    expect(email.html).toContain("৳80");
    expect(email.html).toContain("Chattogram 4100");
    expect(email.html).toContain("Phone: +8801812345678");
    expect(email.html).toContain("Black");
    expect(email.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(email.html).not.toContain("<script>alert(1)</script>");
    expect(email.text).toContain("Total (COD): ৳1,080");
    expect(email.text).toContain("Inside CTG: ৳80");
    expect(email.html).not.toMatch(/on_hand|reserved|available/i);
  });

  it("hides the Default variant title and uses the configured store name", () => {
    const email = renderOrderEmail({
      template: "order_confirmation",
      order: {
        ...baseOrder,
        items: [
          {
            productName: "Kitchen Spray",
            variantTitle: "Default",
            qty: 1,
            lineTotalMinor: 35000,
          },
        ],
      },
      to: "buyer@example.com",
      from: "ThreeCart BD <orders@example.com>",
      storeName: "ThreeCart BD",
      appUrl: "https://threecartbd.shop",
    });

    expect(email.subject).toBe("Order TC-20261126-0001 received — ThreeCart BD");
    expect(email.html).toContain("ThreeCart BD");
    expect(email.html).not.toMatch(/—\s*Default/i);
    expect(email.text).not.toContain("Default");
    expect(email.html).toContain("Kitchen Spray");
  });

  it("still renders legacy orders that only have district/upazila fields", () => {
    const email = renderOrderEmail({
      template: "order_confirmation",
      order: {
        ...baseOrder,
        city: null,
        postcode: "1207",
        shippingMethod: null,
        divisionName: "Dhaka",
        districtName: "Dhaka",
        upazilaName: "Gulshan",
        area: "Banani",
      },
      to: "buyer@example.com",
      from: "ThreeCart <orders@example.com>",
      storeName: "ThreeCart",
      appUrl: "https://threecartbd.shop",
    });

    expect(email.html).toContain("House 1, Road 2, Banani, Gulshan, Dhaka");
    expect(email.html).toContain("1207");
    expect(email.html).toContain("Dhaka");
    expect(email.html).toContain("Phone: +8801812345678");
    expect(email.html).toContain(">Delivery<");
  });

  it("does not add a tracking link to status emails", () => {
    const email = renderOrderEmail({
      template: "order_shipped",
      order: { ...baseOrder, status: "shipped" },
      to: "buyer@example.com",
      from: "orders@example.com",
      storeName: "ThreeCart",
      appUrl: "https://threecartbd.shop",
    });

    expect(email.subject).toContain("on the way");
    expect(email.html).not.toContain("/track?order=");
    expect(email.html).not.toContain("/order/");
  });

  it("includes cancellation reason", () => {
    const email = renderOrderEmail({
      template: "order_cancelled",
      order: {
        ...baseOrder,
        status: "cancelled",
        cancelledReason: "Customer unreachable",
      },
      to: "buyer@example.com",
      from: "orders@example.com",
      storeName: "ThreeCart",
      appUrl: "https://threecartbd.shop",
    });

    expect(email.text).toContain("Reason: Customer unreachable");
  });

  it("escapes HTML", () => {
    expect(escapeHtml('&<>"\'')).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

describe("verifySvixSignature", () => {
  const secretBytes = Buffer.from("test-webhook-secret");
  const secret = `whsec_${secretBytes.toString("base64")}`;
  const id = "msg_123";
  const timestamp = "1700000000";
  const rawBody = JSON.stringify({ type: "email.bounced" });
  const signature = createHmac("sha256", secretBytes)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  const now = new Date(Number(timestamp) * 1000);

  function headers(overrides: Record<string, string> = {}) {
    return new Headers({
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
      ...overrides,
    });
  }

  it("accepts a valid signature", () => {
    expect(
      verifySvixSignature({ rawBody, headers: headers(), secret, now }),
    ).toBe(true);
  });

  it("rejects tampering and stale timestamps", () => {
    expect(
      verifySvixSignature({
        rawBody: `${rawBody} `,
        headers: headers(),
        secret,
        now,
      }),
    ).toBe(false);

    expect(
      verifySvixSignature({
        rawBody,
        headers: headers(),
        secret,
        now: new Date(Number(timestamp) * 1000 + 10 * 60 * 1000),
      }),
    ).toBe(false);
  });

  it("rejects missing headers and a malformed secret", () => {
    expect(
      verifySvixSignature({
        rawBody,
        headers: new Headers({ "svix-id": id }),
        secret,
        now,
      }),
    ).toBe(false);
    expect(
      verifySvixSignature({
        rawBody,
        headers: headers(),
        secret: "whsec_",
        now,
      }),
    ).toBe(false);
  });
});
