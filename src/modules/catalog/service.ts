import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  inventory,
  orderItems,
  productImages,
  products,
  productVariants,
  stockLedger,
} from "@/db/schema/index";
import { recordAudit } from "@/modules/audit/service";
import type { PublicUser } from "@/modules/auth/service";
import {
  isProcessingImageKey,
  imageVariantUrl,
} from "@/modules/media/image-paths";
import { mediaService } from "@/modules/media/service";
import type { ProcessedImage, UploadedImage } from "@/modules/media/types";
import { revalidateCatalogCache } from "./cache-invalidation";
import { CatalogError } from "./errors";
import { generateSku } from "./sku";
import type {
  CategoryCreateInput,
  CategoryUpdateInput,
  ImageUpdateInput,
  ProductCreateInput,
  ProductUpdateInput,
  VariantInput,
} from "./schemas";

export type ProductMediaService = {
  uploadProductImage(input: {
    productId: string;
    buffer: Buffer;
  }): Promise<UploadedImage>;
  processProductImage?(input: {
    productId: string;
    imageId: string;
  }): Promise<ProcessedImage>;
  deleteProductImage(input: {
    productId: string;
    imageId: string;
  }): Promise<void>;
};

export type AdminProductSummary = {
  id: string;
  name: string;
  slug: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  isFeatured: boolean;
  categoryId: string;
  categoryName: string | null;
  inStock: boolean;
  availableStock: number;
  updatedAt: Date;
};

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  categoryId: string;
  categoryName: string | null;
  brand: string | null;
  shortDescription: string | null;
  description: string | null;
  isFeatured: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  variants: Array<{
    id: string;
    sku: string;
    title: string;
    options: Record<string, string>;
    priceMinor: number;
    compareAtPriceMinor: number | null;
    costMinor: number | null;
    weightGrams: number;
    isActive: boolean;
    sortOrder: number;
    onHand: number;
    reserved: number;
    available: number;
  }>;
  images: Array<{
    id: string;
    alt: string;
    r2Key: string;
    baseUrl: string;
    displayUrl: string;
    thumbUrl: string;
    width: number;
    height: number;
    blurHash: string | null;
    sortOrder: number;
    isPrimary: boolean;
    variantId: string | null;
    processing: boolean;
  }>;
};

function defined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function optionSignature(options: Record<string, string>): string {
  const entries = Object.entries(options)
    .map(([key, value]) => [key.trim(), value.trim()] as const)
    .sort(([a], [b]) => a.localeCompare(b));

  return entries.length
    ? entries.map(([key, value]) => `${key}=${value}`).join("|")
    : "default";
}

async function audit(
  actor: PublicUser,
  action: string,
  entityType: string,
  entityId: string,
  after?: Record<string, unknown>,
) {
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    after,
  });
}

async function requireCategory(id: string) {
  const [category] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), isNull(categories.deletedAt)))
    .limit(1);

  if (!category) {
    throw new CatalogError("CATEGORY_NOT_FOUND", 404, "Category not found.");
  }

  return category;
}

async function requireProduct(id: string) {
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .limit(1);

  if (!product) {
    throw new CatalogError("PRODUCT_NOT_FOUND", 404, "Product not found.");
  }

  return product;
}

function imageDisplayUrls(baseUrl: string, r2Key: string) {
  return {
    displayUrl: imageVariantUrl(baseUrl, r2Key, 800, "webp"),
    thumbUrl: imageVariantUrl(baseUrl, r2Key, 400, "webp"),
  };
}

export async function listCategories(): Promise<
  Array<{
    id: string;
    parentId: string | null;
    name: string;
    slug: string;
    description: string | null;
    imageKey: string | null;
    sortOrder: number;
    isActive: boolean;
    seoTitle: string | null;
    seoDescription: string | null;
  }>
