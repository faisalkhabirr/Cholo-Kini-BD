"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCartStore } from "@/components/cart/cart-store";
import {
  CheckIcon,
  CloseIcon,
  ShopIcon,
} from "@/components/ui/icons";
import { trapTabKey } from "@/lib/focus-trap";
import { formatBdt } from "@/lib/money";
import { colorSwatchClass } from "@/lib/product-colors";
import { displayVariantTitle } from "@/lib/variant-title";
import { MAX_QTY_PER_ITEM } from "@/modules/checkout/schemas";
import type { PublicProductSummary } from "@/modules/catalog/public";
import { addSummaryProductToCart } from "./product-cart-actions";

const buttonClass =
  "flex h-11 w-full items-center justify-center gap-2 rounded-full border border-ink/15 bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-ink/40 disabled:cursor-not-allowed disabled:opacity-55";

type SummaryVariant = PublicProductSummary["variants"][number];

export function QuickAddButton({ product }: { product: PublicProductSummary }) {
  const items = useCartStore((state) => state.items);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const markAdded = useCallback(() => {
    setError(null);
    setAdded(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setAdded(false), 2500);
  }, []);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  const handleAdded = useCallback(() => {
    markAdded();
    setPickerOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, [markAdded]);

  if (!product.inStock) {
    return (
      <button type="button" disabled className={buttonClass}>
        Out of Stock
      </button>
    );
  }

  const variants = product.variants ?? [];
  const hasChoices = variants.length > 1;

  if (hasChoices) {
    const inStockVariants = variants.filter((variant) => variant.inStock);
    if (inStockVariants.length === 0) {
      return (
        <button type="button" disabled className={buttonClass}>
          Out of Stock
        </button>
      );
    }
    const allAtMax = inStockVariants.every((variant) => {
      const qty =
        items.find((item) => item.variantId === variant.id)?.qty ?? 0;
      return qty >= MAX_QTY_PER_ITEM;
    });

    return (
      <>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setPickerOpen(true)}
          disabled={allAtMax}
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          aria-live="polite"
          className={buttonClass}
        >
          {allAtMax ? (
            "Max in cart"
          ) : added ? (
            <>
              <CheckIcon className="h-4 w-4" />
              Added to cart
            </>
          ) : (
            <>
              <ShopIcon className="h-4 w-4" />
              Add to cart
            </>
          )}
        </button>
        {pickerOpen ? (
          <QuickAddPicker
            product={product}
            variants={variants}
            onClose={closePicker}
            onAdded={handleAdded}
          />
        ) : null}
      </>
    );
  }

  const single =
    product.quickAdd ??
    (variants.length === 1
      ? {
          variantId: variants[0]!.id,
          sku: variants[0]!.sku,
          variantTitle: variants[0]!.title,
          priceMinor: variants[0]!.priceMinor,
        }
      : null);

  if (!single) {
    return (
      <Link href={`/product/${product.slug}`} className={buttonClass}>
        Choose options
      </Link>
    );
  }

  const inCart =
    items.find((item) => item.variantId === single.variantId)?.qty ?? 0;
  const atMax = inCart >= MAX_QTY_PER_ITEM;

  function handleSingleAdd() {
    const result = addSummaryProductToCart(product, 1);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    markAdded();
  }

  return (
    <div>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleSingleAdd}
        disabled={atMax}
        aria-live="polite"
        className={buttonClass}
      >
        {atMax ? (
          "Max in cart"
        ) : added ? (
          <>
            <CheckIcon className="h-4 w-4" />
            Added to cart
          </>
        ) : (
          <>
            <ShopIcon className="h-4 w-4" />
            Add to cart
          </>
        )}
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function QuickAddPicker({
  product,
  variants,
  onClose,
  onAdded,
}: {
  product: PublicProductSummary;
  variants: SummaryVariant[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const items = useCartStore((state) => state.items);
  const [selectedId, setSelectedId] = useState(() => {
    const withRoom = variants.find(
      (variant) =>
        variant.inStock &&
        (items.find((item) => item.variantId === variant.id)?.qty ?? 0) <
          MAX_QTY_PER_ITEM,
    );
    return (
      withRoom?.id ??
      variants.find((variant) => variant.inStock)?.id ??
      variants[0]?.id ??
      ""
    );
  });
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      trapTabKey(panelRef.current, event);
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const hasColorLabels = variants.some(
    (variant) => (variant.color ?? "").trim().length > 0,
  );
  const selected = variants.find((variant) => variant.id === selectedId) ?? null;
  const selectedQty =
    items.find((item) => item.variantId === selectedId)?.qty ?? 0;
  const selectedAtMax = selectedQty >= MAX_QTY_PER_ITEM;
  const canAdd = Boolean(selected?.inStock) && !selectedAtMax;

  function handleAdd() {
    if (!selected || !selected.inStock) return;
    const result = addSummaryProductToCart(product, 1, selected.id);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    onAdded();
  }

  return (
    <div className="fixed inset-0 z-[70] sm:flex sm:items-center sm:justify-center sm:p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-ink/45 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`quick-add-title-${product.id}`}
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-page p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:static sm:mx-auto sm:w-full sm:max-w-md sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">
              {hasColorLabels ? "Choose a color" : "Choose an option"}
            </p>
            <h2
              id={`quick-add-title-${product.id}`}
              className="mt-1 line-clamp-2 font-display text-xl leading-snug"
            >
              {product.name}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close options"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink/70 transition-colors hover:border-ink/30 hover:text-ink"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <fieldset className="mt-4">
          <legend className="sr-only">
            {hasColorLabels ? "Color" : "Option"}
          </legend>
          <div className="grid gap-2">
            {variants.map((variant) => {
              const color = (variant.color ?? "").trim();
              const label =
                color || displayVariantTitle(variant.title) || variant.sku;
              const checked = selectedId === variant.id;
              const qty =
                items.find((item) => item.variantId === variant.id)?.qty ?? 0;
              const atMax = qty >= MAX_QTY_PER_ITEM;
              const disabled = !variant.inStock || atMax;
              return (
                <label
                  key={variant.id}
                  className={`block ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
                >
                  <input
                    type="radio"
                    name={`quick-add-${product.id}`}
                    value={variant.id}
                    checked={checked}
                    disabled={disabled}
                    onChange={() => {
                      setSelectedId(variant.id);
                      setError(null);
                    }}
                    className="peer sr-only"
                  />
                  <span
                    className={`flex min-h-12 items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-sm transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink ${
                      checked
                        ? "border-ink bg-sand/35"
                        : "border-line bg-surface peer-hover:border-ink/30"
                    } ${disabled ? "opacity-55" : ""}`}
                  >
                    {color ? (
                      <span
                        aria-hidden="true"
                        className={`h-5 w-5 shrink-0 rounded-full border border-ink/20 ${colorSwatchClass(color)}`}
                      />
                    ) : null}
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{label}</span>
                      {!variant.inStock ? (
                        <span className="block text-xs text-danger">
                          Out of stock
                        </span>
                      ) : atMax ? (
                        <span className="block text-xs text-ink/55">
                          Max quantity in cart
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                      {formatBdt(variant.priceMinor)}
                    </span>
                    {checked ? (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                        <CheckIcon className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="h-6 w-6 shrink-0 rounded-full border border-ink/20"
                      />
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger"
          >
            {error}
          </p>
        ) : null}

        <button
          type="button"
          onClick={handleAdd}
          disabled={!canAdd}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-shop-cta px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-shop-cta-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {selectedAtMax ? (
            "Max in cart"
          ) : selected ? (
            `Add to cart · ${formatBdt(selected.priceMinor)}`
          ) : (
            "Add to cart"
          )}
        </button>
      </div>
    </div>
  );
}
