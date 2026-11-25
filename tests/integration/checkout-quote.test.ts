import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCheckoutQuote } from "@/modules/checkout/service";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  : null;

const suffix = randomUUID().slice(0, 8);
const ids = {
  division: randomUUID(),
  district: randomUUID(),
  category: randomUUID(),
  product: randomUUID(),
  variant: randomUUID(),
  variantFree: randomUUID(),
  variantOut: randomUUID(),
};

const productSlug = `checkout-quote-${suffix}`;

async function seed() {
  await pool!.query(
    `insert into divisions (id, name, code) values ($1, $2, $3)`,
    [ids.division, `Checkout Division ${suffix}`, `CD-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district, ids.division, `Checkout District ${suffix}`, `CDI-${suffix}`],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 13000, 500000, true)`,
    [ids.district],
  );
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Checkout ${suffix}`, `checkout-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Checkout quote ${suffix}`, productSlug],
  );
  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, options, option_signature, price_minor, is_active, sort_order)
     values
       ($1, $2, $3, 'Standard', '{}'::jsonb, 'default', 100000, true, 0),
       ($4, $2, $5, 'Free-shipping', '{"tier":"free"}'::jsonb, 'tier=free', 600000, true, 1),
       ($6, $2, $7, 'Sold out', '{"tier":"out"}'::jsonb, 'tier=out', 200000, true, 2)`,
    [
      ids.variant,
      ids.product,
      `CHECKOUT-${suffix}`,
      ids.variantFree,
      `CHECKOUT-FREE-${suffix}`,
      ids.variantOut,
      `CHECKOUT-OUT-${suffix}`,
    ],
  );
  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved)
     values ($1, 10, 0), ($2, 10, 0), ($3, 0, 0)`,
    [ids.variant, ids.variantFree, ids.variantOut],
  );
}

async function cleanup() {
  await pool!.query(`delete from products where id = $1`, [ids.product]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from delivery_rates where district_id = $1`, [ids.district]);
  await pool!.query(`delete from districts where id = $1`, [ids.district]);
  await pool!.query(`delete from divisions where id = $1`, [ids.division]);
}

describe.skipIf(!runIntegration)("checkout quote", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("returns server-side line prices without a district", async () => {
    const quote = await getCheckoutQuote({
      items: [{ variantId: ids.variant, qty: 2 }],
    });

    expect(quote.subtotalMinor).toBe(200000);
    expect(quote.delivery).toBeNull();
    expect(quote.deliveryFeeMinor).toBeNull();
    expect(quote.totalMinor).toBeNull();
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({
      variantId: ids.variant,
      productSlug,
      unitPriceMinor: 100000,
      qty: 2,
      lineTotalMinor: 200000,
      inStock: true,
    });
    expect(quote.lines[0]).not.toHaveProperty("available");
    expect(quote.lines[0]).not.toHaveProperty("onHand");
    expect(quote.lines[0]).not.toHaveProperty("reserved");
  });

  it("adds the district fee and total", async () => {
    const quote = await getCheckoutQuote({
      items: [{ variantId: ids.variant, qty: 2 }],
      districtId: ids.district,
    });

    expect(quote.delivery).toEqual({
      districtId: ids.district,
      feeMinor: 13000,
      freeOverMinor: 500000,
    });
    expect(quote.deliveryFeeMinor).toBe(13000);
    expect(quote.totalMinor).toBe(213000);
  });

  it("waives delivery at the free-delivery threshold", async () => {
    const quote = await getCheckoutQuote({
      items: [{ variantId: ids.variantFree, qty: 1 }],
      districtId: ids.district,
    });

    expect(quote.subtotalMinor).toBe(600000);
    expect(quote.deliveryFeeMinor).toBe(0);
    expect(quote.totalMinor).toBe(600000);
  });

  it("reports stock as a boolean only", async () => {
    const quote = await getCheckoutQuote({
      items: [{ variantId: ids.variantOut, qty: 1 }],
      districtId: ids.district,
    });

    expect(quote.lines[0]?.inStock).toBe(false);
  });

  it("merges duplicate lines and rejects quantities above the cap", async () => {
    const merged = await getCheckoutQuote({
      items: [
        { variantId: ids.variant, qty: 2 },
        { variantId: ids.variant, qty: 3 },
      ],
    });
    expect(merged.lines).toHaveLength(1);
    expect(merged.lines[0]?.qty).toBe(5);

    await expect(
      getCheckoutQuote({
        items: [
          { variantId: ids.variant, qty: 3 },
          { variantId: ids.variant, qty: 3 },
        ],
      }),
    ).rejects.toMatchObject({ code: "CART_QTY_LIMIT", status: 400 });
  });

  it("rejects unavailable variants and unknown districts", async () => {
    await expect(
      getCheckoutQuote({ items: [{ variantId: randomUUID(), qty: 1 }] }),
    ).rejects.toMatchObject({ code: "CART_ITEM_UNAVAILABLE", status: 400 });

    await expect(
      getCheckoutQuote({
        items: [{ variantId: ids.variant, qty: 1 }],
        districtId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "DELIVERY_UNAVAILABLE", status: 400 });
  });

  it("rejects a product that is no longer active", async () => {
    await pool!.query(`update products set status = 'ARCHIVED' where id = $1`, [
      ids.product,
    ]);

    try {
      await expect(
        getCheckoutQuote({ items: [{ variantId: ids.variant, qty: 1 }] }),
      ).rejects.toMatchObject({ code: "CART_ITEM_UNAVAILABLE", status: 400 });
    } finally {
      await pool!.query(`update products set status = 'ACTIVE' where id = $1`, [
        ids.product,
      ]);
    }
  });
});
