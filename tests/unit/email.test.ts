import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { renderOrderEmail, escapeHtml } from "@/modules/notifications/templates";
import { verifySvixSignature } from "@/modules/notifications/webhook";

const order = {
  orderNumber: "CK-20261126-0001",
  customerName: "Rahim <script>alert(1)</script>",
  status: "pending",
  subtotalMinor: 100000,
  deliveryFeeMinor: 8000,
  totalMinor: 108000,
  itemCount: 1,
  districtName: "Dhaka",
  upazilaName: "Gulshan",
  area: "Banani",
  addressLine: "House 1, Road 2",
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
  it("renders a confirmation with a private order link and escaped values", () => {
    const email = renderOrderEmail({
      template: "order_confirmation",
      order,
      to: "buyer@example.com",
      from: "Cholo Kini <orders@example.com>",
      appUrl: "https://cholokinibd.shop",
      accessKey: "abc_DEF-1234567890",
    });

    expect(email.subject).toBe("Order CK-20261126-0001 received — Cholo Kini");
    expect(email.to).toBe("buyer@example.com");
    expect(email.html).toContain("https://cholokinibd.shop/order/CK-20261126-0001?key=abc_DEF-1234567890");
    expect(email.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(email.html).not.toContain("<script>alert(1)</script>");
    expect(email.text).toContain("Total (COD): ৳1,080");
    expect(email.html).not.toMatch(/on_hand|reserved|available/i);
  });

  it("does not add a private link to status emails", () => {
    const email = renderOrderEmail({
      template: "order_shipped",
      order: { ...order, status: "shipped" },
      to: "buyer@example.com",
      from: "orders@example.com",
      appUrl: "https://cholokinibd.shop",
      accessKey: "secret",
    });

    expect(email.subject).toContain("on the way");
    expect(email.html).not.toContain("/order/");
  });

  it("includes cancellation reason", () => {
    const email = renderOrderEmail({
      template: "order_cancelled",
      order: {
        ...order,
        status: "cancelled",
        cancelledReason: "Customer unreachable",
      },
      to: "buyer@example.com",
      from: "orders@example.com",
      appUrl: "https://cholokinibd.shop",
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
