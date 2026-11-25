import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

const storage = createMemoryStorage();
let cart: typeof import("@/components/cart/cart-store");

const item = {
  variantId: "11111111-1111-4111-8111-111111111111",
  productId: "22222222-2222-4222-8222-222222222222",
  productSlug: "test-product",
  name: "Test product",
  variantTitle: "Black",
  priceMinor: 125000,
  imageUrl: null,
};

beforeAll(async () => {
  vi.stubGlobal("localStorage", storage);
  cart = await import("@/components/cart/cart-store");
});

beforeEach(() => {
  storage.clear();
  cart.useCartStore.setState({
    items: [],
    isOpen: false,
    hasHydrated: true,
  });
});

describe("cart store", () => {
  it("adds items, merges variants, and caps quantity at five", () => {
    const store = cart.useCartStore.getState();
    store.addItem(item, 2);
    store.addItem(item, 4);

    const items = cart.useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]?.qty).toBe(5);
    expect(cart.cartSubtotal(items)).toBe(625000);
    expect(cart.cartCount(items)).toBe(5);
  });

  it("clamps quantity and removes lines", () => {
    const store = cart.useCartStore.getState();
    store.addItem(item, 3);
    store.setQty(item.variantId, 0);
    expect(cart.useCartStore.getState().items[0]?.qty).toBe(1);
    store.setQty(item.variantId, 99);
    expect(cart.useCartStore.getState().items[0]?.qty).toBe(5);
    store.removeItem(item.variantId);
    expect(cart.useCartStore.getState().items).toHaveLength(0);
  });

  it("persists only cart items under a versioned key", () => {
    cart.useCartStore.getState().addItem(item, 2);

    const raw = storage.getItem("ck_cart_v1");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as {
      version: number;
      state: { items: unknown[]; isOpen?: boolean; hasHydrated?: boolean };
    };
    expect(parsed.version).toBe(1);
    expect(parsed.state.items).toHaveLength(1);
    expect(parsed.state.isOpen).toBeUndefined();
    expect(parsed.state.hasHydrated).toBeUndefined();
  });

  it("rehydrates a cart saved on a previous visit", async () => {
    cart.useCartStore.setState({ items: [] });
    storage.setItem(
      "ck_cart_v1",
      JSON.stringify({
        version: 1,
        state: { items: [{ ...item, qty: 2 }] },
      }),
    );

    await cart.useCartStore.persist.rehydrate();

    expect(cart.useCartStore.getState().items).toEqual([{ ...item, qty: 2 }]);
  });

  it("clears the cart", () => {
    cart.useCartStore.getState().addItem(item, 1);
    cart.useCartStore.getState().clear();
    expect(cart.useCartStore.getState().items).toHaveLength(0);
  });
});
