import "dotenv/config";
import { notInArray, sql } from "drizzle-orm";
import { db, pool } from "../src/db";
import {
  banners,
  categories,
  inventory,
  productVariants,
  products,
  stockLedger,
} from "../src/db/schema/index";

type CatalogueProduct = {
  name: string;
  slug: string;
  categorySlug: string;
  brand: string | null;
  priceMinor: number;
  featured: boolean;
  shortDescription: string;
  description: string;
};

const CATALOGUE_CATEGORIES = [
  {
    name: "Baby Care",
    slug: "baby-care",
    description: "Nail care and small helpers for little ones.",
    sortOrder: 0,
  },
  {
    name: "Grooming",
    slug: "grooming",
    description: "Shavers, trimmers and everyday personal care.",
    sortOrder: 1,
  },
  {
    name: "Kitchen",
    slug: "kitchen",
    description: "Useful tools for cooking and cleaning.",
    sortOrder: 2,
  },
  {
    name: "Home Care",
    slug: "home-care",
    description: "Practical helpers for the home.",
    sortOrder: 3,
  },
] as const;

const CATALOGUE_PRODUCTS: readonly CatalogueProduct[] = [
  {
    name: "Baby Nail Trimmer",
    slug: "baby-nail-trimmer",
    categorySlug: "baby-care",
    brand: null,
    priceMinor: 49900,
    featured: true,
    shortDescription: "A compact electric nail trimmer for small hands.",
    description:
      "A compact electric nail trimmer for babies and toddlers, with a filing head sized for small nails. Keep it out of reach of children when not in use.",
  },
  {
    name: "Enchen Mini Shaver",
    slug: "enchen-mini-shaver",
    categorySlug: "grooming",
    brand: "Enchen",
    priceMinor: 149900,
    featured: true,
    shortDescription: "A pocket-sized electric shaver for quick touch-ups.",
    description:
      "A compact electric shaver for quick touch-ups at home or on the go.",
  },
  {
    name: "Prestige Kettle",
    slug: "prestige-kettle",
    categorySlug: "kitchen",
    brand: "Prestige",
    priceMinor: 139900,
    featured: true,
    shortDescription: "An electric kettle for tea, coffee and kitchen tasks.",
    description:
      "A straightforward electric kettle for tea, coffee and everyday kitchen tasks.",
  },
  {
    name: "Kemei Trimmer",
    slug: "kemei-trimmer",
    categorySlug: "grooming",
    brand: "Kemei",
    priceMinor: 89900,
    featured: false,
    shortDescription: "A hair and beard trimmer for at-home touch-ups.",
    description:
      "A hair and beard trimmer for quick at-home touch-ups.",
  },
  {
    name: "Mosquito Bat",
    slug: "mosquito-bat",
    categorySlug: "home-care",
    brand: null,
    priceMinor: 63000,
    featured: true,
    shortDescription: "A handheld mosquito bat for indoor use.",
    description: "A handheld mosquito bat for indoor use.",
  },
  {
    name: "Kitchen Spray",
    slug: "kitchen-spray",
    categorySlug: "kitchen",
    brand: null,
    priceMinor: 35000,
    featured: false,
    shortDescription: "A kitchen spray for everyday cleaning tasks.",
    description: "A kitchen spray for everyday cleaning tasks.",
  },
  {
    name: "Electronic Pedicure Tool",
    slug: "electronic-pedicure-tool",
    categorySlug: "grooming",
    brand: null,
    priceMinor: 55000,
    featured: false,
    shortDescription: "An electric pedicure tool for at-home foot care.",
    description: "An electric pedicure tool for at-home foot care.",
  },
];

const SKUS: Record<string, string> = {
  "baby-nail-trimmer": "BNT-001",
  "enchen-mini-shaver": "ENC-SHAVER-001",
  "prestige-kettle": "PRESTIGE-KETTLE-001",
  "kemei-trimmer": "KEMEI-TRIM-001",
  "mosquito-bat": "MOSQ-BAT-001",
  "kitchen-spray": "KITCHEN-SPRAY-001",
  "electronic-pedicure-tool": "EPED-TOOL-001",
};

const OPENING_STOCK = 25;

const HOME_BANNERS: Array<{
  title: string;
  subtitle: string;
  imageKey: string;
  href: string;
  sortOrder: number;
  isActive: boolean;
}> = [
  {
    title: "Everyday essentials, delivered.",
    subtitle:
      "Cash on Delivery. Phone-confirmed orders. Baby care, grooming, kitchen and home.",
    imageKey: "",
    href: "/shop",
    sortOrder: 0,
    isActive: true,
  },
  {
    title: "Useful things for the everyday.",
    subtitle: "Seven practical pieces for daily routines.",
    imageKey: "",
    href: "/shop?sort=featured",
    sortOrder: 1,
    isActive: true,
  },
  {
    title: "Small tools, better routines.",
    subtitle: "Grooming, kitchen and home essentials.",
    imageKey: "",
    href: "/shop?sort=newest",
    sortOrder: 2,
    isActive: true,
  },
];

