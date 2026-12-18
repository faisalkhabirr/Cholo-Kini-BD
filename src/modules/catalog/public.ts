import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  banners,
  categories,
  inventory,
  productImages,
  products,
  productVariants,
} from "@/db/schema/index";
import { imageVariantUrl } from "@/modules/media/image-paths";
import type { z } from "zod";
import type { publicProductQuerySchema } from "./schemas";

export type PublicProductQuery = z.infer<typeof publicProductQuerySchema>;

export type PublicProductSummary = {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  categoryName: string;
  categorySlug: string;
  minPriceMinor: number;
  maxPriceMinor: number;
  inStock: boolean;
  isFeatured: boolean;
  imageUrl: string | null;
  imageAlt: string | null;
  variantCount: number;
  /** Minimal public variant data for quick add; never includes stock counts. */
  variants: Array<{
    id: string;
    sku: string;
    title: string;
    color: string | null;
    priceMinor: number;
    inStock: boolean;
  }>;
  /** Set only when the product has exactly one active variant. */
  quickAdd: {
    variantId: string;
    sku: string;
    variantTitle: string;
    priceMinor: number;
  } | null;
};

export type PublicProductDetail = {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  shortDescription: string | null;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  categoryName: string;
  categorySlug: string;
  isFeatured: boolean;
  minPriceMinor: number;
  maxPriceMinor: number;
  inStock: boolean;
  images: Array<{
    id: string;
    url: string;
    thumbUrl: string;
    zoomUrl: string;
    alt: string;
    width: number;
    height: number;
    variantId: string | null;
  }>;
  variants: Array<{
    id: string;
    sku: string;
    title: string;
    options: Record<string, string>;
    priceMinor: number;
    compareAtPriceMinor: number | null;
    inStock: boolean;
  }>;
};

function imageUrl(baseUrl: string, r2Key: string, size: 400 | 800 | 1600 | 2400) {
  return imageVariantUrl(baseUrl, r2Key, size, "webp");
}

function addPriceConditions(conditions: ReturnType<typeof sql>[] , query: PublicProductQuery) {
  if (query.minPrice !== undefined) {
    conditions.push(
      sql`exists (
        select 1 from product_variants pv
        where pv.product_id = ${products.id}
          and pv.is_active
          and pv.price_minor >= ${query.minPrice * 100}
      )`,
    );
  }

  if (query.maxPrice !== undefined) {
    conditions.push(
      sql`exists (
        select 1 from product_variants pv
        where pv.product_id = ${products.id}
          and pv.is_active
          and pv.price_minor <= ${query.maxPrice * 100}
      )`,
    );
  }

  if (query.inStock === "true") {
    conditions.push(
      sql`exists (
        select 1
        from product_variants pv
        join inventory inv on inv.variant_id = pv.id
        where pv.product_id = ${products.id}
          and pv.is_active
          and inv.available > 0
      )`,
    );
  }
}

