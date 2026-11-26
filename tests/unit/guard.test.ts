import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/modules/auth/guard";

function request(headers: Record<string, string>) {
  return new NextRequest("https://cholokinibd.shop/api/v1/admin/orders", {
    method: "POST",
    headers,
  });
}

describe("assertSameOrigin", () => {
  it("accepts a matching Origin", () => {
    expect(() =>
      assertSameOrigin(
        request({ origin: "https://cholokinibd.shop", host: "cholokinibd.shop" }),
      ),
    ).not.toThrow();
  });

  it("accepts same-origin Sec-Fetch-Site without Origin", () => {
    expect(() =>
      assertSameOrigin(
        request({ "sec-fetch-site": "same-origin", host: "cholokinibd.shop" }),
      ),
    ).not.toThrow();
  });

  it("rejects cross-site requests", () => {
    expect(() =>
      assertSameOrigin(
        request({ origin: "https://evil.example", host: "cholokinibd.shop" }),
      ),
    ).toThrowError(/Cross-origin/);

    expect(() =>
      assertSameOrigin(
        request({ "sec-fetch-site": "cross-site", host: "cholokinibd.shop" }),
      ),
    ).toThrowError(/Cross-origin/);
  });

  it("rejects browser requests with no origin or fetch-site signal", () => {
    expect(() =>
      assertSameOrigin(request({ host: "cholokinibd.shop" })),
    ).toThrowError(/Origin or Sec-Fetch-Site/);
  });
});
