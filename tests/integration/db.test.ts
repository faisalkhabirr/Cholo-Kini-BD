import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    })
  : null;

describe.skipIf(!runIntegration)("PostgreSQL integration", () => {
  afterAll(async () => {
    await pool?.end();
  });

  it("executes SELECT 1", async () => {
    const result = await pool!.query<{ ok: number }>("select 1 as ok");

    expect(result.rows[0]).toEqual({ ok: 1 });
  });
});
