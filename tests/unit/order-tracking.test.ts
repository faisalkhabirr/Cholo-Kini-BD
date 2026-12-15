import { describe, expect, it } from "vitest";
import {
  ORDER_TRACK_COOKIE,
  ORDER_TRACK_MAX_AGE_SECONDS,
  createOrderTrackingCookieValue,
  orderTrackingCookieOptions,
  verifyOrderTrackingCookie,
} from "@/lib/order-tracking";

describe("order tracking cookie", () => {
  const orderNumber = "TC-20261216-0001";
  const now = 1_800_000_000_000;

  it("verifies a freshly created token for the matching order", () => {
    const value = createOrderTrackingCookieValue(orderNumber, now);
    expect(verifyOrderTrackingCookie(value, orderNumber, now + 1000)).toBe(true);
  });

  it("rejects a token for a different order number", () => {
    const value = createOrderTrackingCookieValue(orderNumber, now);
    expect(verifyOrderTrackingCookie(value, "TC-20261216-0002", now)).toBe(false);
  });

  it("rejects tampered signatures and order numbers", () => {
    const value = createOrderTrackingCookieValue(orderNumber, now);
    const [number, expires, sig] = value.split(".");
    expect(
      verifyOrderTrackingCookie(`${number}.${expires}.${sig}x`, orderNumber, now),
    ).toBe(false);
    expect(
      verifyOrderTrackingCookie(`TC-20261216-0002.${expires}.${sig}`, "TC-20261216-0002", now),
    ).toBe(false);
    expect(verifyOrderTrackingCookie("garbage", orderNumber, now)).toBe(false);
    expect(verifyOrderTrackingCookie(undefined, orderNumber, now)).toBe(false);
  });

  it("rejects an expired token", () => {
    const value = createOrderTrackingCookieValue(orderNumber, now);
    const afterExpiry = now + ORDER_TRACK_MAX_AGE_SECONDS * 1000 + 1;
    expect(verifyOrderTrackingCookie(value, orderNumber, afterExpiry)).toBe(false);
  });

  it("sets an HttpOnly, SameSite=Lax cookie verified per order", () => {
    expect(ORDER_TRACK_COOKIE).toBe("tc_order_access");
    const options = orderTrackingCookieOptions();
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
    expect(options.maxAge).toBe(ORDER_TRACK_MAX_AGE_SECONDS);
  });
});
