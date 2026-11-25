import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, problem } from "@/lib/api-problem";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request-meta";
import { getOrderConfirmation } from "@/modules/orders/service";

const accessKeySchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  const ip = getClientIp(request);
  const limit = rateLimit(`order-confirmation:${ip ?? "unknown"}`, {
    limit: 30,
    windowMs: 60_000,
  });
  if (!limit.ok) {
    const response = problem(
      429,
      "RATE_LIMITED",
      "Too many requests",
      "Please wait before trying again.",
      "/api/v1/orders",
    );
    response.headers.set("Retry-After", String(limit.retryAfterSeconds));
    return response;
  }

  const { orderNumber } = await context.params;

  try {
    const accessKey = accessKeySchema.parse(
      request.nextUrl.searchParams.get("key") ?? "",
    );
    const order = await getOrderConfirmation(orderNumber, accessKey);

    if (!order) {
      return problem(
        404,
        "ORDER_NOT_FOUND",
        "Order not found",
        "The order number or access key is invalid.",
        `/api/v1/orders/${orderNumber}`,
      );
    }

    return NextResponse.json(
      { data: order },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, `/api/v1/orders/${orderNumber}`);
  }
}
