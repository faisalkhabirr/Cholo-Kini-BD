"use client";

import { cartCount, useCartStore } from "./cart-store";
import { CartIcon } from "@/components/storefront/header-icons";

export function CartButton() {
  const items = useCartStore((state) => state.items);
  const openCart = useCartStore((state) => state.openCart);
  const count = cartCount(items);

  return (
    <button
      type="button"
      onClick={openCart}
      aria-haspopup="dialog"
      className="flex h-10 w-8 flex-col items-center justify-center gap-1 text-ink/75 transition-colors hover:text-ink sm:h-auto sm:w-auto"
    >
      <span aria-hidden="true" className="relative">
        <CartIcon className="h-[22px] w-[22px]" />
        <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-semibold leading-none text-paper">
          {count}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="hidden text-[10px] font-medium leading-none sm:block"
      >
        Cart
      </span>
      <span className="sr-only">
        Cart, {count} {count === 1 ? "item" : "items"}
      </span>
    </button>
  );
}
