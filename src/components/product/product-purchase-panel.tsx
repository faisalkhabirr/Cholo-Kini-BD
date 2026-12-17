"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { addLineToCart } from "@/components/product/product-cart-actions";
import {
  PhoneIcon,
  ShopIcon,
  WhatsappIcon,
} from "@/components/storefront/header-icons";
import { trackClientEvent } from "@/lib/analytics-client";
import { SUPPORT_PHONE, SUPPORT_WHATSAPP } from "@/lib/contact";
import { formatBdt } from "@/lib/money";
import { colorSwatchClass } from "@/lib/product-colors";
import { displayVariantTitle } from "@/lib/variant-title";
import { MAX_QTY_PER_ITEM } from "@/modules/checkout/schemas";
import type { PublicProductDetail } from "@/modules/catalog/public";

export function ProductPurchasePanel({ product }: { product: PublicProductDetail }) {
  const router = useRouter();
  const initial = useMemo(
    () => product.variants.find((variant) => variant.inStock) ?? product.variants[0]!,
    [product.variants],
  );
  const [selectedId, setSelectedId] = useState(initial.id);
  const [qty, setQty] = useState(1);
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
    const interval = window.setInterval(refresh, 15_000);
    const onFocus = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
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
  const hasColorOptions = product.variants.some(
    (variant) => (variant.options?.color ?? "").trim().length > 0,
  );
  const selectedColor = (selected.options?.color ?? "").trim();
  const compareAt = selected.compareAtPriceMinor;
  const hasDiscount = compareAt !== null && compareAt > selected.priceMinor;
  const savePercent =
    hasDiscount && compareAt
      ? Math.round((1 - selected.priceMinor / compareAt) * 100)
      : 0;
  const hasWhatsApp = SUPPORT_WHATSAPP.trim().length > 0;
  const hasPhone = SUPPORT_PHONE.trim().length > 0;

  function selectVariant(variantId: string) {
    setSelectedId(variantId);
    setQty(1);
  }

  function addSelectedToCart(quantity = qty) {
    const image =
      product.images.find((item) => item.variantId === selected.id) ?? product.images[0];
    addLineToCart(
      {
        variantId: selected.id,
        productId: product.id,
        productSlug: product.slug,
        name: product.name,
        variantTitle: selected.title,
        priceMinor: selected.priceMinor,
        imageUrl: image?.thumbUrl ?? null,
        sku: selected.sku,
      },
      quantity,
    );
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
      <h1 className="font-display text-3xl leading-tight sm:text-4xl">
        {product.name}
      </h1>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-3xl font-semibold tracking-tight text-accent">
          {formatBdt(selected.priceMinor)}
        </p>
        {hasDiscount && compareAt ? (
          <p className="text-base text-ink/60 line-through">
            {formatBdt(compareAt)}
          </p>
        ) : null}
        {hasDiscount && savePercent > 0 ? (
          <span className="rounded-md bg-success px-2 py-0.5 text-xs font-semibold text-white">
            Save {savePercent}%
          </span>
        ) : null}
      </div>

      {!selectedInStock ? (
        <p className="mt-2 text-sm font-medium text-danger">Out of stock</p>
      ) : null}

      {product.variants.length === 1 && selectedColor ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-ink/70">
          <span>Color:</span>
          <span
            aria-hidden="true"
            className={`h-4 w-4 rounded-full border border-ink/15 ${colorSwatchClass(selectedColor)}`}
          />
          <span className="font-medium text-ink">{selectedColor}</span>
        </p>
      ) : null}

      {product.variants.length > 1 ? (
        <div className="mt-5">
          <p className="text-sm font-medium">
            {hasColorOptions ? "Color" : "Option"}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {product.variants.map((variant) => {
              const inStock = availability[variant.id] ?? variant.inStock;
              const color = (variant.options?.color ?? "").trim();
              return (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={variant.id === selected.id}
                  onClick={() => selectVariant(variant.id)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors ${
                    variant.id === selected.id
                      ? "border-accent bg-accent text-surface"
                      : inStock
                        ? "border-ink/15 bg-surface text-ink/70"
                        : "border-line/60 bg-sand/40 text-ink/40 line-through"
                  }`}
                >
                  {color ? (
                    <span
                      aria-hidden="true"
                      className={`h-4 w-4 rounded-full border border-ink/15 ${colorSwatchClass(color)}`}
                    />
                  ) : null}
                  {displayVariantTitle(variant.title) ?? variant.sku}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium">Quantity:</span>
        <div className="inline-flex items-center overflow-hidden rounded-lg border border-ink/15 bg-surface">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() => setQty((value) => Math.max(1, value - 1))}
            disabled={qty <= 1}
            className="flex h-11 w-11 items-center justify-center text-base transition-colors hover:bg-sand/50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            −
          </button>
          <span className="w-8 text-center text-sm" aria-live="polite">
            {qty}
          </span>
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() => setQty((value) => Math.min(MAX_QTY_PER_ITEM, value + 1))}
            disabled={qty >= MAX_QTY_PER_ITEM}
            className="flex h-11 w-11 items-center justify-center text-base transition-colors hover:bg-sand/50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            +
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          data-testid="add-to-cart"
          onClick={() => addSelectedToCart()}
          disabled={!selectedInStock}
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold uppercase tracking-wide lg:text-xs text-ink transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShopIcon className="h-4 w-4" />
          {selectedInStock ? "Add to Cart" : "Out of Stock"}
        </button>
        <button
          type="button"
          onClick={buyNow}
          disabled={!selectedInStock}
          className="flex h-12 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold uppercase tracking-wide lg:text-xs text-surface transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Buy Now
        </button>

        {hasWhatsApp ? (
          <a
            href={`https://wa.me/${SUPPORT_WHATSAPP.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi, I would like to order ${product.name}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-success px-4 text-sm font-semibold uppercase tracking-wide lg:px-2 lg:text-[11px] lg:tracking-normal text-surface transition-colors hover:bg-success/90"
          >
            <WhatsappIcon className="h-4 w-4" />
            Order on WhatsApp
          </a>
        ) : (
          <button
            type="button"
            disabled
            title="Add a business WhatsApp number to enable this action."
            className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-success px-4 text-sm font-semibold uppercase tracking-wide lg:px-2 lg:text-[11px] lg:tracking-normal text-surface disabled:cursor-not-allowed disabled:opacity-55"
          >
            <WhatsappIcon className="h-4 w-4" />
            Order on WhatsApp
          </button>
        )}

        {hasPhone ? (
          <a
            href={`tel:${SUPPORT_PHONE}`}
            className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-ink px-4 text-sm font-semibold uppercase tracking-wide lg:px-2 lg:text-[11px] lg:tracking-normal text-paper transition-colors hover:bg-ink/90"
          >
            <PhoneIcon className="h-4 w-4" />
            Call For Order
          </a>
        ) : (
          <button
            type="button"
            disabled
            title="Add a business phone number to enable this action."
            className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-ink px-4 text-sm font-semibold uppercase tracking-wide lg:px-2 lg:text-[11px] lg:tracking-normal text-paper disabled:cursor-not-allowed disabled:opacity-55"
          >
            <PhoneIcon className="h-4 w-4" />
            Call For Order
          </button>
        )}

        {!hasWhatsApp || !hasPhone ? (
          <p className="text-[11px] leading-4 text-ink/60 sm:col-span-2">
            {!hasWhatsApp && !hasPhone
              ? "WhatsApp and phone ordering are coming soon."
              : !hasWhatsApp
                ? "WhatsApp ordering is coming soon."
                : "Phone ordering is coming soon."}
          </p>
        ) : null}
      </div>

      {product.brand ? (
        <div className="mt-4 inline-flex items-center gap-2 rounded-md border border-ink/10 bg-page px-3 py-2 text-xs text-ink/60">
          <span>Brand:</span>
          <span className="text-sm font-semibold text-ink">{product.brand}</span>
        </div>
      ) : null}

      <p className="mt-3 text-xs text-ink/60" aria-live="polite">
        {added
          ? "Added to your cart."
          : "Cash on Delivery available. We call to confirm every order."}
      </p>
    </div>
  );
}
