import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import {
  adjustmentIdempotencySchema,
  stockAdjustmentSchema,
} from "@/modules/inventory/schemas";
import { adjustStock } from "@/modules/inventory/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ variantId: string }> },
) {
  const { variantId } = await context.params;

  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "inventory.view");
    const idempotencyKey = adjustmentIdempotencySchema.parse(
      request.headers.get("idempotency-key") ?? "",
    );
    const adjustment = stockAdjustmentSchema.parse(await request.json());
    const result = await adjustStock({
      variantId,
      adjustment,
      idempotencyKey,
      actor: user,
      meta: {
        ip: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return NextResponse.json(
      { data: result },
      {
        status: result.duplicate ? 200 : 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleApiError(
      error,
      `/api/v1/admin/inventory/${variantId}/adjustments`,
    );
  }
}
