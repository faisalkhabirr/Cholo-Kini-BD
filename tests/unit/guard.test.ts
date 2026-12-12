import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/modules/auth/guard";

function request(headers: Record<string, string>) {
  return new NextRequest("https://threecartbd.shop/api/v1/admin/orders", {
    method: "POST",
    headers,
  });
}

describe("assertSameOrigin", () => {
  it("accepts a matching Origin", () => {
    expect(() =>
      assertSameOrigin(
        request({ origin: "https://threecartbd.shop", host: "threecartbd.shop" }),
      ),
    ).not.toThrow();
  });

  it("accepts same-origin Sec-Fetch-Site without Origin", () => {
    expect(() =>
      assertSameOrigin(
        request({ "sec-fetch-site": "same-origin", host: "threecartbd.shop" }),
      ),
    ).not.toThrow();
  });

  it("rejects cross-site requests", () => {
    expect(() =>
      assertSameOrigin(
        request({ origin: "https://evil.example", host: "threecartbd.shop" }),
      ),
    ).toThrowError(/Cross-origin/);

    expect(() =>
      assertSameOrigin(
        request({ "sec-fetch-site": "cross-site", host: "threecartbd.shop" }),
      ),
    ).toThrowError(/Cross-origin/);
  });

  it("rejects browser requests with no origin or fetch-site signal", () => {
    expect(() =>
      assertSameOrigin(request({ host: "threecartbd.shop" })),
    ).toThrowError(/Origin or Sec-Fetch-Site/);
  });
});
