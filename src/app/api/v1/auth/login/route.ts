import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { assertSameOrigin, getRequestMeta } from "@/modules/auth/guard";
import {
  PENDING_2FA_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
} from "@/modules/auth/constants";
import { loginSchema } from "@/modules/auth/schemas";
import { login } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "auth-login",
      limit: 10,
      windowMs: 15 * 60_000,
      instance: "/api/v1/auth/login",
    });
    if (limited) return limited;

    assertSameOrigin(request);
    const body = loginSchema.parse(await request.json());
    const result = await login({
      email: body.email,
      password: body.password,
      meta: getRequestMeta(request),
    });

    if (result.kind === "invalid") {
      return problem(
        401,
        "INVALID_CREDENTIALS",
        "Invalid credentials",
        "Email or password is incorrect.",
        "/api/v1/auth/login",
      );
    }

    if (result.kind === "locked") {
      return problem(
        429,
        "ACCOUNT_LOCKED",
        "Account temporarily locked",
        "Too many failed attempts. Try again in 15 minutes.",
        "/api/v1/auth/login",
      );
    }

    const response = NextResponse.json({
      data: {
        user: result.user,
        twoFactorRequired: result.kind === "two_factor_required",
      },
    });

    response.cookies.set(
      SESSION_COOKIE,
      result.token,
      sessionCookieOptions(
        result.kind === "two_factor_required"
          ? PENDING_2FA_TTL_SECONDS
          : SESSION_TTL_SECONDS,
      ),
    );

    return response;
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/login");
  }
}
