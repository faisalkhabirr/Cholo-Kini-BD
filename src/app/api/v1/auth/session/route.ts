import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { getTokenFromRequest } from "@/modules/auth/guard";
import { getSessionUser } from "@/modules/auth/service";

export async function GET(request: NextRequest) {
  try {
    const token = getTokenFromRequest(request);
    if (!token) {
      return problem(
        401,
        "UNAUTHORIZED",
        "Authentication required",
        "No session cookie was provided.",
        "/api/v1/auth/session",
      );
    }

    const user = await getSessionUser(token);
    if (!user) {
      return problem(
        401,
        "UNAUTHORIZED",
        "Session expired",
        "The session is invalid or expired.",
        "/api/v1/auth/session",
      );
    }

    if (user.mustChangePassword) {
      return problem(
        403,
        "PASSWORD_CHANGE_REQUIRED",
        "Password change required",
        "Change your password before continuing.",
        "/api/v1/auth/session",
      );
    }

    return NextResponse.json({ data: { user } });
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/session");
  }
}
