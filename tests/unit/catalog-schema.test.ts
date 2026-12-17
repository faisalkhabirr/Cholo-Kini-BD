import { describe, expect, it } from "vitest";
import {
  productAvailabilitySchema,
  productCreateSchema,
} from "@/modules/catalog/schemas";

describe("product availability input", () => {
  it("defaults safely to out of stock with zero quantity", () => {
    expect(productAvailabilitySchema.parse({})).toEqual({
      inStock: false,
      stockQty: 0,
    });
  });

  it("accepts in-stock with at least one unit and out-of-stock with zero", () => {
    expect(productAvailabilitySchema.parse({ inStock: true, stockQty: 7 })).toEqual({
      inStock: true,
      stockQty: 7,
    });
    expect(productAvailabilitySchema.parse({ inStock: false, stockQty: 0 })).toEqual({
      inStock: false,
      stockQty: 0,
    });
  });

  it("rejects contradictory availability/quantity combinations", () => {
    expect(
      productAvailabilitySchema.safeParse({ inStock: true, stockQty: 0 }).success,
    ).toBe(false);
    expect(
      productAvailabilitySchema.safeParse({ inStock: false, stockQty: 3 }).success,
    ).toBe(false);
  });
});

describe("product create variant opening stock", () => {
  it("accepts per-color opening stock on create variants", () => {
    const parsed = productCreateSchema.parse({
      name: "Colored Kettle",
      categoryId: "00000000-0000-4000-8000-000000000000",
      variants: [
        {
          title: "Black",
          options: { color: "Black" },
          priceMinor: 10000,
          weightGrams: 0,
          isActive: true,
          sortOrder: 0,
          openingStockQty: 3,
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
      ],
    });
    expect(parsed.variants.map((variant) => variant.openingStockQty)).toEqual([3, 0]);
  });

  it("rejects negative or fractional opening stock", () => {
    for (const openingStockQty of [-1, 1.5]) {
      expect(
        productCreateSchema.safeParse({
          name: "Colored Kettle",
          categoryId: "00000000-0000-4000-8000-000000000000",
          variants: [
            {
              title: "Black",
              options: { color: "Black" },
              priceMinor: 10000,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
              openingStockQty,
            },
          ],
        }).success,
      ).toBe(false);
    }
  });
});
