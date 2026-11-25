import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import {
  assertSameOrigin,
  getRequestMeta,
  getTokenFromRequest,
} from "@/modules/auth/guard";
import { SESSION_COOKIE, sessionCookieOptions } from "@/modules/auth/constants";
import { logout } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const token = getTokenFromRequest(request);
    if (token) {
      await logout(token, getRequestMeta(request));
    }

    const response = NextResponse.json({ data: { ok: true } });
    response.cookies.set(SESSION_COOKIE, "", {
      ...sessionCookieOptions(0),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/logout");
  }
}
