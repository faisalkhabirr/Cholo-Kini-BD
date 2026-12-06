import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { orderDetailsUpdateSchema } from "@/modules/orders/schemas";
import {
  getOrderAdmin,
  updateOrderCustomerDetails,
} from "@/modules/orders/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  try {
    const { user } = await requireRequestPermission(request, "orders.view");
    const order = await getOrderAdmin(id, user);

    if (!order) {
      return problem(
        404,
        "ORDER_NOT_FOUND",
        "Order not found",
        "This order does not exist or is outside your access scope.",
        `/api/v1/admin/orders/${id}`,
      );
    }

    return NextResponse.json(
      { data: order },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, `/api/v1/admin/orders/${id}`);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(
      request,
      "orders.edit_customer",
    );
    const values = orderDetailsUpdateSchema.parse(await request.json());
    const result = await updateOrderCustomerDetails({
      orderId: id,
      values,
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
    return handleApiError(error, `/api/v1/admin/orders/${id}`);
  }
}
