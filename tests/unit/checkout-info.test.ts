import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECKOUT_INFO_STORAGE_KEY,
  clearCheckoutInfo,
  loadCheckoutInfo,
  saveCheckoutInfo,
} from "@/lib/checkout-info";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe("checkout info storage", () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves address, city, postcode and phone and loads them back", () => {
    saveCheckoutInfo({
      addressLine: "House 12, Road 3",
      city: "Chattogram",
      postcode: "4100",
      phone: "01812345678",
    });
    expect(loadCheckoutInfo()).toEqual({
      addressLine: "House 12, Road 3",
      city: "Chattogram",
      postcode: "4100",
      phone: "01812345678",
    });
    const raw = JSON.parse(storage.getItem(CHECKOUT_INFO_STORAGE_KEY)!);
    expect(Object.keys(raw).sort()).toEqual([
      "addressLine",
      "city",
      "phone",
      "postcode",
    ]);
    expect(JSON.stringify(raw)).not.toMatch(/email/i);
  });

  it("clears saved info when the box is unticked", () => {
    saveCheckoutInfo({
      addressLine: "House 12, Road 3",
      city: "Dhaka",
      postcode: "",
      phone: "01812345678",
    });
    clearCheckoutInfo();
    expect(loadCheckoutInfo()).toBeNull();
    expect(storage.getItem(CHECKOUT_INFO_STORAGE_KEY)).toBeNull();
  });

  it("returns null for corrupted or incomplete data", () => {
    storage.setItem(CHECKOUT_INFO_STORAGE_KEY, "{not json");
    expect(loadCheckoutInfo()).toBeNull();
    storage.setItem(CHECKOUT_INFO_STORAGE_KEY, JSON.stringify({ city: "Dhaka" }));
    expect(loadCheckoutInfo()).toBeNull();
  });

  it("never throws when localStorage is unavailable", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
        setItem: () => {
          throw new Error("blocked");
        },
        removeItem: () => {
          throw new Error("blocked");
        },
      },
    });
    expect(() =>
      saveCheckoutInfo({ addressLine: "a", city: "b", postcode: "", phone: "01812345678" }),
    ).not.toThrow();
    expect(loadCheckoutInfo()).toBeNull();
    expect(() => clearCheckoutInfo()).not.toThrow();
  });
});
