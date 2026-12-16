import { describe, expect, it } from "vitest";
import { productAvailabilitySchema } from "@/modules/catalog/schemas";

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
