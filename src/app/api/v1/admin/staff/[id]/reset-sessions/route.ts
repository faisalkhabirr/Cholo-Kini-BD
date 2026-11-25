import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { resetSessions } from "@/modules/auth/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "staff.manage");
    const { id } = await context.params;
    await resetSessions({ actor: user, targetId: id });
    return NextResponse.json({ data: { ok: true } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/staff/:id/reset-sessions");
  }
}
