import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { orderNoteSchema } from "@/modules/orders/schemas";
import { addOrderNote } from "@/modules/orders/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "orders.notes");
    const body = orderNoteSchema.parse(await request.json());
    const note = await addOrderNote({
      orderId: id,
      note: body,
      actor: user,
      meta: {
        ip: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return NextResponse.json(
      { data: note },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, `/api/v1/admin/orders/${id}/notes`);
  }
}
