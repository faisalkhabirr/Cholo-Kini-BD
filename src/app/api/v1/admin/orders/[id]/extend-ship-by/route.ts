import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { shipByExtensionSchema } from "@/modules/orders/schemas";
import { extendShipBy } from "@/modules/orders/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(
      request,
      "orders.extend_ship_by",
    );
    const body = shipByExtensionSchema.parse(await request.json());
    const result = await extendShipBy({
      orderId: id,
      reason: body.reason,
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
    return handleApiError(error, `/api/v1/admin/orders/${id}/extend-ship-by`);
  }
}
