import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Server-only signed cookie that lets a customer view an order after proving
 * order number + checkout phone (or right after placing the order). Replaces
 * the access key in URLs for new customers; legacy ?key= links keep working.
 */
export const ORDER_TRACK_COOKIE = "tc_order_access";
export const ORDER_TRACK_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function signature(orderNumber: string, expiresAtMs: number): string {
  return createHmac("sha256", Buffer.from(env.AUTH_ENCRYPTION_KEY, "base64"))
    .update(`order-track:${orderNumber}:${expiresAtMs}`)
    .digest("base64url");
}

export function createOrderTrackingCookieValue(
  orderNumber: string,
  nowMs: number = Date.now(),
): string {
  const expiresAtMs = nowMs + ORDER_TRACK_MAX_AGE_SECONDS * 1000;
  return `${orderNumber}.${expiresAtMs}.${signature(orderNumber, expiresAtMs)}`;
}

export function verifyOrderTrackingCookie(
  value: string | null | undefined,
  orderNumber: string,
  nowMs: number = Date.now(),
): boolean {
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  const [number, expiresRaw, provided] = parts;
  if (number !== orderNumber) return false;
  const expiresAtMs = Number(expiresRaw);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) return false;
  const expected = signature(orderNumber, expiresAtMs);
  const actualBuf = Buffer.from(provided ?? "");
  const expectedBuf = Buffer.from(expected);
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

export function orderTrackingCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: ORDER_TRACK_MAX_AGE_SECONDS,
  };
}
