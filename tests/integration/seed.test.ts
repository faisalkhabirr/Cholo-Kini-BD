import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "pg";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    })
  : null;

describe.skipIf(!runIntegration)("seed data", () => {
  afterAll(async () => {
    await pool?.end();
  });

  it("contains the full administrative hierarchy", async () => {
    const result = await pool!.query<{
      divisions: number;
      districts: number;
      upazilas: number;
    }>(`
      select
        (select count(*)::int from divisions) as divisions,
        (select count(*)::int from districts) as districts,
        (select count(*)::int from upazilas) as upazilas
    `);

    expect(result.rows[0]).toEqual({
      divisions: 8,
      districts: 64,
      upazilas: 495,
    });
  });

  it("has a delivery rate for every district", async () => {
    const result = await pool!.query<{ count: number }>(
      `select count(*)::int as count from delivery_rates`,
    );

    expect(result.rows[0]?.count).toBe(64);
  });

  it("seeds the reservation TTL at 72 hours", async () => {
    const result = await pool!.query<{ value: number }>(
      `select value from settings where key = 'checkout.reservation_ttl_hours'`,
    );

    expect(result.rows[0]?.value).toBe(72);
  });

  it("seeds Dhaka delivery at ৳80", async () => {
    const result = await pool!.query<{ fee_minor: number }>(
      `select dr.fee_minor
       from delivery_rates dr
       join districts d on d.id = dr.district_id
       where d.name = 'Dhaka'
       limit 1`,
    );

    expect(result.rows[0]?.fee_minor).toBe(8000);
  });
});
