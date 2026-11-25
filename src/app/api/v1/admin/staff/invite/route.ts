import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { handleApiError } from "@/lib/api-problem";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { inviteStaffSchema } from "@/modules/auth/schemas";
import { createInvitation } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "staff.manage");
    const body = inviteStaffSchema.parse(await request.json());
    const invitation = await createInvitation({
      email: body.email,
      role: body.role,
      actor: user,
    });

    return NextResponse.json({
      data: {
        inviteUrl: `${env.APP_URL}/admin/accept-invite?token=${invitation.token}`,
        token: invitation.token,
        expiresAt: invitation.expiresAt,
      },
    });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/staff/invite");
  }
}
