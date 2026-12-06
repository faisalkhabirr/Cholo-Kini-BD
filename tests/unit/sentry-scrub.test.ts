import { describe, expect, it } from "vitest";
import type { ErrorEvent } from "@sentry/nextjs";
import { scrubSentryEvent } from "@/lib/sentry";

function event(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
  return {
    event_id: "0".repeat(32),
    timestamp: Date.now() / 1000,
    platform: "node",
    ...overrides,
  } as ErrorEvent;
}

describe("Sentry event scrubbing", () => {
  it("drops the user and reduces the request to path and method", () => {
    const scrubbed = scrubSentryEvent(
      event({
        user: { id: "staff-1", email: "owner@cholokinibd.shop" },
        request: {
          url: "https://staging.cholokinibd.shop/api/v1/checkout/order?phone=01711111111",
          method: "POST",
          headers: { Cookie: "ck_session=secret" },
          data: { customerPhone: "01711111111" },
        },
      }),
    );

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.request).toEqual({
      url: "https://staging.cholokinibd.shop/api/v1/checkout/order",
      method: "POST",
    });
  });

  it("masks sensitive keys in extra and breadcrumbs", () => {
    const scrubbed = scrubSentryEvent(
      event({
        extra: {
          customerPhone: "01711111111",
          address: "House 12, Road 3, Agrabad",
          orderId: "8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b",
          nested: {
            contact: { phone: "01711111111" },
            items: [{ email: "buyer@example.com" }],
          },
        },
        breadcrumbs: [
          {
            category: "http",
            message: "POST /checkout for 01711111111",
            data: { authorization: "Bearer abc", email: "buyer@example.com" },
          },
        ],
      }),
    );

    const extra = scrubbed.extra as Record<string, unknown>;
    expect(extra.customerPhone).toBe("[Filtered]");
    expect(extra.address).toBe("[Filtered]");
    expect(extra.orderId).toBe("8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b");
    expect(extra.nested).toEqual({
      contact: { phone: "[Filtered]" },
      items: [{ email: "[Filtered]" }],
    });

    const crumb = scrubbed.breadcrumbs![0]!;
    expect(crumb.message).toBe("POST /checkout for [phone]");
    expect(crumb.data).toEqual({
      authorization: "[Filtered]",
      email: "[Filtered]",
    });
  });

  it("masks phone numbers and emails inside messages and exceptions", () => {
    const scrubbed = scrubSentryEvent(
      event({
        message: "Failed to notify +8801711111111 / buyer@example.com",
        transaction: "/admin/orders/123?q=01711111111",
        exception: {
          values: [
            {
              type: "Error",
              value: "Invalid phone 01711111111 for buyer@example.com",
              stacktrace: {
                frames: [
                  {
                    filename: "checkout.ts",
                    context_line: "  throw new Error(`bad phone 01711111111`);",
                    pre_context: ['const email = "buyer@example.com";'],
                    post_context: [],
                  },
                ],
              },
            },
          ],
        },
      }),
    );

    expect(scrubbed.message).toBe("Failed to notify [phone] / [email]");
    expect(scrubbed.transaction).toBe("/admin/orders/123");
    expect(scrubbed.exception!.values![0]!.value).toBe(
      "Invalid phone [phone] for [email]",
    );
    const frame = scrubbed.exception!.values![0]!.stacktrace!.frames![0]!;
    expect(frame.context_line).toBeUndefined();
    expect(frame.pre_context).toBeUndefined();
    expect(frame.post_context).toBeUndefined();
  });

  it("filters sensitive contexts", () => {
    const scrubbed = scrubSentryEvent(
      event({
        contexts: {
          session: { cookie: "ck_session=secret" },
          order: { orderNumber: "CK-20261207-0001", phone: "01711111111" },
        },
      }),
    );

    expect(scrubbed.contexts!.session).toEqual({ filtered: true });
    expect(scrubbed.contexts!.order).toEqual({
      orderNumber: "CK-20261207-0001",
      phone: "[Filtered]",
    });
  });
});
