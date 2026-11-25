import "dotenv/config";
import { sql } from "drizzle-orm";
import { db, pool } from "./index";
import {
  banners,
  categories,
  deliveryRates,
  districts,
  divisions,
  inventory,
  productVariants,
  products,
  settings,
  stockLedger,
  upazilas,
} from "./schema/index";
import geoData from "./seed-data/geo.json";

const DEMO_CATEGORIES = [
  { name: "Chargers", slug: "chargers" },
  { name: "Cables", slug: "cables" },
  { name: "Audio", slug: "audio" },
  { name: "Power Banks", slug: "power-banks" },
  { name: "Phone Cases", slug: "phone-cases" },
  { name: "Smart Watches", slug: "smart-watches" },
  { name: "Car Accessories", slug: "car-accessories" },
  { name: "Desk Accessories", slug: "desk-accessories" },
];

const DEMO_PRODUCTS = [
  "Anker 20W USB-C Charger",
  "Anker 65W GaN Charger",
  "Baseus 30W Type-C Charger",
  "UGREEN 45W Dual-C Port Charger",
  "Anker PowerLine III USB-C Cable",
  "Baseus Braided Lightning Cable",
  "UGREEN HDMI 2.1 Cable",
  "Anker 3-in-1 Charging Cable",
  "Soundcore Life P2 Mini Earbuds",
  "Baseus Encok W04 Pro Earbuds",
  "Anker Soundcore Mini Speaker",
  "UGREEN HiTune T3 Earbuds",
  "Anker PowerCore 10,000mAh",
  "Baseus 20,000mAh 65W Power Bank",
  "UGREEN 15,000mAh Power Bank",
  "Anker 5,000mAh Magnetic Battery",
  "Baseus Clear Phone Case",
  "UGREEN Shockproof Phone Case",
  "Anker Magnetic Phone Ring",
  "Baseus Car Phone Holder",
];

async function upsertSettings() {
  const values = [
    { key: "store.name", value: "Cholo Kini BD", description: "Store display name" },
    { key: "store.phone", value: "", description: "Customer-facing phone number" },
    { key: "store.address", value: "", description: "Business address" },
    { key: "store.facebook_url", value: "", description: "Facebook page URL" },
    {
      key: "checkout.reservation_ttl_hours",
      value: 72,
      description: "Pending/contacted reservation TTL",
    },
    { key: "checkout.max_qty_per_line", value: 5, description: "Max quantity per cart line" },
    { key: "checkout.max_items_per_order", value: 20, description: "Max units per order" },
    { key: "inventory.low_stock_threshold", value: 5, description: "Admin low-stock alert" },
    {
      key: "delivery.free_over_minor",
      value: 500000,
      description: "Free delivery over ৳5,000 (poisha)",
    },
    {
      key: "delivery.default_fee_minor",
      value: 13000,
      description: "Default delivery fee (poisha)",
    },
    { key: "email.from_name", value: "Cholo Kini", description: "Transactional email sender" },
    { key: "email.from_address", value: "", description: "Verified Resend sender" },
    { key: "analytics.meta_pixel_id", value: "", description: "Meta Pixel ID" },
    { key: "analytics.ga4_id", value: "", description: "GA4 measurement ID" },
    {
      key: "features.online_payment",
      value: false,
      description: "Online payment feature flag",
    },
  ];

  for (const row of values) {
    await db
      .insert(settings)
      .values(row)
      .onConflictDoUpdate({
        target: settings.key,
        set: {
          value: row.value,
          description: row.description,
          updatedAt: sql`now()`,
        },
      });
  }
}

async function upsertGeo() {
  const divisionRows = geoData.divisions.map((row) => ({
    name: row.name,
    bnName: row.nameBn,
    code: row.id,
  }));

  const insertedDivisions = await db
    .insert(divisions)
    .values(divisionRows)
    .onConflictDoUpdate({
      target: divisions.code,
      set: { name: sql`excluded.name`, bnName: sql`excluded.bn_name` },
    })
    .returning({ id: divisions.id, code: divisions.code });

  const divisionByCode = new Map(insertedDivisions.map((row) => [row.code, row.id]));

  const districtRows = geoData.districts.map((row) => {
    const divisionId = divisionByCode.get(row.divisionId);
    if (!divisionId) {
      throw new Error(`Missing division for district ${row.name}`);
    }
    return {
      name: row.name,
      bnName: row.nameBn,
      code: row.id,
      divisionId,
    };
  });

  const insertedDistricts = await db
    .insert(districts)
    .values(districtRows)
    .onConflictDoUpdate({
      target: districts.code,
      set: {
        name: sql`excluded.name`,
        bnName: sql`excluded.bn_name`,
        divisionId: sql`excluded.division_id`,
      },
    })
    .returning({ id: districts.id, code: districts.code, name: districts.name });

  const districtByCode = new Map(insertedDistricts.map((row) => [row.code, row.id]));

  const upazilaRows = geoData.upazilas.map((row) => {
    const districtId = districtByCode.get(row.districtId);
    if (!districtId) {
      throw new Error(`Missing district for upazila ${row.name}`);
    }
    return {
      name: row.name,
      bnName: row.nameBn,
      code: row.id,
      districtId,
    };
  });

  await db
    .insert(upazilas)
    .values(upazilaRows)
    .onConflictDoUpdate({
      target: upazilas.code,
      set: {
        name: sql`excluded.name`,
        bnName: sql`excluded.bn_name`,
        districtId: sql`excluded.district_id`,
      },
    });

  const dhakaDistrictId = insertedDistricts.find((row) => row.name === "Dhaka")?.id;
  if (!dhakaDistrictId) {
    throw new Error("Dhaka district missing from seed data");
  }

  for (const district of insertedDistricts) {
    const isDhaka = district.id === dhakaDistrictId;
    await db
      .insert(deliveryRates)
      .values({
        districtId: district.id,
        feeMinor: isDhaka ? 8000 : 13000,
        freeOverMinor: 500000,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: deliveryRates.districtId,
        set: {
          feeMinor: isDhaka ? 8000 : 13000,
          freeOverMinor: 500000,
          isActive: true,
          updatedAt: sql`now()`,
        },
      });
  }

  return { insertedDistricts };
}