export async function listPublicProducts(query: PublicProductQuery): Promise<{
  items: PublicProductSummary[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}> {
  const conditions = [
    eq(products.status, "ACTIVE"),
    isNull(products.deletedAt),
    eq(productVariants.isActive, true),
  ];

  if (query.category) {
    conditions.push(eq(categories.slug, query.category));
  }
  if (query.brand) {
    conditions.push(eq(products.brand, query.brand));
  }
  if (query.q) {
    const term = `%${query.q}%`;
    const search = or(
      sql`${products.searchVector} @@ websearch_to_tsquery('simple', ${query.q})`,
      ilike(products.name, term),
      ilike(products.brand, term),
      sql`similarity(${products.name}, ${query.q}) > 0.15`,
    );
    if (search) {
      conditions.push(search);
    }
  }
  addPriceConditions(conditions, query);

  const orderBy =
    query.sort === "price_asc"
      ? sql`min(${productVariants.priceMinor}) ASC, ${products.createdAt} DESC`
      : query.sort === "price_desc"
        ? sql`min(${productVariants.priceMinor}) DESC, ${products.createdAt} DESC`
        : query.sort === "featured"
          ? sql`${products.isFeatured} DESC, ${products.publishedAt} DESC NULLS LAST`
          : sql`${products.publishedAt} DESC NULLS LAST, ${products.createdAt} DESC`;

  const [countRow] = await db
    .select({ count: sql<number>`count(distinct ${products.id})::int` })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(
      productVariants,
      and(eq(productVariants.productId, products.id), eq(productVariants.isActive, true)),
    )
    .where(and(...conditions));

  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      brand: products.brand,
      categoryName: categories.name,
      categorySlug: categories.slug,
      minPriceMinor: sql<number>`min(${productVariants.priceMinor})`,
      maxPriceMinor: sql<number>`max(${productVariants.priceMinor})`,
      inStock: sql<boolean>`bool_or(coalesce(${inventory.available}, 0) > 0)`,
      variantCount: sql<number>`count(${productVariants.id})::int`,
      variantId: sql<string>`min(${productVariants.id}::text)`,
      variantSku: sql<string>`min(${productVariants.sku})`,
      variantTitle: sql<string>`min(${productVariants.title})`,
      variantPriceMinor: sql<number>`min(${productVariants.priceMinor})`,
      isFeatured: products.isFeatured,
      imageBaseUrl: productImages.baseUrl,
      imageR2Key: productImages.r2Key,
      imageAlt: productImages.alt,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .innerJoin(
      productVariants,
      and(eq(productVariants.productId, products.id), eq(productVariants.isActive, true)),
    )
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .leftJoin(
      productImages,
      and(eq(productImages.productId, products.id), eq(productImages.isPrimary, true)),
    )
    .where(and(...conditions))
    .groupBy(
      products.id,
      categories.name,
      categories.slug,
      productImages.baseUrl,
      productImages.r2Key,
      productImages.alt,
    )
    .orderBy(orderBy)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);

  const productIds = rows.map((row) => row.id);
  const variantRows =
    productIds.length === 0
      ? []
      : await db
          .select({
            productId: productVariants.productId,
            id: productVariants.id,
            sku: productVariants.sku,
            title: productVariants.title,
            options: productVariants.options,
            priceMinor: productVariants.priceMinor,
            available: inventory.available,
          })
          .from(productVariants)
          .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
          .where(
            and(
              inArray(productVariants.productId, productIds),
              eq(productVariants.isActive, true),
            ),
          )
          .orderBy(
            asc(productVariants.sortOrder),
            asc(productVariants.title),
          );

  const variantsByProduct = new Map<
    string,
    PublicProductSummary["variants"]
  >();
  for (const variant of variantRows) {
    const rawColor = variant.options?.color;
    const color = typeof rawColor === "string" ? rawColor.trim() || null : null;
    const list = variantsByProduct.get(variant.productId) ?? [];
    list.push({
      id: variant.id,
      sku: variant.sku,
      title: variant.title,
      color,
      priceMinor: variant.priceMinor,
      inStock: (variant.available ?? 0) > 0,
    });
    variantsByProduct.set(variant.productId, list);
  }

  const total = Number(countRow?.count ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / query.pageSize));

  return {
    items: rows.map((row) => {
      const variantCount = Number(row.variantCount);
      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        brand: row.brand,
        categoryName: row.categoryName,
        categorySlug: row.categorySlug,
        minPriceMinor: Number(row.minPriceMinor),
        maxPriceMinor: Number(row.maxPriceMinor),
        inStock: Boolean(row.inStock),
        isFeatured: row.isFeatured,
        imageUrl: row.imageBaseUrl && row.imageR2Key
          ? imageUrl(row.imageBaseUrl, row.imageR2Key, 400)
          : null,
        imageAlt: row.imageAlt,
        variantCount,
        variants: variantsByProduct.get(row.id) ?? [],
        quickAdd:
          variantCount === 1
            ? {
                variantId: row.variantId,
                sku: row.variantSku,
                variantTitle: row.variantTitle,
                priceMinor: Number(row.variantPriceMinor),
              }
            : null,
      };
    }),
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount,
  };
}

