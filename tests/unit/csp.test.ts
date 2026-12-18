import { describe, expect, it } from "vitest";
import { buildCsp, securityHeaders } from "@/lib/csp";

describe("buildCsp", () => {
  it("enforces nonce-based scripts and locked-down framing in production", () => {
    const csp = buildCsp("nonce-123", true);
    expect(csp).toContain("script-src 'self' 'nonce-nonce-123'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("script-src-attr 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("allows development tooling without production-only directives", () => {
    const csp = buildCsp("nonce-123", false);
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});

describe("securityHeaders", () => {
  it("sets baseline headers and HSTS only in production", () => {
    const production = securityHeaders(true);
    expect(production).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Permitted-Cross-Domain-Policies": "none",
    });
    expect(production["Strict-Transport-Security"]).toContain("max-age=");
    expect(securityHeaders(false)["Strict-Transport-Security"]).toBeUndefined();
  });
});