async function seedDemoCatalogue() {
  const [existingBanner] = await db.select({ id: banners.id }).from(banners).limit(1);
  if (!existingBanner) {
    await db.insert(banners).values([
      {
        title: "Imported accessories, delivered.",
        subtitle: "Cash on Delivery. Phone-confirmed orders. Carefully chosen everyday gear.",
        imageKey: "",
        href: "/shop",
        sortOrder: 0,
        isActive: true,
      },
      {
        title: "Everyday carry, upgraded.",
        subtitle: "Chargers, cables, audio, power banks, and desk essentials.",
        imageKey: "",
        href: "/shop?sort=featured",
        sortOrder: 1,
        isActive: true,
      },
    ]);
  }

  const insertedCategories = await db
    .insert(categories)
    .values(
      DEMO_CATEGORIES.map((category, index) => ({
        name: category.name,
        slug: category.slug,
        sortOrder: index,
        isActive: true,
      })),
    )
    .onConflictDoUpdate({
      target: categories.slug,
      set: { name: sql`excluded.name`, sortOrder: sql`excluded.sort_order` },
    })
    .returning({ id: categories.id, slug: categories.slug });

  const categoryBySlug = new Map(insertedCategories.map((row) => [row.slug, row.id]));

  for (const [index, name] of DEMO_PRODUCTS.entries()) {
    const category = DEMO_CATEGORIES[index % DEMO_CATEGORIES.length];
    const categoryId = categoryBySlug.get(category.slug);
    if (!categoryId) {
      throw new Error(`Missing category ${category.slug}`);
    }

    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const [product] = await db
      .insert(products)
      .values({
        categoryId,
        name,
        slug,
        brand: name.split(" ")[0],
        shortDescription: `${name} — demo catalogue item.`,
        description: `<p>${name} demo product. Replace with real content in WP4.</p>`,
        status: "ACTIVE",
        isFeatured: index < 4,
        publishedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: products.slug,
        set: {
          name: sql`excluded.name`,
          categoryId: sql`excluded.category_id`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: products.id });

    const priceMinor = 49900 + index * 25000;
    const [variant] = await db
      .insert(productVariants)
      .values({
        productId: product.id,
        sku: `DEMO-${String(index + 1).padStart(3, "0")}`,
        title: "Default",
        options: {},
        optionSignature: "default",
        priceMinor,
        compareAtPriceMinor: priceMinor + 20000,
        weightGrams: 250,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: productVariants.sku,
        set: {
          productId: sql`excluded.product_id`,
          priceMinor: sql`excluded.price_minor`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ id: productVariants.id });

    const initialOnHand = 25 + index;

    await db
      .insert(inventory)
      .values({
        variantId: variant.id,
        onHand: initialOnHand,
        reserved: 0,
        lowStockThreshold: 5,
      })
      .onConflictDoNothing();

    await db
      .insert(stockLedger)
      .values({
        variantId: variant.id,
        type: "initial",
        qty: initialOnHand,
        onHandDelta: initialOnHand,
        reservedDelta: 0,
        reason: "Demo opening stock",
        idempotencyKey: `initial:${variant.id}`,
      })
      .onConflictDoNothing();
  }
}

async function main() {
  await upsertSettings();
  const { insertedDistricts } = await upsertGeo();

  if (process.env.SEED_DEMO === "1") {
    await seedDemoCatalogue();
  }

  const counts = await db.execute<{
    divisions: number;
    districts: number;
    upazilas: number;
  }>(sql`
    select
      (select count(*)::int from divisions) as divisions,
      (select count(*)::int from districts) as districts,
      (select count(*)::int from upazilas) as upazilas
  `);

  console.log("Seed complete:", counts.rows[0]);
  console.log("Districts with delivery rates:", insertedDistricts.length);
  console.log("Demo catalogue:", process.env.SEED_DEMO === "1" ? "seeded" : "skipped");
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
