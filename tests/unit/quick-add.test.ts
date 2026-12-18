import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicProductSummary } from "@/modules/catalog/public";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  };
}

const storage = createMemoryStorage();
let cart: typeof import("@/components/cart/cart-store");
let actions: typeof import("@/components/product/product-cart-actions");

const singleVariantId = "11111111-1111-4111-8111-111111111111";
const blackVariantId = "33333333-3333-4333-8333-333333333333";
const whiteVariantId = "44444444-4444-4444-8444-444444444444";

function summary(overrides: Partial<PublicProductSummary> = {}): PublicProductSummary {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Kitchen Spray",
    slug: "kitchen-spray",
    brand: null,
    categoryName: "Kitchen",
    categorySlug: "kitchen",
    minPriceMinor: 35000,
    maxPriceMinor: 35000,
    inStock: true,
    isFeatured: true,
    imageUrl: "https://cdn.threecartbd.shop/img/400.webp",
    imageAlt: "Kitchen Spray",
    variantCount: 1,
    variants: [
      {
        id: singleVariantId,
        sku: "KITCHEN-SPRAY-001",
        title: "Default",
        color: null,
        priceMinor: 35000,
        inStock: true,
      },
    ],
    quickAdd: {
      variantId: singleVariantId,
      sku: "KITCHEN-SPRAY-001",
      variantTitle: "Default",
      priceMinor: 35000,
    },
    ...overrides,
  };
}

function multiSummary(): PublicProductSummary {
  return summary({
    variantCount: 2,
    quickAdd: null,
    maxPriceMinor: 37000,
    variants: [
      {
        id: blackVariantId,
        sku: "KITCHEN-SPRAY-BLACK",
        title: "Black",
        color: "Black",
        priceMinor: 35000,
        inStock: true,
      },
      {
        id: whiteVariantId,
        sku: "KITCHEN-SPRAY-WHITE",
        title: "White",
        color: "White",
        priceMinor: 37000,
        inStock: false,
      },
    ],
  });
}

beforeAll(async () => {
  vi.stubGlobal("localStorage", storage);
  cart = await import("@/components/cart/cart-store");
  actions = await import("@/components/product/product-cart-actions");
});

beforeEach(() => {
  storage.clear();
  cart.useCartStore.setState({ items: [], isOpen: false, hasHydrated: true });
});

describe("quick add from product cards", () => {
  it("adds a single-variant product using the shared cart logic", () => {
    const result = actions.addSummaryProductToCart(summary(), 1);
    expect(result).toEqual({ ok: true, name: "Kitchen Spray" });
    const items = cart.useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      variantId: singleVariantId,
      productSlug: "kitchen-spray",
      name: "Kitchen Spray",
      priceMinor: 35000,
      qty: 1,
      imageUrl: "https://cdn.threecartbd.shop/img/400.webp",
    });
    expect(cart.cartCount(items)).toBe(1);
  });

  it("refuses out-of-stock products", () => {
    const result = actions.addSummaryProductToCart(summary({ inStock: false }));
    expect(result.ok).toBe(false);
    expect(cart.useCartStore.getState().items).toHaveLength(0);
  });

  it("adds a chosen color variant from a product card", () => {
    const result = actions.addSummaryProductToCart(
      multiSummary(),
      1,
      blackVariantId,
    );
    expect(result).toEqual({ ok: true, name: "Kitchen Spray" });
    const items = cart.useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      variantId: blackVariantId,
      variantTitle: "Black",
      priceMinor: 35000,
      qty: 1,
    });
  });

  it("refuses multi-variant products until a color is chosen", () => {
    const result = actions.addSummaryProductToCart(multiSummary(), 1);
    expect(result).toEqual({
      ok: false,
      message: "Choose an option first.",
    });
    expect(cart.useCartStore.getState().items).toHaveLength(0);
  });

  it("refuses an out-of-stock or unknown color selection", () => {
    expect(
      actions.addSummaryProductToCart(multiSummary(), 1, whiteVariantId),
    ).toEqual({ ok: false, message: "That option is out of stock." });
    expect(
      actions.addSummaryProductToCart(
        multiSummary(),
        1,
        "99999999-9999-4999-8999-999999999999",
      ),
    ).toEqual({ ok: false, message: "That option is no longer available." });
    expect(cart.useCartStore.getState().items).toHaveLength(0);
  });

  it("caps the quantity at the cart limit when adding repeatedly", () => {
    for (let i = 0; i < 7; i += 1) {
      actions.addSummaryProductToCart(summary(), 1);
    }
    const items = cart.useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]?.qty).toBe(5);
  });
});
