import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "@/modules/checkout/turnstile";

function response(success: boolean, status = 200) {
  return new Response(JSON.stringify({ success }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("verifyTurnstile", () => {
  it("fails closed when no secret is configured", async () => {
    const result = await verifyTurnstile({ token: "token", secret: "" });
    expect(result).toEqual({ ok: false, reason: "not_configured" });
  });

  it("accepts a successful Cloudflare response", async () => {
    const fetcherMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toContain("/turnstile/v0/siteverify");
        expect(init?.method).toBe("POST");
        return response(true);
      },
    );
    const result = await verifyTurnstile({
      token: "token",
      secret: "secret",
      ip: "203.0.113.10",
      fetcher: fetcherMock as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: true });
    expect(fetcherMock).toHaveBeenCalledOnce();
    const [, init] = fetcherMock.mock.calls[0]!;
    const body = init?.body as URLSearchParams;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("token");
    expect(body.get("remoteip")).toBe("203.0.113.10");
  });

  it("rejects an unsuccessful response", async () => {
    const fetcher = vi.fn(async () => response(false)) as unknown as typeof fetch;
    expect(
      await verifyTurnstile({ token: "token", secret: "secret", fetcher }),
    ).toEqual({ ok: false, reason: "failed" });
  });

  it("rejects HTTP errors and network failures", async () => {
    const httpError = vi.fn(async () => response(false, 500)) as unknown as typeof fetch;
    expect(
      await verifyTurnstile({ token: "token", secret: "secret", fetcher: httpError }),
    ).toEqual({ ok: false, reason: "failed" });

    const networkError = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(
      await verifyTurnstile({ token: "token", secret: "secret", fetcher: networkError }),
    ).toEqual({ ok: false, reason: "failed" });
  });
});
