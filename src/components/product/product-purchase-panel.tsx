"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { addLineToCart } from "@/components/product/product-cart-actions";
import {
  CloseIcon,
  MinusIcon,
  PhoneIcon,
  PlusIcon,
  ShopIcon,
  WhatsappIcon,
} from "@/components/ui/icons";
import { trackClientEvent } from "@/lib/analytics-client";
import {
  SUPPORT_PHONE,
  SUPPORT_WHATSAPP,
  supportTelHref,
  supportWhatsAppHref,
} from "@/lib/contact";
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
  const [selectedId, setSelectedId] = useState<string | null>(initial.id);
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
            Object.fromEntries(
              body.data.variants.map((variant) => [variant.id, variant.inStock]),
            ),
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

  const selected = selectedId
    ? product.variants.find((variant) => variant.id === selectedId) ?? null
    : null;
  const displaySelected = selected ?? initial;
  const selectedInStock = selected
    ? (availability[selected.id] ?? selected.inStock)
    : false;
  const purchasable = Boolean(selected) && selectedInStock;
  const hasColorOptions = product.variants.some(
    (variant) => (variant.options?.color ?? "").trim().length > 0,
  );
  const selectedColor = (displaySelected.options?.color ?? "").trim();
  const compareAt = displaySelected.compareAtPriceMinor;
  const hasDiscount = compareAt !== null && compareAt > displaySelected.priceMinor;
  const savePercent =
    hasDiscount && compareAt
      ? Math.round((1 - displaySelected.priceMinor / compareAt) * 100)
      : 0;
  const hasMultipleVariants = product.variants.length > 1;
  const optionLabel = hasColorOptions ? "Color Option:" : "Option:";

  function selectVariant(variantId: string) {
    setSelectedId(variantId || null);
    setQty(1);
  }

  function clearSelection() {
    setSelectedId(null);
    setQty(1);
  }

  function addSelectedToCart(quantity = qty) {
    if (!selected || !selectedInStock) return;
    const image =
      product.images.find((item) => item.variantId === selected.id) ??
      product.images[0];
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
    if (!selected || !selectedInStock) return;
    addSelectedToCart();
    router.push("/checkout");
  }

  return (
    <div>
      <h1 className="break-words font-sans text-[22px] font-semibold leading-snug tracking-tight text-ink sm:text-3xl">
        {product.name}
      </h1>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-[26px] font-bold leading-none tracking-tight text-shop-cta sm:text-3xl">
          {formatBdt(displaySelected.priceMinor)}
        </p>
        {hasDiscount && compareAt ? (
          <p className="text-sm text-ink/50 line-through">{formatBdt(compareAt)}</p>
        ) : null}
        {hasDiscount && savePercent > 0 ? (
          <span className="rounded-md bg-shop-whatsapp px-2 py-0.5 text-[11px] font-semibold leading-5 text-white">
            Save {savePercent}%
          </span>
        ) : null}
      </div>

      {selected && !selectedInStock ? (
        <p className="mt-2 text-sm font-medium text-shop-discount">Out of stock</p>
      ) : null}

      {!hasMultipleVariants && selectedColor ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-ink/70">
          <span>Color:</span>
          <span
            aria-hidden="true"
            className={`h-4 w-4 rounded-full border border-ink/15 ${colorSwatchClass(selectedColor)}`}
          />
          <span className="font-medium text-ink">{selectedColor}</span>
        </p>
      ) : null}

      {hasMultipleVariants ? (
        <div className="mt-4">
          <label
            htmlFor="product-option-select"
            className="text-sm font-medium text-ink"
          >
            {optionLabel}
          </label>
          <select
            id="product-option-select"
            value={selectedId ?? ""}
            onChange={(event) => selectVariant(event.target.value)}
            className="mt-2 h-11 w-full rounded-lg border border-ink/20 bg-page px-3 text-base text-ink shadow-sm outline-none focus:border-shop-cta disabled:opacity-60"
          >
            <option value="">
              {hasColorOptions ? "Select a color" : "Select an option"}
            </option>
            {product.variants.map((variant) => {
              const inStock = availability[variant.id] ?? variant.inStock;
              const color = (variant.options?.color ?? "").trim();
              const label =
                color || displayVariantTitle(variant.title) || variant.sku;
              return (
                <option key={variant.id} value={variant.id}>
                  {label}
                  {inStock ? "" : " — Out of stock"}
                </option>
              );
            })}
          </select>
          {selectedId ? (
            <button
              type="button"
              onClick={clearSelection}
              className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm text-ink/60 underline-offset-2 transition-colors hover:text-ink hover:underline"
            >
              <CloseIcon className="h-4 w-4" />
              Clear
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <span className="text-sm font-medium text-ink">Quantity:</span>
        <div className="inline-flex h-11 items-center overflow-hidden rounded-lg border border-ink/15 bg-page shadow-sm">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() => setQty((value) => Math.max(1, value - 1))}
            disabled={qty <= 1}
            className="flex h-11 w-11 items-center justify-center text-ink/70 transition-colors hover:bg-sand/50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <MinusIcon className="h-4 w-4" />
          </button>
          <span
            className="w-10 text-center text-base font-medium text-ink"
            aria-live="polite"
          >
            {qty}
          </span>
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() => setQty((value) => Math.min(MAX_QTY_PER_ITEM, value + 1))}
            disabled={qty >= MAX_QTY_PER_ITEM}
            className="flex h-11 w-11 items-center justify-center text-ink/70 transition-colors hover:bg-sand/50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
        <button
          type="button"
          data-testid="add-to-cart"
          onClick={() => addSelectedToCart()}
          disabled={!purchasable}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-shop-cta px-2 text-[11px] font-bold uppercase tracking-[0.02em] text-white shadow-sm transition-colors hover:bg-shop-cta-hover disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:text-xs"
        >
          <ShopIcon className="h-4 w-4 shrink-0" />
          {selected && !selectedInStock ? "Out of Stock" : "Add to Cart"}
        </button>
        <button
          type="button"
          onClick={buyNow}
          disabled={!purchasable}
          className="inline-flex min-h-12 items-center justify-center rounded-lg bg-shop-dark px-2 text-[11px] font-bold uppercase tracking-[0.02em] text-white shadow-sm transition-colors hover:bg-shop-dark-hover disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:text-xs"
        >
          Buy Now
        </button>
        <a
          href={supportWhatsAppHref(
            SUPPORT_WHATSAPP,
            `Hi ThreeCart, I would like to order ${product.name}.`,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-shop-whatsapp px-2 text-[10px] font-bold uppercase tracking-[0.01em] text-white shadow-sm transition-colors hover:bg-shop-whatsapp-hover sm:px-3 sm:text-xs"
        >
          <WhatsappIcon className="h-4 w-4 shrink-0" />
          Order On WhatsApp
        </a>
        <a
          href={supportTelHref(SUPPORT_PHONE)}
          className="inline-flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-shop-call px-2 text-[11px] font-bold uppercase tracking-[0.02em] text-white shadow-sm transition-colors hover:bg-shop-call-hover sm:px-3 sm:text-xs"
        >
          <PhoneIcon className="h-4 w-4 shrink-0" />
          Call For Order
        </a>
      </div>

      {product.brand ? (
        <div className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-lg border border-ink/10 bg-page px-4 py-2 text-sm shadow-sm">
          <span className="font-medium text-ink/70">Brand:</span>
          <span className="font-bold text-ink">{product.brand}</span>
        </div>
      ) : null}

      <p className="mt-3 text-xs leading-5 text-ink/60" aria-live="polite">
        {added
          ? "Added to your cart."
          : "Cash on Delivery available. We call to confirm every order."}
      </p>
    </div>
  );
}