> {
  return db
    .select({
      id: categories.id,
      parentId: categories.parentId,
      name: categories.name,
      slug: categories.slug,
      description: categories.description,
      imageKey: categories.imageKey,
      sortOrder: categories.sortOrder,
      isActive: categories.isActive,
      seoTitle: categories.seoTitle,
      seoDescription: categories.seoDescription,
    })
    .from(categories)
    .where(isNull(categories.deletedAt))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function createCategory(
  input: CategoryCreateInput,
  actor: PublicUser,
) {
  const generatedSlug = slugify(input.name);
  const slug =
    input.slug ??
    (generatedSlug || `category-${randomBytes(4).toString("hex")}`);
  if (!slug) {
    throw new CatalogError("INVALID_SLUG", 400, "Category slug is required.");
  }

  const [existing] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.slug, slug))
    .limit(1);

  if (existing) {
    throw new CatalogError("SLUG_EXISTS", 409, "A category with this slug already exists.");
  }

  if (input.parentId) {
    await requireCategory(input.parentId);
  }

  const [category] = await db
    .insert(categories)
    .values({
      name: input.name,
      slug,
      parentId: input.parentId ?? null,
      description: input.description,
      imageKey: input.imageKey,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      seoTitle: input.seoTitle,
      seoDescription: input.seoDescription,
    })
    .returning();

  await audit(actor, "category.created", "category", category.id, {
    name: category.name,
    slug: category.slug,
  });
  revalidateCatalogCache();

  return category;
}

export async function updateCategory(
  id: string,
  input: CategoryUpdateInput,
  actor: PublicUser,
) {
  await requireCategory(id);

  if (input.parentId) {
    if (input.parentId === id) {
      throw new CatalogError("INVALID_PARENT", 400, "A category cannot be its own parent.");
    }
    await requireCategory(input.parentId);
  }

  if (input.slug) {
    const [conflict] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.slug, input.slug), ne(categories.id, id)))
      .limit(1);

    if (conflict) {
      throw new CatalogError("SLUG_EXISTS", 409, "A category with this slug already exists.");
    }
  }

  const [category] = await db
    .update(categories)
    .set({ ...defined(input), updatedAt: new Date() })
    .where(eq(categories.id, id))
    .returning();

  await audit(actor, "category.updated", "category", id, {
    name: category.name,
    slug: category.slug,
  });
  revalidateCatalogCache();

  return category;
}

export async function deleteCategory(id: string, actor: PublicUser) {
  if (actor.role !== "OWNER") {
    throw new CatalogError("FORBIDDEN", 403, "Only the Owner can delete a category.");
  }

  await requireCategory(id);

  const [productCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(and(eq(products.categoryId, id), isNull(products.deletedAt)));

  const [childCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(categories)
    .where(and(eq(categories.parentId, id), isNull(categories.deletedAt)));

  if (Number(productCount?.count ?? 0) > 0 || Number(childCount?.count ?? 0) > 0) {
    throw new CatalogError(
      "CATEGORY_NOT_EMPTY",
      409,
      "Move products and child categories before deleting this category.",
    );
  }

  await db.delete(categories).where(eq(categories.id, id));
  await audit(actor, "category.deleted", "category", id);
  revalidateCatalogCache();
}

export async function listProductsAdmin(input: {
  q?: string;
  status?: "DRAFT" | "ACTIVE" | "ARCHIVED";
  categoryId?: string;
}): Promise<AdminProductSummary[]> {
  const conditions = [isNull(products.deletedAt)];

  if (input.status) {
    conditions.push(eq(products.status, input.status));
  }
  if (input.categoryId) {
    conditions.push(eq(products.categoryId, input.categoryId));
  }
  if (input.q) {
    const q = `%${input.q}%`;
    const search = or(
      ilike(products.name, q),
      ilike(products.brand, q),
      ilike(products.slug, q),
    );
    if (search) {
      conditions.push(search);
    }
  }

  return db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      status: products.status,
      isFeatured: products.isFeatured,
      categoryId: products.categoryId,
      categoryName: categories.name,
      availableStock: sql<number>`coalesce((
        select sum(inv.available)
        from product_variants pv
        join inventory inv on inv.variant_id = pv.id
        where pv.product_id = ${products.id} and pv.is_active
      ), 0)::int`,
      inStock: sql<boolean>`coalesce((
        select sum(inv.available)
        from product_variants pv
        join inventory inv on inv.variant_id = pv.id
        where pv.product_id = ${products.id} and pv.is_active
      ), 0) > 0`,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(and(...conditions))
    .orderBy(desc(products.updatedAt))
    .limit(200);
}

export async function getProductAdmin(id: string): Promise<AdminProduct> {
  const [product] = await db
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      status: products.status,
      categoryId: products.categoryId,
      categoryName: categories.name,
      brand: products.brand,
      shortDescription: products.shortDescription,
      description: products.description,
      isFeatured: products.isFeatured,
      seoTitle: products.seoTitle,
      seoDescription: products.seoDescription,
      publishedAt: products.publishedAt,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .limit(1);

  if (!product) {
    throw new CatalogError("PRODUCT_NOT_FOUND", 404, "Product not found.");
  }

  const variants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, id))
    .orderBy(asc(productVariants.sortOrder), asc(productVariants.title));

  const variantIds = variants.map((variant) => variant.id);
  const inventoryRows = variantIds.length
    ? await db
        .select()
        .from(inventory)
        .where(inArray(inventory.variantId, variantIds))
    : [];
  const inventoryByVariant = new Map(
    inventoryRows.map((row) => [row.variantId, row]),
  );

  const images = await db
    .select()
    .from(productImages)
    .where(eq(productImages.productId, id))
    .orderBy(asc(productImages.sortOrder), asc(productImages.createdAt));

  return {
    ...product,
    variants: variants.map((variant) => {
      const stock = inventoryByVariant.get(variant.id);
      return {
        id: variant.id,
        sku: variant.sku,
        title: variant.title,
        options: variant.options,
        priceMinor: variant.priceMinor,
        compareAtPriceMinor: variant.compareAtPriceMinor,
        costMinor: variant.costMinor,
        weightGrams: variant.weightGrams,
        isActive: variant.isActive,
        sortOrder: variant.sortOrder,
        onHand: stock?.onHand ?? 0,
        reserved: stock?.reserved ?? 0,
        available: stock?.available ?? 0,
      };
    }),
    images: images.map((image) => ({
      id: image.id,
      alt: image.alt,
      r2Key: image.r2Key,
      baseUrl: image.baseUrl,
      ...imageDisplayUrls(image.baseUrl, image.r2Key),
      width: image.width,
      height: image.height,
      blurHash: image.blurHash,
      sortOrder: image.sortOrder,
      isPrimary: image.isPrimary,
      variantId: image.variantId,
      processing: isProcessingImageKey(image.r2Key),
    })),
  };
}

