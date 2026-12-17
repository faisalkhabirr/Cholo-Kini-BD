import { describe, expect, it } from "vitest";
import {
  MAX_COLOR_NAME_LENGTH,
  PRODUCT_COLOR_PALETTE,
  colorSwatchClass,
  isPresetColor,
  normalizeColorName,
  validateCustomColorName,
} from "@/lib/product-colors";

describe("product color helpers", () => {
  it("has unique preset color names with a swatch class for each", () => {
    const names = PRODUCT_COLOR_PALETTE.map((color) => color.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const color of PRODUCT_COLOR_PALETTE) {
      expect(color.swatchClass.length).toBeGreaterThan(0);
      expect(isPresetColor(color.name)).toBe(true);
    }
  });

  it("normalizes names and resolves swatches case-insensitively with a fallback", () => {
    expect(normalizeColorName("  sky   blue  ")).toBe("sky blue");
    expect(colorSwatchClass("black")).toBe(colorSwatchClass("Black"));
    expect(colorSwatchClass("Olive Green")).toBe(colorSwatchClass("not-a-preset"));
  });

  it("validates custom color names and canonicalizes preset names", () => {
    expect(validateCustomColorName("   ", [])).toEqual({
      ok: false,
      message: "Enter a color name.",
    });
    expect(
      validateCustomColorName("x".repeat(MAX_COLOR_NAME_LENGTH + 1), []),
    ).toMatchObject({ ok: false });
    expect(validateCustomColorName(" black ", [])).toEqual({
      ok: true,
      value: "Black",
    });
    expect(validateCustomColorName("Olive Green", ["olive green"])).toEqual({
      ok: false,
      message: "That color is already selected.",
    });
    expect(validateCustomColorName("Black", ["black"])).toEqual({
      ok: false,
      message: "That color is already selected.",
    });
    expect(validateCustomColorName(" Teal ", [])).toEqual({
      ok: true,
      value: "Teal",
    });
  });
});
