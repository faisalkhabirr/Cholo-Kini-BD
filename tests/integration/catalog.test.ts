import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import type { PublicUser } from "@/modules/auth/service";
import {
  archiveProduct,
  createCategory,
  createProduct,
  createVariant,
  deleteCategory,
  deleteProduct,
  deleteProductImage,
  getProductAdmin,
  listProductsAdmin,
  processQueuedProductImage,
  publishProduct,
  reorderProductImages,
  updateProduct,
  updateProductImage,
  updateVariant,
  uploadProductImages,
  type ProductMediaService,
} from "@/modules/catalog/service";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    })
  : null;

let actor: PublicUser;
let categoryId: string | null = null;
let productId: string | null = null;
const deletedImages: string[] = [];

const fakeMedia: ProductMediaService = {
  async uploadProductImage({ productId: pid }) {
    const imageId = randomUUID();
    return {
      imageId,
      r2Key: `products/${pid}/${imageId}/original.webp`,
      baseUrl: "https://cdn.test",
      width: 1200,
      height: 1500,
      blurHash: "test-blurhash",
      variants: {},
    };
  },
  async deleteProductImage({ productId: pid, imageId }) {
    deletedImages.push(`${pid}/${imageId}`);
  },
};

async function createTestCategory() {
  const suffix = randomUUID().slice(0, 8);
  const category = await createCategory(
    { name: `Test Category ${suffix}`, sortOrder: 0, isActive: true },
    actor,
  );
  categoryId = category.id;
  return category;
}

async function createTestProduct() {
  const category = await createTestCategory();
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(
    {
      name: `Test Product ${suffix}`,
      categoryId: category.id,
      brand: "Test Brand",
      shortDescription: "A test product",
      description: "A test product description",
      isFeatured: false,
      variants: [
        {
          sku: `TEST-BLK-${suffix}`,
          title: "Black",
          options: { color: "Black" },
          priceMinor: 10000,
          compareAtPriceMinor: 12000,
          weightGrams: 100,
          isActive: true,
          sortOrder: 0,
        },
        {
          sku: `TEST-WHT-${suffix}`,
          title: "White",
          options: { color: "White" },
          priceMinor: 11000,
          weightGrams: 100,
          isActive: true,
          sortOrder: 1,
        },
        {
          sku: `TEST-BLU-${suffix}`,
          title: "Blue",
          options: { color: "Blue" },
          priceMinor: 12000,
          weightGrams: 100,
          isActive: true,
          sortOrder: 2,
        },
      ],
    },
    actor,
  );
  productId = product.id;
  return product;
}

async function cleanupTestRows() {
  if (productId) {
    await pool!.query(
      `delete from stock_ledger where variant_id in (select id from product_variants where product_id = $1)`,
      [productId],
    );
    await pool!.query(`delete from products where id = $1`, [productId]);
    productId = null;
  }
  if (categoryId) {
    await pool!.query(`delete from categories where id = $1`, [categoryId]);
    categoryId = null;
  }
  await pool!.query(`delete from audit_log where actor_id = $1`, [actor.id]);
}

