import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Deterministic so an idempotent retry can return the same access key without
 * storing the raw value. The hash is what the orders table keeps.
 */
export function deriveOrderAccessKey(idempotencyKey: string): string {
  return createHmac("sha256", Buffer.from(env.AUTH_ENCRYPTION_KEY, "base64"))
    .update(`order-access:${idempotencyKey}`)
    .digest("base64url")
    .slice(0, 32);
}

export function hashOrderAccessKey(accessKey: string): string {
  return createHash("sha256").update(accessKey).digest("hex");
}

export function verifyOrderAccessKey(accessKey: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOrderAccessKey(accessKey), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
