import { beforeEach, describe, expect, it, vi } from "vitest";

const { execute } = vi.hoisted(() => ({
  execute: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: { execute },
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    execute.mockReset();
  });

  it("returns 200 when the database responds", async () => {
    execute.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      status: "ok",
      db: "ok",
    });
  });

  it("reports whether Sentry is configured", async () => {
    execute.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });
    vi.stubEnv("SENTRY_DSN", "https://public@example.com/1");

    const response = await GET();

    await expect(response.json()).resolves.toMatchObject({
      sentry: "configured",
    });
    vi.unstubAllEnvs();
  });

  it("returns 503 when the database fails", async () => {
    execute.mockRejectedValueOnce(new Error("database unavailable"));

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      status: "error",
      db: "error",
    });
  });
});
