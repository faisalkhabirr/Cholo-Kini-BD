import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";

function request(path: string): NextRequest {
  return new NextRequest(`https://threecartbd.shop${path}`);
}

describe("security middleware", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("marks sensitive APIs as private, no-store and noindex", () => {
    for (const path of [
      "/api/v1/admin/orders",
      "/api/v1/auth/session",
      "/api/v1/orders/TC-20261218-0001",
      "/api/v1/checkout/order",
    ]) {
      const response = middleware(request(path));
      expect(response.headers.get("cache-control")).toBe(
        "private, no-store, max-age=0",
      );
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  it("leaves the SSE stream's own caching headers to the route handler", () => {
    const response = middleware(request("/api/v1/admin/events"));
    expect(response.headers.get("cache-control")).toBeNull();
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("rejects oversized API request bodies early, except image uploads", async () => {
    const bigJson = new NextRequest("https://threecartbd.shop/api/v1/checkout/order", {
      method: "POST",
      headers: { "content-length": String(2 * 1024 * 1024), "content-type": "application/json" },
    });
    const blocked = middleware(bigJson);
    expect(blocked.status).toBe(413);
    expect(blocked.headers.get("content-type")).toBe("application/problem+json");
    expect((await blocked.json()).type).toBe(
      "https://threecartbd.shop/problems/payload_too_large",
    );

    const upload = new NextRequest(
      "https://threecartbd.shop/api/v1/admin/products/abc/images",
      { method: "POST", headers: { "content-length": String(8 * 1024 * 1024) } },
    );
    expect(middleware(upload).status).toBe(200);
  });

  it("adds CSP nonce, noindex tags and baseline security headers", () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = middleware(request("/checkout"));
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("script-src-attr 'none'");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-permitted-cross-domain-policies")).toBe("none");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("x-nonce")).toBeNull();
  });
});
