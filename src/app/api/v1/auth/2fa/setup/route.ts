import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import {
  assertSameOrigin,
  requireRequestUser,
} from "@/modules/auth/guard";
import { setupTwoFactor } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "auth-2fa-setup",
      limit: 30,
      windowMs: 5 * 60_000,
      instance: "/api/v1/auth/2fa/setup",
    });
    if (limited) return limited;

    assertSameOrigin(request);
    const { user } = await requireRequestUser(request, { allowTwoFactorSetup: true });
    const result = await setupTwoFactor(user.id);
    return NextResponse.json({ data: result });
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/2fa/setup");
  }
}
