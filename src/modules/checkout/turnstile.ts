import { env } from "@/lib/env";

export type TurnstileResult =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "failed" };

export type TurnstileVerifyOptions = {
  token: string;
  ip?: string | null;
  secret?: string;
  fetcher?: typeof fetch;
};

/**
 * Server-side verification for Cloudflare Turnstile. Fails closed: a missing
 * secret or a network/API failure never allows an order.
 */
export async function verifyTurnstile(
  options: TurnstileVerifyOptions,
): Promise<TurnstileResult> {
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.TURNSTILE_TEST_BYPASS === "1" &&
    options.token === "e2e-test-token"
  ) {
    return { ok: true };
  }

  const secret = options.secret ?? env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { ok: false, reason: "not_configured" };
  }

  const body = new URLSearchParams({
    secret,
    response: options.token,
  });
  if (options.ip) body.set("remoteip", options.ip);

  try {
    const response = await (options.fetcher ?? fetch)(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body,
        cache: "no-store",
      },
    );
    if (!response.ok) {
      return { ok: false, reason: "failed" };
    }

    const result = (await response.json()) as { success?: boolean };
    return result.success === true ? { ok: true } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