async function resolveVariantSku(
  productSlug: string,
  requestedSku: string | undefined,
  used: Set<string>,
): Promise<string> {
  const requested = requestedSku?.trim();
  if (requested) {
    if (used.has(requested)) {
      throw new CatalogError("DUPLICATE_SKU", 409, "Variant SKUs must be unique.");
    }
    const [conflict] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.sku, requested))
      .limit(1);
    if (conflict) {
      throw new CatalogError("SKU_EXISTS", 409, "This SKU is already in use.");
    }
    used.add(requested);
    return requested;
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = generateSku(productSlug);
    if (used.has(candidate)) continue;
    const [conflict] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(eq(productVariants.sku, candidate))
      .limit(1);
    if (!conflict) {
      used.add(candidate);
      return candidate;
    }
  }

  throw new CatalogError(
    "SKU_GENERATION_FAILED",
    500,
    "Could not generate a unique SKU. Please try again.",
  );
}

async function resolveCreateSlug(input: {
  name: string;
  requestedSlug?: string;
}): Promise<string> {
  if (input.requestedSlug) {
    const [existing] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, input.requestedSlug))
      .limit(1);
    if (existing) {
      throw new CatalogError("SLUG_EXISTS", 409, "A product with this slug already exists.");
    }
    return input.requestedSlug;
  }

  const base =
    slugify(input.name).slice(0, 80) ||
    `product-${randomBytes(4).toString("hex")}`;

  for (let suffix = 1; suffix <= 100; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`;
    const [existing] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
  }

  return `${base}-${randomBytes(3).toString("hex")}`;
}

export async function createProduct(
  input: ProductCreateInput,
  actor: PublicUser,
): Promise<AdminProduct> {
  await requireCategory(input.categoryId);
  const slug = await resolveCreateSlug({
    name: input.name,
    requestedSlug: input.slug,
  });

  const usedSkus = new Set<string>();
  const resolvedSkus: string[] = [];
  const signatures = new Set<string>();
  for (const variant of input.variants) {
    resolvedSkus.push(await resolveVariantSku(slug, variant.sku, usedSkus));
    const signature = optionSignature(variant.options);
    if (signatures.has(signature)) {
      throw new CatalogError("DUPLICATE_VARIANT", 409, "Variant options must be unique.");
    }
    signatures.add(signature);
  }

  const product = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(products)
      .values({
        categoryId: input.categoryId,
        name: input.name,
        slug,
        brand: input.brand,
        shortDescription: input.shortDescription,
        description: input.description,
        status: "DRAFT",
        isFeatured: input.isFeatured,
        seoTitle: input.seoTitle,
        seoDescription: input.seoDescription,
        createdBy: actor.id,
        updatedBy: actor.id,
      })
      .returning();

    const fallbackOpeningStock =
      input.availability?.inStock === true ? input.availability.stockQty : 0;

    for (const [variantIndex, variant] of input.variants.entries()) {
      const [createdVariant] = await tx
        .insert(productVariants)
        .values({
          productId: created.id,
          sku: resolvedSkus[variantIndex]!,
          title: variant.title,
          options: variant.options,
          optionSignature: optionSignature(variant.options),
          priceMinor: variant.priceMinor,
          compareAtPriceMinor: variant.compareAtPriceMinor ?? null,
          costMinor: variant.costMinor ?? null,
          weightGrams: variant.weightGrams,
          isActive: variant.isActive,
          sortOrder: variant.sortOrder,
        })
        .returning();

      const openingQty =
        variant.openingStockQty !== undefined
          ? variant.openingStockQty
          : variantIndex === 0
            ? fallbackOpeningStock
            : 0;
      await tx.insert(inventory).values({
        variantId: createdVariant.id,
        onHand: openingQty,
        reserved: 0,
        lowStockThreshold: 5,
      });

      if (openingQty > 0) {
        await tx.insert(stockLedger).values({
          variantId: createdVariant.id,
          type: "initial",
          qty: openingQty,
          onHandDelta: openingQty,
          reservedDelta: 0,
          reason: "Initial stock on product creation",
          actorId: actor.id,
          idempotencyKey: `initial:${createdVariant.id}`,
        });
      }
    }

    return created;
  });

  await audit(actor, "product.created", "product", product.id, {
    name: product.name,
    slug: product.slug,
  });
  revalidateCatalogCache();

  return getProductAdmin(product.id);
}

export async function updateProduct(
  id: string,
  input: ProductUpdateInput,
  actor: PublicUser,
): Promise<AdminProduct> {
  await requireProduct(id);

  if (input.categoryId) {
    await requireCategory(input.categoryId);
  }

  if (input.slug) {
    const [conflict] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.slug, input.slug), ne(products.id, id)))
      .limit(1);

    if (conflict) {
      throw new CatalogError("SLUG_EXISTS", 409, "A product with this slug already exists.");
    }
  }

  await db
    .update(products)
    .set({ ...defined(input), updatedBy: actor.id, updatedAt: new Date() })
    .where(eq(products.id, id));

  await audit(actor, "product.updated", "product", id, {
    name: input.name,
    slug: input.slug,
  });
  revalidateCatalogCache();

  return getProductAdmin(id);
}

export async function publishProduct(id: string, actor: PublicUser) {
  const product = await getProductAdmin(id);
  const activeVariants = product.variants.filter((variant) => variant.isActive);

  if (activeVariants.length === 0) {
    throw new CatalogError(
      "NO_ACTIVE_VARIANT",
      409,
      "Add at least one active variant before publishing.",
    );
  }

  if (product.images.length === 0) {
    throw new CatalogError(
      "NO_IMAGES",
      409,
      "Add at least one photo to publish.",
    );
  }

  await db
    .update(products)
    .set({
      status: "ACTIVE",
      publishedAt: product.publishedAt ?? new Date(),
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id));

  await audit(actor, "product.published", "product", id);
  revalidateCatalogCache();
  return getProductAdmin(id);
}

export async function archiveProduct(id: string, actor: PublicUser) {
  await requireProduct(id);
  await db
    .update(products)
    .set({
      status: "ARCHIVED",
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id));

  await audit(actor, "product.archived", "product", id);
  revalidateCatalogCache();
  return getProductAdmin(id);
}

export async function deleteProduct(
  id: string,
  actor: PublicUser,
  media: ProductMediaService = mediaService,
) {
  if (actor.role !== "OWNER") {
    throw new CatalogError("FORBIDDEN", 403, "Only the Owner can delete a product.");
  }

  await requireProduct(id);

  const [ordered] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orderItems)
    .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
    .where(eq(productVariants.productId, id));

  if (Number(ordered?.count ?? 0) > 0) {
    throw new CatalogError(
      "PRODUCT_HAS_ORDERS",
      409,
      "Products with order history must be archived, not deleted.",
    );
  }

  const images = await db
    .select({ id: productImages.id })
    .from(productImages)
    .where(eq(productImages.productId, id));

  for (const image of images) {
    try {
      await media.deleteProductImage({ productId: id, imageId: image.id });
    } catch {
      // Do not block a database cleanup on a storage outage; orphaned objects
      // can be removed by a later reconciliation job.
    }
  }

  try {
    await db.delete(products).where(eq(products.id, id));
  } catch {
    throw new CatalogError(
      "PRODUCT_HAS_LEDGER",
      409,
      "This product has stock ledger history and must be archived instead.",
    );
  }

  await audit(actor, "product.deleted", "product", id);
  revalidateCatalogCache();
}

export async function createVariant(
  productId: string,
  input: VariantInput,
  actor: PublicUser,
) {
  const product = await requireProduct(productId);
  const sku = await resolveVariantSku(product.slug, input.sku, new Set());

  const signature = optionSignature(input.options);
  const [signatureConflict] = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(
      and(
        eq(productVariants.productId, productId),
        eq(productVariants.optionSignature, signature),
      ),
    )
    .limit(1);

  if (signatureConflict) {
    throw new CatalogError("DUPLICATE_VARIANT", 409, "These variant options already exist.");
  }

  const variant = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(productVariants)
      .values({
        productId,
        sku,
        title: input.title,
        options: input.options,
        optionSignature: signature,
        priceMinor: input.priceMinor,
        compareAtPriceMinor: input.compareAtPriceMinor ?? null,
        costMinor: input.costMinor ?? null,
        weightGrams: input.weightGrams,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
      })
      .returning();

    await tx.insert(inventory).values({
      variantId: created.id,
      onHand: 0,
      reserved: 0,
      lowStockThreshold: 5,
    });

    return created;
  });

  await audit(actor, "variant.created", "variant", variant.id, {
    productId,
    sku: variant.sku,
  });
  revalidateCatalogCache();

  return variant;
}

export async function updateVariant(
  productId: string,
  variantId: string,
  input: Partial<VariantInput>,
  actor: PublicUser,
) {
  const [variant] = await db
    .select()
    .from(productVariants)
    .where(
      and(eq(productVariants.id, variantId), eq(productVariants.productId, productId)),
    )
    .limit(1);

  if (!variant) {
    throw new CatalogError("VARIANT_NOT_FOUND", 404, "Variant not found.");
  }

  if (input.sku) {
    const [conflict] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(and(eq(productVariants.sku, input.sku), ne(productVariants.id, variantId)))
      .limit(1);

    if (conflict) {
      throw new CatalogError("SKU_EXISTS", 409, "This SKU is already in use.");
    }
  }

  if (input.options) {
    const signature = optionSignature(input.options);
    const [conflict] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, productId),
          eq(productVariants.optionSignature, signature),
          ne(productVariants.id, variantId),
        ),
      )
      .limit(1);

    if (conflict) {
      throw new CatalogError(
        "DUPLICATE_VARIANT",
        409,
        "These variant options already exist.",
      );
    }
  }

  const nextPrice = input.priceMinor ?? variant.priceMinor;
  const nextCompareAt =
    input.compareAtPriceMinor !== undefined
      ? input.compareAtPriceMinor
      : variant.compareAtPriceMinor;

  if (nextCompareAt !== null && nextCompareAt < nextPrice) {
    throw new CatalogError(
      "COMPARE_AT_BELOW_PRICE",
      400,
      "Compare-at price must be greater than or equal to the price.",
    );
  }

  const values: Partial<typeof productVariants.$inferInsert> = defined(input);
  if (input.options) {
    values.optionSignature = optionSignature(input.options);
  }

  const [updated] = await db
    .update(productVariants)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(productVariants.id, variantId))
    .returning();

  await audit(actor, "variant.updated", "variant", variantId, {
    productId,
    sku: updated.sku,
  });
  revalidateCatalogCache();

  return updated;
}

export async function deleteVariant(
  productId: string,
  variantId: string,
  actor: PublicUser,
) {
  const [variant] = await db
    .select()
    .from(productVariants)
    .where(
      and(eq(productVariants.id, variantId), eq(productVariants.productId, productId)),
    )
    .limit(1);

  if (!variant) {
    throw new CatalogError("VARIANT_NOT_FOUND", 404, "Variant not found.");
  }

  const [activeCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(productVariants)
    .where(
      and(eq(productVariants.productId, productId), eq(productVariants.isActive, true)),
    );

  if (Number(activeCount?.count ?? 0) <= 1 && variant.isActive) {
    throw new CatalogError(
      "LAST_VARIANT",
      409,
      "A product must keep at least one active variant.",
    );
  }

  try {
    await db.delete(productVariants).where(eq(productVariants.id, variantId));
  } catch {
    throw new CatalogError(
      "VARIANT_HAS_LEDGER",
      409,
      "This variant has stock ledger history and must be archived instead.",
    );
  }

  await audit(actor, "variant.deleted", "variant", variantId, { productId });
  revalidateCatalogCache();
}

export async function uploadProductImages(input: {
  productId: string;
  buffers: Buffer[];
  actor: PublicUser;
  media?: ProductMediaService;
  enqueueImageProcessing?: (job: {
    productId: string;
    imageId: string;
  }) => Promise<void>;
}) {
  await requireProduct(input.productId);

  if (input.buffers.length === 0) {
    throw new CatalogError("NO_FILES", 400, "Choose at least one image.");
  }
  if (input.buffers.length > 10) {
    throw new CatalogError("TOO_MANY_FILES", 400, "Upload at most 10 images at once.");
  }

  const media = input.media ?? mediaService;
  const existing = await db
    .select({ sortOrder: productImages.sortOrder, isPrimary: productImages.isPrimary })
    .from(productImages)
    .where(eq(productImages.productId, input.productId));

  if (existing.length + input.buffers.length > 10) {
    throw new CatalogError("TOO_MANY_IMAGES", 400, "A product can have at most 10 images.");
  }

  let nextSortOrder = existing.reduce((max, image) => Math.max(max, image.sortOrder), -1) + 1;
  let hasPrimary = existing.some((image) => image.isPrimary);

  const uploadedIds: string[] = [];

  try {
    for (const buffer of input.buffers) {
      const uploaded = await media.uploadProductImage({
        productId: input.productId,
        buffer,
      });

      await db.insert(productImages).values({
        id: uploaded.imageId,
        productId: input.productId,
        r2Key: uploaded.r2Key,
        baseUrl: uploaded.baseUrl,
        alt: "",
        width: uploaded.width,
        height: uploaded.height,
        blurHash: uploaded.blurHash,
        sortOrder: nextSortOrder,
        isPrimary: !hasPrimary,
      });

      uploadedIds.push(uploaded.imageId);
      hasPrimary = true;
      nextSortOrder += 1;
    }
  } catch (error) {
    for (const imageId of uploadedIds) {
      try {
        await media.deleteProductImage({ productId: input.productId, imageId });
      } catch {
        // Best-effort cleanup; the original error is more useful.
      }
    }
    throw error;
  }

  await audit(input.actor, "product_images.uploaded", "product", input.productId, {
    count: uploadedIds.length,
  });

  if (input.enqueueImageProcessing) {
    for (const imageId of uploadedIds) {
      try {
        await input.enqueueImageProcessing({
          productId: input.productId,
          imageId,
        });
      } catch (error) {
        // The quick WebP is already saved and usable; log for operators so a
        // queue outage is visible instead of losing the image silently.
        console.error(
          "Failed to enqueue image variant processing",
          error instanceof Error ? error.message : error,
        );
      }
    }
  }

  revalidateCatalogCache();

  return getProductAdmin(input.productId);
}

export async function processQueuedProductImage(input: {
  productId: string;
  imageId: string;
  media?: ProductMediaService;
}): Promise<boolean> {
  const [image] = await db
    .select()
    .from(productImages)
    .where(
      and(
        eq(productImages.id, input.imageId),
        eq(productImages.productId, input.productId),
      ),
    )
    .limit(1);

  if (!image || !isProcessingImageKey(image.r2Key)) {
    return false;
  }

  const media = input.media ?? mediaService;
  if (!media.processProductImage) {
    throw new CatalogError(
      "IMAGE_PROCESSING_UNAVAILABLE",
      500,
      "Image processing is not available.",
    );
  }

  const processed = await media.processProductImage({
    productId: input.productId,
    imageId: input.imageId,
  });

  const updated = await db
    .update(productImages)
    .set({
      r2Key: processed.r2Key,
      width: processed.width,
      height: processed.height,
      blurHash: processed.blurHash,
    })
    .where(
      and(
        eq(productImages.id, input.imageId),
        eq(productImages.productId, input.productId),
        eq(productImages.r2Key, image.r2Key),
      ),
    )
    .returning({ id: productImages.id });

  if (updated.length === 0) {
    try {
      await media.deleteProductImage({
        productId: input.productId,
        imageId: input.imageId,
      });
    } catch {
      // Best effort cleanup for an image deleted while processing.
    }
    return false;
  }

  revalidateCatalogCache();
  return true;
}

export async function reorderProductImages(input: {
  productId: string;
  imageIds: string[];
  actor: PublicUser;
}) {
  const images = await db
    .select({ id: productImages.id })
    .from(productImages)
    .where(eq(productImages.productId, input.productId));

  const existingIds = new Set(images.map((image) => image.id));
  if (
    images.length !== input.imageIds.length ||
    input.imageIds.some((id) => !existingIds.has(id))
  ) {
    throw new CatalogError(
      "INVALID_IMAGE_ORDER",
      400,
      "The image order must include every image exactly once.",
    );
  }

  await db.transaction(async (tx) => {
    for (const [index, imageId] of input.imageIds.entries()) {
      await tx
        .update(productImages)
        .set({ sortOrder: index })
        .where(
          and(
            eq(productImages.id, imageId),
            eq(productImages.productId, input.productId),
          ),
        );
    }
  });

  await audit(input.actor, "product_images.reordered", "product", input.productId);
  revalidateCatalogCache();
  return getProductAdmin(input.productId);
}

export async function updateProductImage(input: {
  productId: string;
  imageId: string;
  values: ImageUpdateInput;
  actor: PublicUser;
}) {
  const [image] = await db
    .select()
    .from(productImages)
    .where(
      and(
        eq(productImages.id, input.imageId),
        eq(productImages.productId, input.productId),
      ),
    )
    .limit(1);

  if (!image) {
    throw new CatalogError("IMAGE_NOT_FOUND", 404, "Image not found.");
  }

  if (Object.keys(defined(input.values)).length === 0) {
    throw new CatalogError("NO_CHANGES", 400, "Provide at least one image field to update.");
  }

  if (input.values.variantId) {
    const [variant] = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.id, input.values.variantId),
          eq(productVariants.productId, input.productId),
        ),
      )
      .limit(1);

    if (!variant) {
      throw new CatalogError("VARIANT_NOT_FOUND", 404, "Variant not found.");
    }
  }

  await db.transaction(async (tx) => {
    if (input.values.isPrimary === true) {
      await tx
        .update(productImages)
        .set({ isPrimary: false })
        .where(eq(productImages.productId, input.productId));
    }

    await tx
      .update(productImages)
      .set(defined(input.values))
      .where(eq(productImages.id, input.imageId));
  });

  await audit(input.actor, "product_image.updated", "product_image", input.imageId, {
    productId: input.productId,
  });
  revalidateCatalogCache();

  return getProductAdmin(input.productId);
}

export async function deleteProductImage(input: {
  productId: string;
  imageId: string;
  actor: PublicUser;
  media?: ProductMediaService;
}) {
  const [image] = await db
    .select()
    .from(productImages)
    .where(
      and(
        eq(productImages.id, input.imageId),
        eq(productImages.productId, input.productId),
      ),
    )
    .limit(1);

  if (!image) {
    throw new CatalogError("IMAGE_NOT_FOUND", 404, "Image not found.");
  }

  await db.delete(productImages).where(eq(productImages.id, input.imageId));

  const media = input.media ?? mediaService;
  await media.deleteProductImage({
    productId: input.productId,
    imageId: input.imageId,
  });

  const [remainingPrimary] = await db
    .select({ id: productImages.id })
    .from(productImages)
    .where(and(eq(productImages.productId, input.productId), eq(productImages.isPrimary, true)))
    .limit(1);

  if (!remainingPrimary) {
    const [next] = await db
      .select({ id: productImages.id })
      .from(productImages)
      .where(eq(productImages.productId, input.productId))
      .orderBy(asc(productImages.sortOrder))
      .limit(1);

    if (next) {
      await db.update(productImages).set({ isPrimary: true }).where(eq(productImages.id, next.id));
    }
  }

  await audit(input.actor, "product_image.deleted", "product_image", input.imageId, {
    productId: input.productId,
  });
  revalidateCatalogCache();

  return getProductAdmin(input.productId);
}
