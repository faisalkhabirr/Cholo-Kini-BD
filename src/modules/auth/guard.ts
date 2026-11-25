import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "./constants";
import { AuthError } from "./errors";
import { hasPermission, type Permission } from "./permissions";
import { getSessionUser, type PublicUser } from "./service";

export function getTokenFromRequest(request: NextRequest): string | null {
  return request.cookies.get(SESSION_COOKIE)?.value ?? null;
}

export async function requireRequestUser(
  request: NextRequest,
): Promise<{ user: PublicUser; token: string }> {
  const token = getTokenFromRequest(request);
  if (!token) {
    throw new AuthError("UNAUTHORIZED", 401, "Authentication required.");
  }

  const user = await getSessionUser(token);
  if (!user) {
    throw new AuthError("UNAUTHORIZED", 401, "Session expired or invalid.");
  }

  return { user, token };
}

export async function requireRequestPermission(
  request: NextRequest,
  permission: Permission,
): Promise<{ user: PublicUser; token: string }> {
  const session = await requireRequestUser(request);

  if (!hasPermission(session.user.role, permission)) {
    throw new AuthError("FORBIDDEN", 403, "You do not have permission for this action.");
  }

  return session;
}

export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) {
    return;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AuthError("FORBIDDEN", 403, "Invalid request origin.");
  }

  if (originHost !== host) {
    throw new AuthError("FORBIDDEN", 403, "Cross-origin request rejected.");
  }
}

export function getRequestMeta(request: NextRequest): {
  ip: string | null;
  userAgent: string | null;
} {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip");
  return {
    ip: ip || null,
    userAgent: request.headers.get("user-agent"),
  };
}
