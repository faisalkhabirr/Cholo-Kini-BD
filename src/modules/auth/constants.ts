export const SESSION_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-ck_session" : "ck_session";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const PENDING_2FA_TTL_SECONDS = 60 * 10;

export function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
