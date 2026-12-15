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
    quickAdd: {
      variantId: "11111111-1111-4111-8111-111111111111",
      sku: "KITCHEN-SPRAY-001",
      variantTitle: "Default",
      priceMinor: 35000,
    },
    ...overrides,
  };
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
      variantId: "11111111-1111-4111-8111-111111111111",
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

  it("refuses multi-variant products that need an option chosen on the product page", () => {
    const result = actions.addSummaryProductToCart(
      summary({ variantCount: 2, quickAdd: null }),
    );
    expect(result).toEqual({
      ok: false,
      message: "Choose an option on the product page.",
    });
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
