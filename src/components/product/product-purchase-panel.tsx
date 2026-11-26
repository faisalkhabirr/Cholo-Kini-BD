"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCartStore } from "@/components/cart/cart-store";
import { trackClientEvent } from "@/lib/analytics-client";
import { formatBdt } from "@/lib/money";
import type { PublicProductDetail } from "@/modules/catalog/public";

export function ProductPurchasePanel({ product }: { product: PublicProductDetail }) {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const initial = useMemo(
    () => product.variants.find((variant) => variant.inStock) ?? product.variants[0]!,
    [product.variants],
  );
  const [selectedId, setSelectedId] = useState(initial.id);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<number | null>(null);
  const [availability, setAvailability] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(product.variants.map((variant) => [variant.id, variant.inStock])),
  );

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      try {
        const response = await fetch(`/api/v1/products/${product.slug}/availability`, {
          cache: "no-store",
        });
        if (!response.ok) return;
        const body = (await response.json()) as {
          data?: { variants?: Array<{ id: string; inStock: boolean }> };
        };
        if (!cancelled && body.data?.variants) {
          setAvailability(
            Object.fromEntries(body.data.variants.map((variant) => [variant.id, variant.inStock])),
          );
        }
      } catch {
        // Keep the server-rendered availability; retry on focus/interval.
      }
    }

    refresh();
    const interval = window.setInterval(refresh, 60_000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [product.slug]);

  useEffect(() => {
    return () => {
      if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    };
  }, []);

  useEffect(() => {
    trackClientEvent("view_item", "ViewContent", {
      currency: "BDT",
      value: initial.priceMinor / 100,
      content_ids: [initial.sku],
      content_type: "product",
      items: [
        {
          item_id: initial.sku,
          item_name: product.name,
          item_variant: initial.title,
          price: initial.priceMinor / 100,
          quantity: 1,
        },
      ],
    });
  }, [initial, product.name]);

  const selected =
    product.variants.find((variant) => variant.id === selectedId) ?? initial;
  const selectedInStock = availability[selected.id] ?? selected.inStock;
  const hasDiscount =
    selected.compareAtPriceMinor !== null &&
    selected.compareAtPriceMinor > selected.priceMinor;

  function addSelectedToCart() {
    const image =
      product.images.find((item) => item.variantId === selected.id) ?? product.images[0];
    addItem({
      variantId: selected.id,
      productId: product.id,
      productSlug: product.slug,
      name: product.name,
      variantTitle: selected.title,
      priceMinor: selected.priceMinor,
      imageUrl: image?.thumbUrl ?? null,
    });
    trackClientEvent("add_to_cart", "AddToCart", {
      currency: "BDT",
      value: selected.priceMinor / 100,
      content_ids: [selected.sku],
      content_type: "product",
      items: [
        {
          item_id: selected.sku,
          item_name: product.name,
          item_variant: selected.title,
          price: selected.priceMinor / 100,
          quantity: 1,
        },
      ],
    });
    setAdded(true);
    if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => setAdded(false), 2500);
  }

  function buyNow() {
    addSelectedToCart();
    router.push("/checkout");
  }

  return (
    <div>
      {product.brand ? (
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-ink/45">
          {product.brand}
        </p>
      ) : null}
      <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">
        {product.name}
      </h1>

      <div className="mt-4 flex items-baseline gap-3">
        <p className="text-2xl font-medium">{formatBdt(selected.priceMinor)}</p>
        {hasDiscount ? (
          <p className="text-sm text-ink/40 line-through">
            {formatBdt(selected.compareAtPriceMinor!)}
          </p>
        ) : null}
      </div>
      <p className={`mt-2 text-sm ${selectedInStock ? "text-success" : "text-danger"}`}>
        {selectedInStock ? "In Stock" : "Out of Stock"}
      </p>

      {product.shortDescription ? (
        <p className="mt-6 text-base leading-7 text-ink/65">
          {product.shortDescription}
        </p>
      ) : null}

      {product.variants.length > 1 ? (
        <div className="mt-8">
          <p className="text-sm font-medium">Choose an option</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {product.variants.map((variant) => {
              const inStock = availability[variant.id] ?? variant.inStock;
              return (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={variant.id === selected.id}
                  onClick={() => setSelectedId(variant.id)}
                  className={`min-h-11 rounded-full border px-4 py-2 text-sm transition-colors ${
                    variant.id === selected.id
                      ? "border-ink bg-ink text-paper"
                      : inStock
                        ? "border-line bg-surface text-ink/70"
                        : "border-line/60 bg-sand/40 text-ink/30 line-through"
                  }`}
                >
                  {variant.title}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={addSelectedToCart}
          disabled={!selectedInStock}
          className="h-12 flex-1 rounded-full bg-ink text-sm font-medium text-paper disabled:cursor-not-allowed disabled:opacity-50"
        >
          {selectedInStock ? "Add to Cart" : "Out of Stock"}
        </button>
        <button
          type="button"
          onClick={buyNow}
          disabled={!selectedInStock}
          className="h-12 flex-1 rounded-full border border-line bg-surface text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
        >
          Buy Now
        </button>
      </div>
      <p className="mt-3 text-xs text-ink/45" aria-live="polite">
        {added
          ? "Added to your cart."
          : "Cash on Delivery available. We call to confirm every order."}
      </p>
    </div>
  );
}
