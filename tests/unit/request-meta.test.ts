import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import { getRequestMeta } from "@/modules/auth/guard";

function request(headers: Record<string, string>): NextRequest {
  return new NextRequest("https://threecartbd.shop/api/v1/checkout/order", {
    headers,
  });
}

describe("getClientIp", () => {
  it("prefers Cloudflare's signed client IP over spoofable X-Forwarded-For", () => {
    expect(
      getClientIp(
        request({
          "cf-connecting-ip": "203.0.113.10",
          "x-forwarded-for": "1.2.3.4, 10.0.0.1",
        }),
      ),
    ).toBe("203.0.113.10");
    expect(
      getRequestMeta(
        request({
          "cf-connecting-ip": "203.0.113.10",
          "x-forwarded-for": "1.2.3.4",
        }),
      ).ip,
    ).toBe("203.0.113.10");
  });

  it("falls back to x-real-ip and then the right-most valid X-Forwarded-For entry", () => {
    expect(
      getClientIp(
        request({
          "x-real-ip": "198.51.100.7",
          "x-forwarded-for": "1.2.3.4",
        }),
      ),
    ).toBe("198.51.100.7");
    expect(
      getClientIp(request({ "x-forwarded-for": "1.2.3.4, 198.51.100.9, garbage" })),
    ).toBe("198.51.100.9");
  });

  it("ignores invalid values and rejects missing headers", () => {
    expect(
      getClientIp(
        request({
          "cf-connecting-ip": "not-an-ip",
          "x-real-ip": "also-bad",
          "x-forwarded-for": "nope",
        }),
      ),
    ).toBeNull();
    expect(getClientIp(request({}))).toBeNull();
  });
});

describe("getUserAgent", () => {
  it("sanitises control characters and clamps long values", () => {
    expect(getUserAgent(request({ "user-agent": "  Agent\tOne  " }))).toBe("Agent One");
    expect(getUserAgent(request({ "user-agent": "x".repeat(600) }))).toHaveLength(500);
    expect(getUserAgent(request({}))).toBeNull();
  });
});
