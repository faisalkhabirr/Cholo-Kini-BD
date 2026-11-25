import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { bulkShipSchema } from "@/modules/delivery/schemas";
import { shipDeliveryOrders } from "@/modules/delivery/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "orders.fulfil");
    const input = bulkShipSchema.parse(await request.json());
    const result = await shipDeliveryOrders({
      ...input,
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
    return handleApiError(error, "/api/v1/admin/delivery/ship");
  }
}
