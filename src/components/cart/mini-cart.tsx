"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShopIcon } from "@/components/storefront/header-icons";
import { formatBdt } from "@/lib/money";
import { cartCount, cartSubtotal, useCartStore } from "./cart-store";

export function MiniCart() {
  const pathname = usePathname();
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state.hasHydrated);
  const openCart = useCartStore((state) => state.openCart);

  // These pages already show the cart and have their own checkout actions.
  const showsOwnCart = pathname === "/cart" || pathname.startsWith("/checkout");

  if (!hasHydrated || items.length === 0 || showsOwnCart) return null;

  const count = cartCount(items);
  const subtotal = cartSubtotal(items);
  const itemLabel = count === 1 ? "Item" : "Items";

  return (
    <div className="fixed bottom-4 right-3 z-30 flex w-20 flex-col overflow-hidden rounded-2xl bg-page text-left shadow-lg ring-1 ring-ink/10 sm:bottom-6 sm:right-4 sm:w-24">
      <button
        type="button"
        onClick={openCart}
        aria-haspopup="dialog"
        className="transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span className="sr-only">Open cart: </span>
        <span className="flex flex-col items-center gap-0.5 bg-accent px-2 py-2 text-surface">
          <ShopIcon className="h-5 w-5" />
          <span className="text-[11px] font-semibold leading-tight">
            {count} {itemLabel}
          </span>
        </span>
        <span className="block px-1.5 py-1.5 text-center text-[13px] font-semibold tabular-nums text-accent">
          {formatBdt(subtotal)}
        </span>
      </button>
      <Link
        href="/cart"
        className="block border-t border-line bg-page px-1.5 py-1.5 text-center text-[11px] font-medium text-ink underline"
      >
        View cart
      </Link>
    </div>
  );
}
