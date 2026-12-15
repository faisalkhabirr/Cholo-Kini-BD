import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, problem } from "@/lib/api-problem";
import { normalizeBdPhone } from "@/lib/phone";
import {
  ORDER_TRACK_COOKIE,
  createOrderTrackingCookieValue,
  orderTrackingCookieOptions,
} from "@/lib/order-tracking";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import { checkoutOrderSchema } from "@/modules/checkout/schemas";
import { createOrder } from "@/modules/checkout/service";
import { verifyTurnstile } from "@/modules/checkout/turnstile";

const idempotencyKeySchema = z.string().uuid("Idempotency-Key must be a UUID.");

const IP_BURST_LIMIT = 2;
const IP_BURST_WINDOW_MS = 60 * 1000;
const IP_HOURLY_LIMIT = 5;
const IP_HOURLY_WINDOW_MS = 60 * 60 * 1000;
const PHONE_HOURLY_LIMIT = 3;
const PHONE_HOURLY_WINDOW_MS = 60 * 60 * 1000;

function rateLimited(retryAfterSeconds: number) {
  const response = problem(
    429,
    "RATE_LIMITED",
    "Too many checkout attempts",
    "Please wait a few minutes before trying again.",
    "/api/v1/checkout/order",
  );
  response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const userAgent = getUserAgent(request);
  const clientKey = ip ?? "unknown";

  const burst = rateLimit(`checkout-order:burst:${clientKey}`, {
    limit: IP_BURST_LIMIT,
    windowMs: IP_BURST_WINDOW_MS,
  });
  if (!burst.ok) {
    return rateLimited(burst.retryAfterSeconds);
  }

  const hourly = rateLimit(`checkout-order:hour:${clientKey}`, {
    limit: IP_HOURLY_LIMIT,
    windowMs: IP_HOURLY_WINDOW_MS,
  });
  if (!hourly.ok) {
    return rateLimited(hourly.retryAfterSeconds);
  }

  try {
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("application/json")) {
      return problem(
        415,
        "UNSUPPORTED_MEDIA_TYPE",
        "Unsupported media type",
        "Send the checkout request as application/json.",
        "/api/v1/checkout/order",
      );
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > 1024 * 1024) {
      return problem(
        413,
        "PAYLOAD_TOO_LARGE",
        "Payload too large",
        "The checkout request is too large.",
        "/api/v1/checkout/order",
      );
    }

    const idempotencyKey = idempotencyKeySchema.parse(
      request.headers.get("idempotency-key") ?? "",
    );
    const body: unknown = await request.json().catch(() => null);
    const parsed = checkoutOrderSchema.parse(body);

    const normalizedPhone = normalizeBdPhone(parsed.customer.phone);
    if (normalizedPhone.ok) {
      const phoneLimit = rateLimit(
        `checkout-order:phone:${normalizedPhone.phone}`,
        {
          limit: PHONE_HOURLY_LIMIT,
          windowMs: PHONE_HOURLY_WINDOW_MS,
        },
      );
      if (!phoneLimit.ok) {
        return rateLimited(phoneLimit.retryAfterSeconds);
      }
    }

    const turnstile = await verifyTurnstile({
      token: parsed.turnstileToken,
      ip,
    });

    if (!turnstile.ok) {
      if (turnstile.reason === "not_configured") {
        return problem(
          503,
          "TURNSTILE_NOT_CONFIGURED",
          "Checkout unavailable",
          "Bot protection is not configured. Ordering is temporarily unavailable.",
          "/api/v1/checkout/order",
        );
      }

      return problem(
        400,
        "TURNSTILE_FAILED",
        "Bot check failed",
        "The bot check failed or expired. Refresh the page and try again.",
        "/api/v1/checkout/order",
      );
    }

    const result = await createOrder({
      ...parsed,
      idempotencyKey,
      meta: { ip, userAgent },
    });

    const { created, ...order } = result;

    const response = NextResponse.json(
      {
        data: { ...order, redirectTo: `/order/${encodeURIComponent(order.orderNumber)}` },
        meta: { created },
      },
      {
        status: created ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
    // Signed HttpOnly cookie replaces the access key in the redirect URL.
    response.cookies.set(
      ORDER_TRACK_COOKIE,
      createOrderTrackingCookieValue(order.orderNumber),
      orderTrackingCookieOptions(),
    );
    return response;
  } catch (error) {
    return handleApiError(error, "/api/v1/checkout/order");
  }
}
