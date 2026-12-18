"use client";

import { usePathname } from "next/navigation";
import { CartIcon } from "@/components/storefront/header-icons";
import { formatBdt } from "@/lib/money";
import { cartCount, cartSubtotal, useCartStore } from "./cart-store";

export function MiniCart() {
  const pathname = usePathname();
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state.hasHydrated);
  const openCart = useCartStore((state) => state.openCart);

  // These pages already show the cart and have their own checkout actions.
  const showsOwnCart = pathname === "/cart" || pathname.startsWith("/checkout");
  const isProductPage = pathname.startsWith("/product/");

  if (
    !hasHydrated ||
    showsOwnCart ||
    (!isProductPage && items.length === 0)
  ) {
    return null;
  }

  const count = cartCount(items);
  const subtotal = cartSubtotal(items);
  const itemLabel = count === 1 ? "item" : "items";

  return (
    <div className="fixed bottom-4 right-3 z-30 w-20 overflow-hidden rounded-xl bg-page text-left shadow-lg ring-1 ring-ink/10 sm:bottom-6 sm:right-4 sm:w-24">
      <button
        type="button"
        onClick={openCart}
        aria-haspopup="dialog"
        aria-label={`Open cart: ${count} ${itemLabel}, subtotal ${formatBdt(subtotal)}`}
        className="block w-full transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span className="flex flex-col items-center gap-0.5 bg-shop-cta px-1.5 py-2 text-white">
          <CartIcon className="h-5 w-5" />
          <span className="text-[10px] font-semibold leading-tight">
            {count} {itemLabel}
          </span>
        </span>
        <span className="block bg-page px-1.5 py-1.5 text-center text-[11px] font-semibold tabular-nums text-shop-cta">
          {formatBdt(subtotal)}
        </span>
      </button>
    </div>
  );
}
