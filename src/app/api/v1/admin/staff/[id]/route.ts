import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { updateStaffSchema } from "@/modules/auth/schemas";
import { updateStaff } from "@/modules/auth/service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "staff.manage");
    const { id } = await context.params;
    const body = updateStaffSchema.parse(await request.json());
    const updated = await updateStaff({
      actor: user,
      targetId: id,
      role: body.role,
      status: body.status,
    });
    return NextResponse.json({ data: { user: updated } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/staff/:id");
  }
}
