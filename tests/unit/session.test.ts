import { describe, expect, it } from "vitest";
import {
  PENDING_2FA_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_IDLE_TIMEOUT_SECONDS,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
} from "@/modules/auth/constants";

describe("session cookie", () => {
  it("uses a non-production cookie name in tests", () => {
    expect(SESSION_COOKIE).toBe("tc_session");
  });

  it("uses safe cookie flags", () => {
    const options = sessionCookieOptions(SESSION_TTL_SECONDS);
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
    expect(options.maxAge).toBe(SESSION_TTL_SECONDS);
    expect(PENDING_2FA_TTL_SECONDS).toBeLessThan(SESSION_TTL_SECONDS);
    expect(SESSION_IDLE_TIMEOUT_SECONDS).toBe(12 * 60 * 60);
    expect(SESSION_IDLE_TIMEOUT_SECONDS).toBeLessThan(SESSION_TTL_SECONDS);
  });
});
