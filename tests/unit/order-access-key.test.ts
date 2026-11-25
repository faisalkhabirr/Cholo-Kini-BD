import { describe, expect, it } from "vitest";
import {
  deriveOrderAccessKey,
  hashOrderAccessKey,
  verifyOrderAccessKey,
} from "@/lib/order-access-key";

describe("order access keys", () => {
  it("derives a stable URL-safe key from an idempotency key", () => {
    const key = deriveOrderAccessKey("11111111-1111-4111-8111-111111111111");
    expect(key).toHaveLength(32);
    expect(key).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(deriveOrderAccessKey("11111111-1111-4111-8111-111111111111")).toBe(key);
  });

  it("changes when the idempotency key changes", () => {
    expect(deriveOrderAccessKey("key-a")).not.toBe(deriveOrderAccessKey("key-b"));
  });

  it("verifies a matching key and rejects a wrong or malformed hash", () => {
    const accessKey = deriveOrderAccessKey("22222222-2222-4222-8222-222222222222");
    const hash = hashOrderAccessKey(accessKey);
    expect(verifyOrderAccessKey(accessKey, hash)).toBe(true);
    expect(verifyOrderAccessKey(`${accessKey}x`, hash)).toBe(false);
    expect(verifyOrderAccessKey(accessKey, "not-hex")).toBe(false);
  });
});
