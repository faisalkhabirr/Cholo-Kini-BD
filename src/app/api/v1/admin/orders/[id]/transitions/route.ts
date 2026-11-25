import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { orderTransitionSchema } from "@/modules/orders/schemas";
import { transitionOrder } from "@/modules/orders/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "orders.view");
    const body = orderTransitionSchema.parse(await request.json());
    const result = await transitionOrder({
      ...body,
      orderId: id,
      actor: user,
      meta: {
        ip: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return NextResponse.json(
      { data: result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, `/api/v1/admin/orders/${id}/transitions`);
  }
}
