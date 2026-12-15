import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { handleApiError, problem } from "@/lib/api-problem";
import {
  ORDER_TRACK_COOKIE,
  createOrderTrackingCookieValue,
  orderTrackingCookieOptions,
} from "@/lib/order-tracking";
import { normalizeBdPhone } from "@/lib/phone";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request-meta";

const bodySchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^(?:CK|TC)-\d{8}-\d{4}$/, "Enter a valid order number."),
  phone: z.string().trim().min(1, "Phone number is required.").max(20),
});

const IP_LIMIT = 10;
const IP_WINDOW_MS = 10 * 60 * 1000;
const ORDER_LIMIT = 5;
const ORDER_WINDOW_MS = 15 * 60 * 1000;

function tooMany(retryAfterSeconds: number) {
  const response = problem(
    429,
    "RATE_LIMITED",
    "Too many attempts",
    "Please wait before trying again.",
    "/api/v1/orders/track",
  );
  response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}

function samePhone(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

/**
 * Verifies order number + checkout phone. No order data is returned before the
 * check passes; on success a signed HttpOnly cookie unlocks /order/<number>.
 */
export async function POST(request: NextRequest) {
  const ipLimit = rateLimit(`order-track:ip:${getClientIp(request) ?? "unknown"}`, {
    limit: IP_LIMIT,
    windowMs: IP_WINDOW_MS,
  });
  if (!ipLimit.ok) return tooMany(ipLimit.retryAfterSeconds);

  try {
    const body: unknown = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return problem(
        400,
        "VALIDATION_ERROR",
        "Validation error",
        parsed.error.issues[0]?.message ?? "Check the order number and phone number.",
        "/api/v1/orders/track",
      );
    }

    const { orderNumber } = parsed.data;
    const orderLimit = rateLimit(`order-track:order:${orderNumber}`, {
      limit: ORDER_LIMIT,
      windowMs: ORDER_WINDOW_MS,
    });
    if (!orderLimit.ok) return tooMany(orderLimit.retryAfterSeconds);

    const supplied = normalizeBdPhone(parsed.data.phone);
    if (!supplied.ok) {
      return problem(
        400,
        "INVALID_PHONE",
        "Invalid phone number",
        supplied.error,
        "/api/v1/orders/track",
      );
    }

    const [row] = await db
      .select({ id: orders.id, customerPhone: orders.customerPhone })
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    let matched = false;
    if (row) {
      const stored = normalizeBdPhone(row.customerPhone);
      if (stored.ok) matched = samePhone(supplied.phone, stored.phone);
    }

    if (!row || !matched) {
      // Same generic answer whether the order is missing or the phone is wrong.
      return problem(
        404,
        "ORDER_NOT_FOUND",
        "Order not found",
        "Check the order number and the phone number used at checkout.",
        "/api/v1/orders/track",
      );
    }

    const response = NextResponse.json(
      { data: { orderNumber, redirectTo: `/order/${encodeURIComponent(orderNumber)}` } },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(
      ORDER_TRACK_COOKIE,
      createOrderTrackingCookieValue(orderNumber),
      orderTrackingCookieOptions(),
    );
    return response;
  } catch (error) {
    return handleApiError(error, "/api/v1/orders/track");
  }
}
