import type { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { SESSION_COOKIE } from "./constants";
import { AuthError } from "./errors";
import { hasPermission, type Permission } from "./permissions";
import { getSessionUser, type PublicUser } from "./service";

export function getTokenFromRequest(request: NextRequest): string | null {
  return request.cookies.get(SESSION_COOKIE)?.value ?? null;
}

export async function requireRequestUser(
  request: NextRequest,
  options: { allowPasswordChange?: boolean; allowTwoFactorSetup?: boolean } = {},
): Promise<{ user: PublicUser; token: string }> {
  const token = getTokenFromRequest(request);
  if (!token) {
    throw new AuthError("UNAUTHORIZED", 401, "Authentication required.");
  }

  const user = await getSessionUser(token);
  if (!user) {
    throw new AuthError("UNAUTHORIZED", 401, "Session expired or invalid.");
  }

  if (user.mustChangePassword && !options.allowPasswordChange) {
    throw new AuthError(
      "PASSWORD_CHANGE_REQUIRED",
      403,
      "Change your password before continuing.",
    );
  }

  if (!user.twoFactorEnabled && !options.allowTwoFactorSetup) {
    throw new AuthError(
      "TWO_FACTOR_SETUP_REQUIRED",
      403,
      "Set up two-factor authentication before continuing.",
    );
  }

  return { user, token };
}

export async function requireRequestPermission(
  request: NextRequest,
  permission: Permission,
): Promise<{ user: PublicUser; token: string }> {
  const ip = getRequestMeta(request).ip ?? "unknown";
  const limit = rateLimit(`admin:${ip}`, {
    limit: 300,
    windowMs: 60_000,
  });
  if (!limit.ok) {
    throw new AuthError(
      "RATE_LIMITED",
      429,
      "Too many admin requests. Please wait and try again.",
    );
  }

  const session = await requireRequestUser(request);

  if (!hasPermission(session.user.role, permission)) {
    throw new AuthError("FORBIDDEN", 403, "You do not have permission for this action.");
  }

  return session;
}

export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const secFetchSite = request.headers.get("sec-fetch-site");

  if (
    secFetchSite &&
    secFetchSite !== "same-origin" &&
    secFetchSite !== "none"
  ) {
    throw new AuthError("FORBIDDEN", 403, "Cross-origin request rejected.");
  }

  if (!origin) {
    if (secFetchSite) return;
    throw new AuthError(
      "CSRF_REQUIRED",
      403,
      "Origin or Sec-Fetch-Site header is required for this action.",
    );
  }

  if (!host) {
    throw new AuthError("FORBIDDEN", 403, "Invalid request origin.");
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
