import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import {
  getProductAvailability,
  getPublicProductBySlug,
  getPublicVariantAvailability,
  listActiveBanners,
  listBrands,
  listPublicCategories,
  listPublicProducts,
  searchSuggestions,
} from "@/modules/catalog/public";
import { publicProductQuerySchema } from "@/modules/catalog/schemas";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    })
  : null;

const suffix = randomUUID().slice(0, 8);
const ids = {
  category: randomUUID(),
  productA: randomUUID(),
  productB: randomUUID(),
  draft: randomUUID(),
  variantA1: randomUUID(),
  variantA2: randomUUID(),
  variantB: randomUUID(),
  variantDraft: randomUUID(),
  imageA: randomUUID(),
  banner: randomUUID(),
};

const categorySlug = `test-storefront-${suffix}`;
const brand = `Zyrone${suffix}`;
const productASlug = `zyrone-widget-${suffix}`;
const productBSlug = `zyrone-widget-pro-${suffix}`;

async function seed() {
  await pool!.query(
    `insert into categories (id, name, slug, is_active, sort_order)
     values ($1, $2, $3, true, 0)`,
    [ids.category, `Test Storefront ${suffix}`, categorySlug],
  );

  await pool!.query(
    `insert into products
       (id, category_id, name, slug, brand, short_description, description,
        status, is_featured, published_at)
     values
       ($1, $2, $3, $4, $5, 'First test widget', 'First test description',
        'ACTIVE', true, now()),
       ($6, $2, $7, $8, $5, 'Second test widget', 'Second test description',
        'ACTIVE', false, now()),
       ($9, $2, $10, $11, $5, 'Draft widget', 'Draft description',
        'DRAFT', false, null)`,
    [
      ids.productA,
      ids.category,
      `Zyrone Test Widget ${suffix}`,
      productASlug,
      brand,
      ids.productB,
      `Zyrone Test Widget Pro ${suffix}`,
      productBSlug,
      ids.draft,
      `Zyrone Draft Widget ${suffix}`,
      `zyrone-draft-${suffix}`,
    ],
  );

  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, options, option_signature, price_minor,
        is_active, sort_order)
     values
       ($1, $2, $3, 'Black', '{"color":"Black"}'::jsonb, 'color=Black', 10000, true, 0),
       ($4, $2, $5, 'White', '{"color":"White"}'::jsonb, 'color=White', 12000, true, 1),
       ($6, $7, $8, 'Default', '{}'::jsonb, 'default', 20000, true, 0),
       ($9, $10, $11, 'Default', '{}'::jsonb, 'default', 5000, true, 0)`,
    [
      ids.variantA1,
      ids.productA,
      `STOREFRONT-A1-${suffix}`,
      ids.variantA2,
      `STOREFRONT-A2-${suffix}`,
      ids.variantB,
      ids.productB,
      `STOREFRONT-B-${suffix}`,
      ids.variantDraft,
      ids.draft,
      `STOREFRONT-D-${suffix}`,
    ],
  );

  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved, low_stock_threshold)
     values
       ($1, 3, 0, 5),
       ($2, 0, 0, 5),
       ($3, 0, 0, 5),
       ($4, 10, 0, 5)`,
    [ids.variantA1, ids.variantA2, ids.variantB, ids.variantDraft],
  );

  await pool!.query(
    `insert into product_images
       (id, product_id, r2_key, base_url, alt, width, height, is_primary)
     values ($1, $2, $3, 'https://cdn.test', 'Test image', 1200, 1500, true)`,
    [
      ids.imageA,
      ids.productA,
      `products/${ids.productA}/${ids.imageA}/original.webp`,
    ],
  );

  await pool!.query(
    `insert into banners (id, title, subtitle, image_key, href, sort_order, is_active)
     values ($1, 'Test banner', 'Test subtitle', '', '/shop', 0, true)`,
    [ids.banner],
  );
}

