import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import {
  assertSameOrigin,
  getRequestMeta,
  requireRequestUser,
} from "@/modules/auth/guard";
import { changePasswordSchema } from "@/modules/auth/schemas";
import { changePassword } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "auth-change-password",
      limit: 10,
      windowMs: 15 * 60_000,
      instance: "/api/v1/auth/change-password",
    });
    if (limited) return limited;

    assertSameOrigin(request);
    const { user, token } = await requireRequestUser(request, {
      allowPasswordChange: true,
      allowTwoFactorSetup: true,
    });
    const body = changePasswordSchema.parse(await request.json());
    await changePassword({
      userId: user.id,
      currentToken: token,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      meta: getRequestMeta(request),
    });
    return NextResponse.json({ data: { ok: true } });
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/change-password");
  }
}
