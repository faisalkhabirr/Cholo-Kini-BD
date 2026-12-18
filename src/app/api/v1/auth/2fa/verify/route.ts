import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { rateLimit } from "@/lib/rate-limit";
import {
  assertSameOrigin,
  getRequestMeta,
  getTokenFromRequest,
} from "@/modules/auth/guard";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
} from "@/modules/auth/constants";
import { hashToken } from "@/modules/auth/crypto";
import { twoFactorVerifySchema } from "@/modules/auth/schemas";
import { verifyTwoFactor } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "auth-2fa-verify",
      limit: 20,
      windowMs: 60_000,
      instance: "/api/v1/auth/2fa/verify",
    });
    if (limited) return limited;

    assertSameOrigin(request);
    const token = getTokenFromRequest(request);
    if (!token) {
      return problem(
        401,
        "UNAUTHORIZED",
        "Authentication required",
        "No pending session was found.",
        "/api/v1/auth/2fa/verify",
      );
    }

    const tokenAttempt = rateLimit(`auth-2fa-token:${hashToken(token)}`, {
      limit: 5,
      windowMs: 15 * 60_000,
    });
    if (!tokenAttempt.ok) {
      const response = problem(
        429,
        "RATE_LIMITED",
        "Too many verification attempts",
        "Please wait before trying again.",
        "/api/v1/auth/2fa/verify",
      );
      response.headers.set("Retry-After", String(tokenAttempt.retryAfterSeconds));
      return response;
    }

    const body = twoFactorVerifySchema.parse(await request.json());
    const result = await verifyTwoFactor({
      token,
      code: body.code,
      meta: getRequestMeta(request),
    });

    if (!result) {
      return problem(
        401,
        "INVALID_2FA",
        "Invalid two-factor code",
        "The code is invalid or expired.",
        "/api/v1/auth/2fa/verify",
      );
    }

    const response = NextResponse.json({ data: { user: result.user } });
    response.cookies.set(
      SESSION_COOKIE,
      result.token,
      sessionCookieOptions(SESSION_TTL_SECONDS),
    );
    return response;
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/2fa/verify");
  }
}
