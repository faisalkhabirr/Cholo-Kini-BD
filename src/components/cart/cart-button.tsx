"use client";

import { cartCount, useCartStore } from "./cart-store";

export function CartButton() {
  const items = useCartStore((state) => state.items);
  const openCart = useCartStore((state) => state.openCart);
  const count = cartCount(items);

  return (
    <button
      type="button"
      onClick={openCart}
      className="relative flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm"
    >
      Cart
      {count > 0 ? (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[11px] text-paper">
          {count}
        </span>
      ) : null}
    </button>
  );
}
