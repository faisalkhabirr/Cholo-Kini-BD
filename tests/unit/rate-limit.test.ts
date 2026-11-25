import { beforeEach, describe, expect, it } from "vitest";
import { rateLimit, resetRateLimitsForTests } from "@/lib/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => {
    resetRateLimitsForTests();
  });

  it("allows requests up to the limit and rejects the next one", () => {
    const now = 1_000_000;
    expect(rateLimit("ip", { limit: 2, windowMs: 60_000 }, now).ok).toBe(true);
    expect(rateLimit("ip", { limit: 2, windowMs: 60_000 }, now + 10).ok).toBe(true);

    const blocked = rateLimit("ip", { limit: 2, windowMs: 60_000 }, now + 20);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
  });

  it("starts a fresh window after expiry", () => {
    const now = 2_000_000;
    rateLimit("ip-2", { limit: 1, windowMs: 1_000 }, now);
    expect(rateLimit("ip-2", { limit: 1, windowMs: 1_000 }, now + 500).ok).toBe(false);
    expect(rateLimit("ip-2", { limit: 1, windowMs: 1_000 }, now + 1_001).ok).toBe(true);
  });

  it("tracks different keys independently", () => {
    const now = 3_000_000;
    expect(rateLimit("a", { limit: 1, windowMs: 1_000 }, now).ok).toBe(true);
    expect(rateLimit("b", { limit: 1, windowMs: 1_000 }, now).ok).toBe(true);
    expect(rateLimit("a", { limit: 1, windowMs: 1_000 }, now).ok).toBe(false);
  });
});