export async function listPublicCategories() {
  return db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      imageKey: categories.imageKey,
    })
    .from(categories)
    .where(and(eq(categories.isActive, true), isNull(categories.deletedAt)))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function listBrands(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ brand: products.brand })
    .from(products)
    .where(
      and(
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
        isNotNull(products.brand),
      ),
    )
    .orderBy(asc(products.brand));

  return rows.map((row) => row.brand).filter((brand): brand is string => Boolean(brand));
}

export async function listActiveBanners() {
  const now = new Date();
  return db
    .select({
      id: banners.id,
      title: banners.title,
      subtitle: banners.subtitle,
      imageKey: banners.imageKey,
      mobileImageKey: banners.mobileImageKey,
      href: banners.href,
    })
    .from(banners)
    .where(
      and(
        eq(banners.isActive, true),
        or(isNull(banners.startsAt), sql`${banners.startsAt} <= ${now}`),
        or(isNull(banners.endsAt), sql`${banners.endsAt} >= ${now}`),
      ),
    )
    .orderBy(asc(banners.sortOrder), asc(banners.createdAt))
    .limit(3);
}

export async function getPublicProductBySlug(
  slug: string,
): Promise<PublicProductDetail | null> {
  const [product] = await db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      brand: products.brand,
      shortDescription: products.shortDescription,
      description: products.description,
      seoTitle: products.seoTitle,
      seoDescription: products.seoDescription,
      categoryName: categories.name,
      categorySlug: categories.slug,
      isFeatured: products.isFeatured,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .where(
      and(
        eq(products.slug, slug),
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
      ),
    )
    .limit(1);

  if (!product) {
    return null;
  }

  const variants = await db
    .select({
      id: productVariants.id,
      sku: productVariants.sku,
      title: productVariants.title,
      options: productVariants.options,
      priceMinor: productVariants.priceMinor,
      compareAtPriceMinor: productVariants.compareAtPriceMinor,
      available: inventory.available,
    })
    .from(productVariants)
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .where(
      and(
        eq(productVariants.productId, product.id),
        eq(productVariants.isActive, true),
      ),
    )
    .orderBy(asc(productVariants.sortOrder), asc(productVariants.title));

  if (variants.length === 0) {
    return null;
  }

  const images = await db
    .select()
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(asc(productImages.sortOrder), asc(productImages.createdAt));

  const prices = variants.map((variant) => variant.priceMinor);

  return {
    ...product,
    minPriceMinor: Math.min(...prices),
    maxPriceMinor: Math.max(...prices),
    inStock: variants.some((variant) => (variant.available ?? 0) > 0),
    images: images.map((image) => ({
      id: image.id,
      url: imageUrl(image.baseUrl, image.r2Key, 800),
      thumbUrl: imageUrl(image.baseUrl, image.r2Key, 400),
      zoomUrl: imageUrl(image.baseUrl, image.r2Key, 2400),
      alt: image.alt,
      width: image.width,
      height: image.height,
      variantId: image.variantId,
    })),
    variants: variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      title: variant.title,
      options: variant.options,
      priceMinor: variant.priceMinor,
      compareAtPriceMinor: variant.compareAtPriceMinor,
      inStock: (variant.available ?? 0) > 0,
    })),
  };
}

export async function getProductAvailability(slug: string) {
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.slug, slug),
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
      ),
    )
    .limit(1);

  if (!product) {
    return null;
  }

  const variants = await db
    .select({
      id: productVariants.id,
      available: inventory.available,
    })
    .from(productVariants)
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .where(
      and(
        eq(productVariants.productId, product.id),
        eq(productVariants.isActive, true),
      ),
    )
    .orderBy(asc(productVariants.sortOrder));

  return {
    variants: variants.map((variant) => ({
      id: variant.id,
      inStock: (variant.available ?? 0) > 0,
    })),
  };
}