describe.skipIf(!runIntegration)("catalogue admin", () => {
  beforeAll(async () => {
    const userId = randomUUID();
    const suffix = randomUUID().slice(0, 8);
    await pool!.query(
      `insert into users
         (id, name, email, email_verified, password_hash, role, status)
       values ($1, 'Catalogue Test Owner', $2, true, 'test', 'OWNER', 'ACTIVE')`,
      [userId, `catalog-${suffix}@test.local`],
    );
    actor = {
      id: userId,
      name: "Catalogue Test Owner",
      email: `catalog-${suffix}@test.local`,
      role: "OWNER",
      status: "ACTIVE",
      twoFactorEnabled: false,
      mustChangePassword: false,
      lastLoginAt: null,
    };
  });

  afterEach(async () => {
    await cleanupTestRows();
  });

  afterAll(async () => {
    await pool!.query(`delete from users where id = $1`, [actor.id]);
    await pool?.end();
  });

  it("creates a draft product with variants and inventory", async () => {
    const product = await createTestProduct();

    expect(product.status).toBe("DRAFT");
    expect(product.variants).toHaveLength(3);
    expect(product.variants.every((variant) => variant.onHand === 0)).toBe(true);
    expect(product.variants.every((variant) => variant.available === 0)).toBe(true);

    await expect(publishProduct(product.id, actor)).rejects.toMatchObject({
      code: "NO_IMAGES",
    });

    const updated = await updateProduct(
      product.id,
      { name: `${product.name} Updated`, isFeatured: true },
      actor,
    );
    expect(updated.name).toContain("Updated");
    expect(updated.isFeatured).toBe(true);

    await expect(deleteCategory(categoryId!, actor)).rejects.toMatchObject({
      code: "CATEGORY_NOT_EMPTY",
    });
  });

  it("creates categories with parent, description, active flag and Bangla-safe slug", async () => {
    const suffix = randomUUID().slice(0, 8);
    const parent = await createCategory(
      {
        name: `Parent Category ${suffix}`,
        sortOrder: 1,
        isActive: true,
      },
      actor,
    );
    let childId: string | null = null;
    try {
      const child = await createCategory(
        {
          name: "বাংলা ক্যাটাগরি",
          parentId: parent.id,
          description: "বাংলা বর্ণনা",
          sortOrder: 2,
          isActive: false,
        },
        actor,
      );
      childId = child.id;
      expect(child.slug).toMatch(/^category-[a-f0-9]{8}$/);
      expect(child).toMatchObject({
        name: "বাংলা ক্যাটাগরি",
        parentId: parent.id,
        description: "বাংলা বর্ণনা",
        sortOrder: 2,
        isActive: false,
      });

      await expect(
        createCategory(
          {
            name: `Parent Category ${suffix}`,
            sortOrder: 0,
            isActive: true,
          },
          actor,
        ),
      ).rejects.toMatchObject({ code: "SLUG_EXISTS" });
    } finally {
      if (childId) {
        await pool!.query(`delete from categories where id = $1`, [childId]);
      }
      await pool!.query(`delete from categories where id = $1`, [parent.id]);
    }
  });

  it("clears nullable fields with null and leaves absent fields unchanged", async () => {
    const product = await createTestProduct();
    expect(product.brand).toBe("Test Brand");
    expect(product.description).toBe("A test product description");

    const cleared = await updateProduct(
      product.id,
      {
        brand: null,
        shortDescription: null,
        description: null,
        seoTitle: null,
        seoDescription: null,
      },
      actor,
    );
    expect(cleared.brand).toBeNull();
    expect(cleared.shortDescription).toBeNull();
    expect(cleared.description).toBeNull();
    expect(cleared.seoTitle).toBeNull();
    expect(cleared.seoDescription).toBeNull();
    expect(cleared.name).toBe(product.name);
    expect(cleared.slug).toBe(product.slug);
    expect(cleared.categoryId).toBe(product.categoryId);

    const absentOnly = await updateProduct(product.id, { name: "Only Name Changed" }, actor);
    expect(absentOnly.name).toBe("Only Name Changed");
    expect(absentOnly.brand).toBeNull();
    expect(absentOnly.description).toBeNull();
    expect(absentOnly.isFeatured).toBe(product.isFeatured);

    const partial = await updateProduct(product.id, { seoTitle: "SEO only" }, actor);
    expect(partial.seoTitle).toBe("SEO only");
    expect(partial.name).toBe("Only Name Changed");
    expect(partial.brand).toBeNull();
    expect(partial.description).toBeNull();
  });

  it("uploads, reorders, primaries, and deletes images", async () => {
    const product = await createTestProduct();

    const withImages = await uploadProductImages({
      productId: product.id,
      buffers: [
        Buffer.from("one"),
        Buffer.from("two"),
        Buffer.from("three"),
        Buffer.from("four"),
        Buffer.from("five"),
      ],
      actor,
      media: fakeMedia,
    });

    expect(withImages.images).toHaveLength(5);
    expect(withImages.images.filter((image) => image.isPrimary)).toHaveLength(1);
    expect(withImages.images[0]?.displayUrl).toContain("/800.webp");

    const first = withImages.images[0]!;
    const second = withImages.images[1]!;

    const reordered = await reorderProductImages({
      productId: product.id,
      imageIds: [
        second.id,
        first.id,
        ...withImages.images
          .map((image) => image.id)
          .filter((id) => id !== first.id && id !== second.id),
      ],
      actor,
    });
    expect(reordered.images[0]?.id).toBe(second.id);

    const primary = await updateProductImage({
      productId: product.id,
      imageId: second.id,
      values: { isPrimary: true, alt: "Second image" },
      actor,
    });
    expect(primary.images.filter((image) => image.isPrimary)).toHaveLength(1);
    expect(primary.images.find((image) => image.id === second.id)?.isPrimary).toBe(true);

    const deleted = await deleteProductImage({
      productId: product.id,
      imageId: second.id,
      actor,
      media: fakeMedia,
    });
    expect(deleted.images).toHaveLength(4);
    expect(deletedImages.some((key) => key.endsWith(second.id))).toBe(true);
    expect(deleted.images[0]?.isPrimary).toBe(true);
  });

  it("uploads a quick WebP first, exposes processing state, then finalizes variants", async () => {
    const product = await createTestProduct();
    const enqueued: Array<{ productId: string; imageId: string }> = [];
    const quickMedia: ProductMediaService = {
      async uploadProductImage({ productId: pid }) {
        const imageId = randomUUID();
        return {
          imageId,
          r2Key: `products/${pid}/${imageId}/quick.webp`,
          baseUrl: "https://cdn.test",
          width: 2400,
          height: 1800,
          blurHash: null,
        };
      },
      async processProductImage({ productId: pid, imageId }) {
        return {
          r2Key: `products/${pid}/${imageId}/original.webp`,
          width: 2400,
          height: 1800,
          blurHash: "final-blur",
          variants: {},
        };
      },
      async deleteProductImage() {},
    };

    const uploaded = await uploadProductImages({
      productId: product.id,
      buffers: [Buffer.from("quick")],
      actor,
      media: quickMedia,
      enqueueImageProcessing: async (job) => {
        enqueued.push(job);
      },
    });
    const image = uploaded.images[0]!;
    expect(image.processing).toBe(true);
    expect(image.displayUrl).toBe(
      `https://cdn.test/products/${product.id}/${image.id}/quick.webp`,
    );
    expect(image.thumbUrl).toBe(image.displayUrl);
    expect(enqueued).toEqual([{ productId: product.id, imageId: image.id }]);

    expect(
      await processQueuedProductImage({
        productId: product.id,
        imageId: image.id,
        media: quickMedia,
      }),
    ).toBe(true);
    const finalized = await getProductAdmin(product.id);
    expect(finalized.images[0]).toMatchObject({
      processing: false,
      blurHash: "final-blur",
      displayUrl: `https://cdn.test/products/${product.id}/${image.id}/800.webp`,
      thumbUrl: `https://cdn.test/products/${product.id}/${image.id}/400.webp`,
    });
    expect(
      await processQueuedProductImage({
        productId: product.id,
        imageId: image.id,
        media: quickMedia,
      }),
    ).toBe(false);
  });

  it("publishes, archives, and updates variants", async () => {
    const product = await createTestProduct();
    await uploadProductImages({
      productId: product.id,
      buffers: [Buffer.from("image")],
      actor,
      media: fakeMedia,
    });

    const published = await publishProduct(product.id, actor);
    expect(published.status).toBe("ACTIVE");

    const variant = published.variants[0]!;
    const updatedVariant = await updateVariant(
      product.id,
      variant.id,
      { priceMinor: 15000, compareAtPriceMinor: 16000, isActive: true },
      actor,
    );
    expect(updatedVariant.priceMinor).toBe(15000);

    const archived = await archiveProduct(product.id, actor);
    expect(archived.status).toBe("ARCHIVED");

    await expect(
      createVariant(
        product.id,
        {
          sku: variant.sku,
          title: "Duplicate",
          options: {},
          priceMinor: 10000,
          weightGrams: 0,
          isActive: true,
          sortOrder: 2,
        },
        actor,
      ),
    ).rejects.toMatchObject({ code: "SKU_EXISTS" });
  });

  it("sets opening availability and writes an initial stock ledger row", async () => {
    const category = await createTestCategory();
    const suffix = randomUUID().slice(0, 8);
    const created = await createProduct(
      {
        name: `Stocked Product ${suffix}`,
        slug: `stocked-product-${suffix}`,
        categoryId: category.id,
        isFeatured: false,
        availability: { inStock: true, stockQty: 7 },
        variants: [
          {
            title: "Default",
            options: {},
            priceMinor: 10000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 0,
          },
        ],
      },
      actor,
    );
    productId = created.id;
    expect(created.variants[0]).toMatchObject({ onHand: 7, reserved: 0, available: 7 });
    const ledger = await pool!.query<{
      type: string;
      qty: number;
      on_hand_delta: number;
      reason: string;
      actor_id: string | null;
    }>(
      `select type, qty, on_hand_delta, reason, actor_id from stock_ledger where variant_id = $1`,
      [created.variants[0]!.id],
    );
    expect(ledger.rows).toEqual([
      {
        type: "initial",
        qty: 7,
        on_hand_delta: 7,
        reason: "Initial stock on product creation",
        actor_id: actor.id,
      },
    ]);

    const listed = await listProductsAdmin({ q: `Stocked Product ${suffix}` });
    expect(listed[0]).toMatchObject({ inStock: true, availableStock: 7 });

    const draftProduct = await createProduct(
      {
        name: `Unstocked Product ${suffix}`,
        slug: `unstocked-product-${suffix}`,
        categoryId: category.id,
        isFeatured: false,
        variants: [
          {
            title: "Default",
            options: {},
            priceMinor: 10000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 0,
          },
        ],
      },
      actor,
    );
    expect(draftProduct.variants[0]).toMatchObject({
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    const draftListed = await listProductsAdmin({ q: `Unstocked Product ${suffix}` });
    expect(draftListed[0]).toMatchObject({ inStock: false, availableStock: 0 });
    await pool!.query(`delete from products where id = $1`, [draftProduct.id]);
  });

  it("creates color variants with per-color opening stock and ledger rows", async () => {
    const category = await createTestCategory();
    const suffix = randomUUID().slice(0, 8);
    const created = await createProduct(
      {
        name: `Color Product ${suffix}`,
        slug: `color-product-${suffix}`,
        categoryId: category.id,
        isFeatured: false,
        variants: [
          {
            title: "Black",
            options: { color: "Black" },
            priceMinor: 10000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 0,
            openingStockQty: 2,
          },
          {
            title: "White",
            options: { color: "White" },
            priceMinor: 10000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 1,
            openingStockQty: 0,
          },
          {
            title: "Blue",
            options: { color: "Blue" },
            priceMinor: 12000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 2,
            openingStockQty: 5,
          },
        ],
      },
      actor,
    );
    productId = created.id;

    expect(created.variants).toHaveLength(3);
    expect(
      created.variants.map((variant) => ({
        title: variant.title,
        color: variant.options.color,
        onHand: variant.onHand,
        available: variant.available,
      })),
    ).toEqual([
      { title: "Black", color: "Black", onHand: 2, available: 2 },
      { title: "White", color: "White", onHand: 0, available: 0 },
      { title: "Blue", color: "Blue", onHand: 5, available: 5 },
    ]);
    expect(new Set(created.variants.map((variant) => variant.sku)).size).toBe(3);

    const ledger = await pool!.query<{
      variant_id: string;
      qty: number;
      type: string;
    }>(
      `select variant_id, qty, type from stock_ledger
       where variant_id = any($1::uuid[]) order by qty`,
      [created.variants.map((variant) => variant.id)],
    );
    expect(ledger.rows).toEqual([
      { variant_id: created.variants[0]!.id, qty: 2, type: "initial" },
      { variant_id: created.variants[2]!.id, qty: 5, type: "initial" },
    ]);

    const updatedColor = await updateVariant(
      created.id,
      created.variants[1]!.id,
      { title: "Navy", options: { color: "Navy" } },
      actor,
    );
    expect(updatedColor).toMatchObject({
      title: "Navy",
      options: { color: "Navy" },
    });
    await expect(
      updateVariant(
        created.id,
        created.variants[1]!.id,
        { options: { color: "Black" } },
        actor,
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_VARIANT" });

    await expect(
      createProduct(
        {
          name: `Duplicate Color Product ${suffix}`,
          categoryId: category.id,
          isFeatured: false,
          variants: [
            {
              title: "Black",
              options: { color: "Black" },
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
            },
            {
              title: "Black",
              options: { color: "Black" },
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 1,
            },
          ],
        },
        actor,
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_VARIANT" });
  });

  it("generates readable unique SKUs when omitted and leaves existing SKUs untouched", async () => {
    const category = await createTestCategory();
    const suffix = randomUUID().slice(0, 8);
    const created = await createProduct(
      {
        name: `Auto SKU Product ${suffix}`,
        slug: `auto-sku-product-${suffix}`,
        categoryId: category.id,
        isFeatured: false,
        variants: [
          {
            title: "Black",
            options: { color: "Black" },
            priceMinor: 10000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 0,
          },
          {
            title: "White",
            options: { color: "White" },
            priceMinor: 12000,
            weightGrams: 0,
            isActive: true,
            sortOrder: 1,
          },
        ],
      },
      actor,
    );
    productId = created.id;
    expect(created.variants).toHaveLength(2);
    const skus = created.variants.map((variant) => variant.sku);
    const skuPattern = new RegExp(
      `^TC-AUTO-SKU-PRODUCT-${suffix.toUpperCase()}-[A-F0-9]{6}$`,
    );
    expect(skus.every((sku) => skuPattern.test(sku))).toBe(true);
    expect(new Set(skus).size).toBe(2);

    const added = await createVariant(
      created.id,
      {
        title: "Blue",
        options: { color: "Blue" },
        priceMinor: 13000,
        weightGrams: 0,
        isActive: true,
        sortOrder: 2,
      },
      actor,
    );
    expect(added.sku).toMatch(skuPattern);
    expect(skus).not.toContain(added.sku);

    const refreshed = await getProductAdmin(created.id);
    expect(refreshed.variants.map((variant) => variant.sku).slice(0, 2)).toEqual(skus);
  });

  it("auto-generates unique slugs, suffixes duplicates, and falls back for Bangla titles", async () => {
    const category = await createTestCategory();
    const suffix = randomUUID().slice(0, 8);
    const createdIds: string[] = [];
    try {
      const title = `Duplicate Auto Slug ${suffix}`;
      const first = await createProduct(
        {
          name: title,
          categoryId: category.id,
          isFeatured: false,
          variants: [
            {
              title: "Default",
              options: {},
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
            },
          ],
        },
        actor,
      );
      createdIds.push(first.id);
      expect(first.slug).toBe(`duplicate-auto-slug-${suffix}`);

      const second = await createProduct(
        {
          name: title,
          categoryId: category.id,
          isFeatured: false,
          variants: [
            {
              title: "Default",
              options: {},
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
            },
          ],
        },
        actor,
      );
      createdIds.push(second.id);
      expect(second.slug).toBe(`duplicate-auto-slug-${suffix}-2`);

      const bangla = await createProduct(
        {
          name: "বাংলা পণ্যের নাম",
          categoryId: category.id,
          isFeatured: false,
          variants: [
            {
              title: "Default",
              options: {},
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
            },
          ],
        },
        actor,
      );
      createdIds.push(bangla.id);
      expect(bangla.slug).toMatch(/^product-[a-f0-9]{8}$/);
    } finally {
      for (const id of createdIds) {
        await deleteProduct(id, actor);
      }
    }
  });

  it("rejects duplicate product slugs", async () => {
    const first = await createTestProduct();
    const suffix = randomUUID().slice(0, 8);

    await expect(
      createProduct(
        {
          name: `Duplicate Product ${suffix}`,
          slug: first.slug,
          categoryId: categoryId!,
          isFeatured: false,
          variants: [
            {
              sku: `DUP-${suffix}`,
              title: "Default",
              options: {},
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
            },
          ],
        },
        actor,
      ),
    ).rejects.toMatchObject({ code: "SLUG_EXISTS" });
  });

  it("deletes a product and cleans up its images through the media adapter", async () => {
    const product = await createTestProduct();
    const withImage = await uploadProductImages({
      productId: product.id,
      buffers: [Buffer.from("image")],
      actor,
      media: fakeMedia,
    });
    const imageId = withImage.images[0]!.id;

    await deleteProduct(product.id, actor, fakeMedia);
    productId = null;

    expect(deletedImages.some((key) => key.endsWith(imageId))).toBe(true);
    await expect(getProductAdmin(product.id)).rejects.toMatchObject({
      code: "PRODUCT_NOT_FOUND",
    });

    await cleanupTestRows();
  });
});
