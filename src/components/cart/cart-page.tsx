"use client";

import Link from "next/link";
import { ProductImage } from "@/components/product/product-image";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import { formatBdt } from "@/lib/money";
import { displayVariantTitle } from "@/lib/variant-title";
import { MAX_QTY_PER_ITEM } from "@/modules/checkout/schemas";
import { cartSubtotal, useCartStore } from "./cart-store";
import { useCartAvailability } from "./use-cart-availability";

export function CartPageView() {
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state.hasHydrated);
  const setQty = useCartStore((state) => state.setQty);
  const removeItem = useCartStore((state) => state.removeItem);
  const clear = useCartStore((state) => state.clear);
  const { unavailable } = useCartAvailability(items);
  const hasUnavailable = items.some((item) => unavailable[item.variantId]);

  if (!hasHydrated) {
    return (
      <div className="mt-8 space-y-4" aria-busy="true" aria-label="Loading cart">
        {[0, 1].map((index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-xl border border-line bg-surface"
          />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mt-10 rounded-2xl border border-line bg-surface px-6 py-14 text-center">
        <p className="font-display text-3xl">Your cart is empty</p>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-ink/60">
          Add a charger, cable, or everyday accessory and we will confirm your order
          by phone before dispatch.
        </p>
        <Link
          href="/shop"
          className="mt-6 inline-flex h-12 items-center justify-center rounded-full bg-ink px-7 text-sm font-medium text-paper"
        >
          Shop all products
        </Link>
      </div>
    );
  }

  const subtotal = cartSubtotal(items);

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_360px]">
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface px-5">
        {items.map((item) => (
          <li key={item.variantId} className="flex gap-4 py-5">
            <div className="h-28 w-24 shrink-0 overflow-hidden rounded-lg bg-sand">
              {item.imageUrl ? (
                <ProductImage
                  src={item.imageUrl}
                  alt={item.name}
                  width={400}
                  height={500}
                  sizes="96px"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <span className="font-display text-3xl text-ink/60">
                    {item.name.slice(0, 2).toUpperCase()}
                  </span>
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Link
                    href={`/product/${item.productSlug}`}
                    className="text-sm font-medium hover:underline"
                  >
                    {item.name}
                  </Link>
                  {displayVariantTitle(item.variantTitle) ? (
                    <p className="mt-1 text-xs text-ink/60">
                      {displayVariantTitle(item.variantTitle)}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs text-ink/60">
                    {formatBdt(item.priceMinor)} each
                  </p>
                  {unavailable[item.variantId] ? (
                    <p role="status" className="mt-1 text-xs font-medium text-danger">
                      Out of stock — remove this item to checkout
                    </p>
                  ) : null}
                </div>
                <p className="shrink-0 text-sm font-medium">
                  {formatBdt(item.priceMinor * item.qty)}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center rounded-full border border-line">
                  <button
                    type="button"
                    aria-label={`Decrease quantity for ${item.name}`}
                    onClick={() => setQty(item.variantId, item.qty - 1)}
                    disabled={item.qty <= 1}
                    className="flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-30"
                  >
                    <MinusIcon className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm" aria-live="polite">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Increase quantity for ${item.name}`}
                    onClick={() => setQty(item.variantId, item.qty + 1)}
                    disabled={item.qty >= MAX_QTY_PER_ITEM}
                    className="flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-30"
                  >
                    <PlusIcon className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(item.variantId)}
                  className="min-h-11 text-xs text-ink/60 underline hover:text-danger"
                >
                  Remove
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <aside className="h-fit rounded-2xl border border-line bg-surface p-5 lg:sticky lg:top-24">
        <h2 className="font-display text-2xl">Summary</h2>
        <div className="mt-4 flex items-baseline justify-between text-sm">
          <span>Subtotal</span>
          <span className="text-base font-medium">{formatBdt(subtotal)}</span>
        </div>
        <p className="mt-1 text-xs text-ink/60">
          Choose Inside CTG or Outside CTG delivery at checkout.
        </p>

        {hasUnavailable ? (
          <>
            <p role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
              Some items are out of stock. Remove them to continue to checkout.
            </p>
            <span
              aria-disabled="true"
              className="mt-3 flex h-12 cursor-not-allowed items-center justify-center rounded-full bg-ink/40 text-sm font-medium text-paper"
            >
              Continue to checkout
            </span>
          </>
        ) : (
          <Link
            href="/checkout"
            className="mt-5 flex h-12 items-center justify-center rounded-full bg-ink text-sm font-medium text-paper"
          >
            Continue to checkout
          </Link>
        )}
        <Link
          href="/shop"
          className="mt-1 flex h-11 items-center justify-center text-sm underline"
        >
          Continue shopping
        </Link>
        <button
          type="button"
          onClick={clear}
          className="mt-2 flex min-h-11 w-full items-center justify-center text-xs text-ink/60 underline hover:text-danger"
        >
          Clear cart
        </button>
      </aside>
    </div>
  );
}
