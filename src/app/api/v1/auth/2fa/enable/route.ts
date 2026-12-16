import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import {
  assertSameOrigin,
  requireRequestUser,
} from "@/modules/auth/guard";
import { enableTwoFactorSchema } from "@/modules/auth/schemas";
import { enableTwoFactor } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestUser(request, { allowTwoFactorSetup: true });
    const body = enableTwoFactorSchema.parse(await request.json());
    const recoveryCodes = await enableTwoFactor({
      userId: user.id,
      code: body.code,
    });
    return NextResponse.json({ data: { recoveryCodes } });
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/2fa/enable");
  }
}