async function main() {
  const now = new Date();
  const categorySlugs = CATALOGUE_CATEGORIES.map((category) => category.slug);
  const productSlugs = CATALOGUE_PRODUCTS.map((product) => product.slug);

  await db.transaction(async (tx) => {
    // Keep the old demo/E2E products out of the public catalogue, but retain
    // their rows for order and audit history.
    await tx
      .update(products)
      .set({
        status: "ARCHIVED",
        isFeatured: false,
        updatedAt: now,
      })
      .where(notInArray(products.slug, productSlugs));

    await tx
      .update(categories)
      .set({ isActive: false, updatedAt: now })
      .where(notInArray(categories.slug, categorySlugs));

    const insertedCategories = await tx
      .insert(categories)
      .values(
        CATALOGUE_CATEGORIES.map((category) => ({
          name: category.name,
          slug: category.slug,
          description: category.description,
          seoTitle: category.name,
          seoDescription: category.description,
          sortOrder: category.sortOrder,
          isActive: true,
        })),
      )
      .onConflictDoUpdate({
        target: categories.slug,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          seoTitle: sql`excluded.seo_title`,
          seoDescription: sql`excluded.seo_description`,
          sortOrder: sql`excluded.sort_order`,
          isActive: true,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning({ id: categories.id, slug: categories.slug });

    const categoryBySlug = new Map(
      insertedCategories.map((row) => [row.slug, row.id]),
    );

    for (const [index, item] of CATALOGUE_PRODUCTS.entries()) {
      const categoryId = categoryBySlug.get(item.categorySlug);
      if (!categoryId) {
        throw new Error(`Missing category ${item.categorySlug}`);
      }

      const [product] = await tx
        .insert(products)
        .values({
          categoryId,
          name: item.name,
          slug: item.slug,
          brand: item.brand,
          shortDescription: item.shortDescription,
          description: item.description,
          seoTitle: item.name,
          seoDescription: item.shortDescription,
          status: "ACTIVE",
          isFeatured: item.featured,
          publishedAt: item.featured
            ? new Date(now.getTime() - 24 * 60 * 60 * 1000)
            : new Date(now.getTime() - index * 1000),
        })
        .onConflictDoUpdate({
          target: products.slug,
          set: {
            categoryId,
            name: item.name,
            brand: item.brand,
            shortDescription: item.shortDescription,
            description: item.description,
            seoTitle: item.name,
            seoDescription: item.shortDescription,
            status: "ACTIVE",
            isFeatured: item.featured,
            publishedAt: item.featured
              ? new Date(now.getTime() - 24 * 60 * 60 * 1000)
              : new Date(now.getTime() - index * 1000),
            deletedAt: null,
            updatedAt: now,
          },
        })
        .returning({ id: products.id });

      const sku = SKUS[item.slug];
      if (!sku) throw new Error(`Missing SKU for ${item.slug}`);

      const [variant] = await tx
        .insert(productVariants)
        .values({
          productId: product.id,
          sku,
          title: "Default",
          options: {},
          optionSignature: "default",
          priceMinor: item.priceMinor,
          compareAtPriceMinor: null,
          weightGrams: 0,
          isActive: true,
          sortOrder: 0,
        })
        .onConflictDoUpdate({
          target: productVariants.sku,
          set: {
            productId: product.id,
            title: "Default",
            priceMinor: item.priceMinor,
            compareAtPriceMinor: null,
            isActive: true,
            updatedAt: now,
          },
        })
        .returning({ id: productVariants.id });

      await tx
        .insert(inventory)
        .values({
          variantId: variant.id,
          onHand: OPENING_STOCK,
          reserved: 0,
          lowStockThreshold: 5,
        })
        .onConflictDoNothing();

      await tx
        .insert(stockLedger)
        .values({
          variantId: variant.id,
          type: "initial",
          qty: OPENING_STOCK,
          onHandDelta: OPENING_STOCK,
          reservedDelta: 0,
          reason: "Opening stock for current catalogue",
          idempotencyKey: `initial:${variant.id}`,
        })
        .onConflictDoNothing();
    }

    await tx.delete(banners);
    await tx.insert(banners).values(HOME_BANNERS);
  });

  console.log(
    `Current catalogue seeded: ${CATALOGUE_PRODUCTS.length} products, ${CATALOGUE_CATEGORIES.length} categories.`,
  );
  console.log("Previous catalogue products archived; previous categories deactivated.");
  console.log(`Opening stock set to ${OPENING_STOCK} per variant.`);
}

main()
  .catch((error: unknown) => {
    console.error(
      "Current catalogue seed failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
