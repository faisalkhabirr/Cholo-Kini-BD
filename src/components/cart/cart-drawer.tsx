"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ProductImage } from "@/components/product/product-image";
import { CloseIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";
import { trapTabKey } from "@/lib/focus-trap";
import { formatBdt } from "@/lib/money";
import { displayVariantTitle } from "@/lib/variant-title";
import { MAX_QTY_PER_ITEM } from "@/modules/checkout/schemas";
import { CartNoticeBar } from "./cart-notice-bar";
import { cartSubtotal, useCartStore } from "./cart-store";
import { useCartAvailability } from "./use-cart-availability";

export function CartDrawer({ notice }: { notice: string }) {
  const items = useCartStore((state) => state.items);
  const isOpen = useCartStore((state) => state.isOpen);
  const closeCart = useCartStore((state) => state.closeCart);
  const setQty = useCartStore((state) => state.setQty);
  const removeItem = useCartStore((state) => state.removeItem);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { unavailable } = useCartAvailability(items, isOpen);
  const hasUnavailable = items.some((item) => unavailable[item.variantId]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeCart();
        return;
      }
      trapTabKey(panelRef.current, event);
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [isOpen, closeCart]);

  if (!isOpen) return null;

  const subtotal = cartSubtotal(items);

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={closeCart}
        className="absolute inset-0 bg-ink/30 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-page shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line bg-brand px-5 py-4">
          <h2 id="cart-drawer-title" className="font-display text-2xl">
            Your cart
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={closeCart}
            className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm text-ink/60 hover:bg-sand"
          >
            <CloseIcon className="h-4 w-4" />
            Close
          </button>
        </div>

        <CartNoticeBar notice={notice} className="mx-4 mt-3 shrink-0" />

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="font-display text-2xl">Your cart is empty</p>
            <p className="text-sm leading-6 text-ink/60">
              Browse the catalogue and add something you will actually use.
            </p>
            <Link
              href="/shop"
              onClick={closeCart}
              className="mt-2 flex h-11 items-center justify-center rounded-full bg-ink px-6 text-sm font-medium text-paper"
            >
              Shop all products
            </Link>
          </div>
        ) : (
          <ul className="flex-1 divide-y divide-line overflow-y-auto px-5">
            {items.map((item) => (
              <li key={item.variantId} className="flex gap-4 py-4">
                <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-sand">
                  {item.imageUrl ? (
                    <ProductImage
                      src={item.imageUrl}
                      alt={item.name}
                      width={400}
                      height={500}
                      sizes="80px"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <span className="font-display text-2xl text-ink/60">
                        {item.name.slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/product/${item.productSlug}`}
                        onClick={closeCart}
                        className="line-clamp-2 text-sm font-medium hover:underline"
                      >
                        {item.name}
                      </Link>
                      {displayVariantTitle(item.variantTitle) ? (
                        <p className="mt-0.5 text-xs text-ink/60">
                          {displayVariantTitle(item.variantTitle)}
                        </p>
                      ) : null}
                      {unavailable[item.variantId] ? (
                        <p role="status" className="mt-1 text-xs font-medium text-danger">
                          Out of stock — remove to checkout
                        </p>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-sm font-medium">
                      {formatBdt(item.priceMinor * item.qty)}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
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
                      <span className="w-7 text-center text-sm" aria-live="polite">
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
                      className="flex min-h-11 items-center px-2 text-xs text-ink/60 underline hover:text-danger"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 ? (
          <div className="border-t border-line px-5 py-5">
            <div className="flex items-baseline justify-between text-sm">
              <span>Subtotal</span>
              <span className="text-base font-medium">{formatBdt(subtotal)}</span>
            </div>
            <p className="mt-1 text-xs text-ink/60">
              Delivery is calculated at checkout. Every order is confirmed by phone.
            </p>
            {hasUnavailable ? (
              <>
                <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
                  Remove out-of-stock items to continue.
                </p>
                <span
                  aria-disabled="true"
                  className="mt-3 flex h-12 cursor-not-allowed items-center justify-center rounded-full bg-ink/40 text-sm font-medium text-paper"
                >
                  Checkout
                </span>
              </>
            ) : (
              <Link
                href="/checkout"
                onClick={closeCart}
                className="mt-4 flex h-12 items-center justify-center rounded-full bg-ink text-sm font-medium text-paper"
              >
                Checkout
              </Link>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
