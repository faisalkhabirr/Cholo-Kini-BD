"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { MAX_QTY_PER_ITEM } from "@/modules/checkout/schemas";

export type CartItem = {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  variantTitle: string;
  priceMinor: number;
  imageUrl: string | null;
  qty: number;
};

type CartState = {
  items: CartItem[];
  isOpen: boolean;
  hasHydrated: boolean;
  addItem: (item: Omit<CartItem, "qty">, qty?: number) => void;
  removeItem: (variantId: string) => void;
  setQty: (variantId: string, qty: number) => void;
  clear: () => void;
  openCart: () => void;
  closeCart: () => void;
  setHasHydrated: (value: boolean) => void;
};

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      isOpen: false,
      hasHydrated: false,
      addItem: (item, qty = 1) => {
        set((state) => {
          const existing = state.items.find((entry) => entry.variantId === item.variantId);
          if (existing) {
            return {
              items: state.items.map((entry) =>
                entry.variantId === item.variantId
                  ? { ...entry, qty: Math.min(MAX_QTY_PER_ITEM, entry.qty + qty) }
                  : entry,
              ),
            };
          }
          return {
            items: [...state.items, { ...item, qty: Math.min(MAX_QTY_PER_ITEM, qty) }],
          };
        });
      },
      removeItem: (variantId) => {
        set((state) => ({
          items: state.items.filter((entry) => entry.variantId !== variantId),
        }));
      },
      setQty: (variantId, qty) => {
        set((state) => ({
          items: state.items.map((entry) =>
            entry.variantId === variantId
              ? { ...entry, qty: Math.max(1, Math.min(MAX_QTY_PER_ITEM, qty)) }
              : entry,
          ),
        }));
      },
      clear: () => set({ items: [] }),
      openCart: () => set({ isOpen: true }),
      closeCart: () => set({ isOpen: false }),
      setHasHydrated: (value) => set({ hasHydrated: value }),
    }),
    {
      name: "ck_cart_v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ items: state.items }),
      skipHydration: true,
    },
  ),
);

export function cartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.priceMinor * item.qty, 0);
}

export function cartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.qty, 0);
}