export type PublicCheckoutVariant = {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantTitle: string;
  sku: string;
  unitPriceMinor: number;
  inStock: boolean;
};

/**
 * Bulk variant lookup for the checkout quote. Returns only an in-stock boolean;
 * never on_hand, reserved, or available.
 */
export async function getPublicCheckoutVariants(
  variantIds: string[],
): Promise<PublicCheckoutVariant[]> {
  if (variantIds.length === 0) return [];

  const rows = await db
    .select({
      variantId: productVariants.id,
      productId: products.id,
      productSlug: products.slug,
      productName: products.name,
      variantTitle: productVariants.title,
      sku: productVariants.sku,
      unitPriceMinor: productVariants.priceMinor,
      available: inventory.available,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .where(
      and(
        inArray(productVariants.id, variantIds),
        eq(productVariants.isActive, true),
        eq(products.status, "ACTIVE"),
        isNull(products.deletedAt),
      ),
    );

  return rows.map((row) => ({
    variantId: row.variantId,
    productId: row.productId,
    productSlug: row.productSlug,
    productName: row.productName,
    variantTitle: row.variantTitle,
    sku: row.sku,
    unitPriceMinor: row.unitPriceMinor,
    inStock: (row.available ?? 0) > 0,
  }));
}

export async function getPublicVariantAvailability(
  variantIds: string[],
): Promise<{ variants: Array<{ variantId: string; inStock: boolean }> }> {
  const uniqueIds = [...new Set(variantIds)];
  if (uniqueIds.length === 0) return { variants: [] };

  const rows = await db
    .select({
      variantId: productVariants.id,
      available: inventory.available,
      variantActive: productVariants.isActive,
      productStatus: products.status,
      deletedAt: products.deletedAt,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
    .where(inArray(productVariants.id, uniqueIds));

  const byId = new Map(rows.map((row) => [row.variantId, row]));
  return {
    variants: uniqueIds.map((variantId) => {
      const row = byId.get(variantId);
      return {
        variantId,
        inStock: Boolean(
          row &&
            row.variantActive &&
            row.productStatus === "ACTIVE" &&
            !row.deletedAt &&
            (row.available ?? 0) > 0,
        ),
      };
    }),
  };
}

export async function listSitemapEntries() {
  const [productRows, categoryRows] = await Promise.all([
    db
      .select({ slug: products.slug, updatedAt: products.updatedAt })
      .from(products)
      .where(and(eq(products.status, "ACTIVE"), isNull(products.deletedAt)))
      .orderBy(desc(products.updatedAt))
      .limit(5000),
    db
      .select({ slug: categories.slug, updatedAt: categories.updatedAt })
      .from(categories)
      .where(and(eq(categories.isActive, true), isNull(categories.deletedAt)))
      .orderBy(asc(categories.sortOrder)),
  ]);

  return { products: productRows, categories: categoryRows };
}

export async function searchSuggestions(query: string) {
  const q = query.trim();
  if (!q) {
    return { products: [], categories: [] };
  }

  const term = `%${q}%`;
  const [productRows, categoryRows] = await Promise.all([
    db
      .select({ id: products.id, name: products.name, slug: products.slug })
      .from(products)
      .where(
        and(
          eq(products.status, "ACTIVE"),
          isNull(products.deletedAt),
          or(
            ilike(products.name, term),
            sql`similarity(${products.name}, ${q}) > 0.15`,
          ),
        ),
      )
      .orderBy(desc(products.isFeatured), asc(products.name))
      .limit(5),
    db
      .select({ id: categories.id, name: categories.name, slug: categories.slug })
      .from(categories)
      .where(
        and(
          eq(categories.isActive, true),
          isNull(categories.deletedAt),
          ilike(categories.name, term),
        ),
      )
      .limit(3),
  ]);

  return { products: productRows, categories: categoryRows };
}