async function cleanup() {
  await pool!.query(`delete from products where category_id = $1`, [ids.category]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from banners where id = $1`, [ids.banner]);
}

function baseQuery() {
  return publicProductQuerySchema.parse({ sort: "newest", page: 1, pageSize: 12 });
}

describe.skipIf(!runIntegration)("public storefront queries", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("lists active products, excludes drafts, and filters by category", async () => {
    const result = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
    });

    expect(result.total).toBe(2);
    expect(result.items.map((item) => item.slug).sort()).toEqual(
      [productASlug, productBSlug].sort(),
    );
    expect(result.items.find((item) => item.slug === productASlug)?.inStock).toBe(true);
    expect(result.items.find((item) => item.slug === productBSlug)?.inStock).toBe(false);
    expect(result.items.find((item) => item.slug === productASlug)?.imageUrl).toContain(
      "/400.webp",
    );

    const productA = result.items.find((item) => item.slug === productASlug);
    expect(
      productA?.variants.map((variant) => ({
        color: variant.color,
        inStock: variant.inStock,
      })),
    ).toEqual([
      { color: "Black", inStock: true },
      { color: "White", inStock: false },
    ]);
    for (const variant of productA?.variants ?? []) {
      expect(variant).not.toHaveProperty("available");
      expect(variant).not.toHaveProperty("onHand");
    }
  });

  it("filters by price, stock, brand, and search", async () => {
    const pricey = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      minPrice: 150,
    });
    expect(pricey.items.map((item) => item.slug)).toEqual([productBSlug]);

    const cheap = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      maxPrice: 150,
    });
    expect(cheap.items.map((item) => item.slug)).toEqual([productASlug]);

    const inStock = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      inStock: "true",
    });
    expect(inStock.items.map((item) => item.slug)).toEqual([productASlug]);

    const byBrand = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      brand,
    });
    expect(byBrand.total).toBe(2);

    const search = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      q: "Zyrone",
    });
    expect(search.total).toBe(2);
  });

  it("sorts by price and paginates", async () => {
    const sorted = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      sort: "price_asc",
      pageSize: 1,
      page: 1,
    });
    expect(sorted.items[0]?.slug).toBe(productASlug);
    expect(sorted.pageCount).toBe(2);

    const second = await listPublicProducts({
      ...baseQuery(),
      category: categorySlug,
      sort: "price_asc",
      pageSize: 1,
      page: 2,
    });
    expect(second.items[0]?.slug).toBe(productBSlug);
  });

  it("returns product detail with only boolean stock per variant", async () => {
    const product = await getPublicProductBySlug(productASlug);
    expect(product).not.toBeNull();
    expect(product?.variants).toHaveLength(2);
    expect(product?.inStock).toBe(true);
    expect(product?.variants[0]).toHaveProperty("inStock");
    expect(product?.variants[0]).not.toHaveProperty("available");
    expect(product?.images[0]?.url).toContain("/800.webp");
  });

  it("returns availability as booleans only", async () => {
    const availability = await getProductAvailability(productASlug);
    expect(availability?.variants).toHaveLength(2);
    for (const variant of availability!.variants) {
      expect(Object.keys(variant).sort()).toEqual(["id", "inStock"]);
    }
  });

  it("returns bulk variant availability as booleans only", async () => {
    const result = await getPublicVariantAvailability([
      ids.variantA1,
      ids.variantA2,
      ids.variantB,
      ids.variantDraft,
      randomUUID(),
    ]);
    expect(result.variants).toEqual([
      { variantId: ids.variantA1, inStock: true },
      { variantId: ids.variantA2, inStock: false },
      { variantId: ids.variantB, inStock: false },
      { variantId: ids.variantDraft, inStock: false },
      { variantId: expect.any(String), inStock: false },
    ]);
    for (const variant of result.variants) {
      expect(Object.keys(variant).sort()).toEqual(["inStock", "variantId"]);
    }
  });

  it("returns categories, brands, banners, and suggestions", async () => {
    const categories = await listPublicCategories();
    expect(categories.some((category) => category.slug === categorySlug)).toBe(true);

    const brands = await listBrands();
    expect(brands).toContain(brand);

    const banners = await listActiveBanners();
    expect(banners.some((banner) => banner.id === ids.banner)).toBe(true);

    const suggestions = await searchSuggestions("Zyrone");
    expect(suggestions.products.some((product) => product.slug === productASlug)).toBe(true);
  });
});
