import { z } from "zod";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slug = z.string().trim().regex(slugPattern, "Use lowercase letters, numbers, and hyphens.");

const options = z
  .record(z.string().max(40), z.string().max(80))
  .default({});

const optionalSku = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).max(80).optional(),
);

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: slug.optional(),
  parentId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(2000).optional(),
  imageKey: z.string().trim().max(500).optional(),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  isActive: z.boolean().default(true),
  seoTitle: z.string().trim().max(200).optional(),
  seoDescription: z.string().trim().max(500).optional(),
});

export const categoryUpdateSchema = categoryCreateSchema.partial();

export const variantInputSchema = z.object({
  sku: optionalSku,
  title: z.string().trim().min(1).max(120),
  options: options,
  priceMinor: z.number().int().min(0).max(100_000_000),
  compareAtPriceMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  costMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  weightGrams: z.number().int().min(0).max(100_000).default(0),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const variantUpdateSchema = variantInputSchema.partial();

const openingStockQty = z
  .number()
  .int("Enter a whole number.")
  .min(0, "Opening stock cannot be negative.")
  .max(1_000_000, "Opening stock is too large.");

export const productCreateVariantSchema = variantInputSchema.extend({
  openingStockQty: openingStockQty.optional(),
});

export const productAvailabilitySchema = z
  .object({
    inStock: z.boolean().default(false),
    stockQty: z.number().int().min(0).max(1_000_000).default(0),
  })
  .superRefine((value, ctx) => {
    if (value.inStock && value.stockQty < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["stockQty"],
        message: "Enter at least 1 unit for an in-stock product.",
      });
    }
    if (!value.inStock && value.stockQty !== 0) {
      ctx.addIssue({
        code: "custom",
        path: ["stockQty"],
        message: "Stock quantity must be 0 when the product is out of stock.",
      });
    }
  });

export const productCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  slug: slug.optional(),
  categoryId: z.string().uuid(),
  brand: z.string().trim().max(120).optional(),
  shortDescription: z.string().trim().max(600).optional(),
  description: z.string().max(20000).optional(),
  isFeatured: z.boolean().default(false),
  seoTitle: z.string().trim().max(200).optional(),
  seoDescription: z.string().trim().max(500).optional(),
  availability: productAvailabilitySchema.optional(),
  variants: z
    .array(productCreateVariantSchema)
    .min(1, "At least one variant is required."),
});

export const productUpdateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  slug: slug.optional(),
  categoryId: z.string().uuid().optional(),
  brand: z.string().trim().max(120).nullable().optional(),
  shortDescription: z.string().trim().max(600).nullable().optional(),
  description: z.string().max(20000).nullable().optional(),
  isFeatured: z.boolean().optional(),
  seoTitle: z.string().trim().max(200).nullable().optional(),
  seoDescription: z.string().trim().max(500).nullable().optional(),
});

export const imageUpdateSchema = z.object({
  alt: z.string().trim().max(300).optional(),
  isPrimary: z.boolean().optional(),
  variantId: z.string().uuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const imageReorderSchema = z.object({
  imageIds: z.array(z.string().uuid()).min(1),
});

export const publicProductQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().regex(slugPattern).optional(),
  brand: z.string().trim().max(120).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  inStock: z.enum(["true", "false"]).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "featured"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
});

export const variantAvailabilityRequestSchema = z.object({
  variantIds: z.array(z.string().uuid()).min(1).max(20),
});

export const productListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
  categoryId: z.string().uuid().optional(),
});

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;
export type VariantInput = z.infer<typeof variantInputSchema>;
export type ProductCreateVariantInput = z.infer<typeof productCreateVariantSchema>;
export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type ImageUpdateInput = z.infer<typeof imageUpdateSchema>;
