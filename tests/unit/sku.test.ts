import { describe, expect, it } from "vitest";
import { generateSku, skuStem } from "@/modules/catalog/sku";

describe("SKU generation", () => {
  it("builds a readable uppercase SKU from a slug", () => {
    expect(generateSku("prestige-kettle", "A1B2C3")).toBe("TC-PRESTIGE-KETTLE-A1B2C3");
    expect(generateSku("baby-nail-trimmer")).toMatch(/^TC-BABY-NAIL-TRIMMER-[A-F0-9]{6}$/);
  });

  it("falls back safely for empty/Bangla/non-Latin slugs", () => {
    expect(skuStem("")).toBe("ITEM");
    expect(skuStem("বাংলা")).toBe("ITEM");
    expect(generateSku("", "ABCDEF")).toBe("TC-ITEM-ABCDEF");
  });

  it("truncates long slugs without leaving a trailing hyphen", () => {
    const stem = skuStem("a-very-long-slug-that-keeps-going-and-going");
    expect(stem.length).toBeLessThanOrEqual(28);
    expect(stem.endsWith("-")).toBe(false);
  });
});
