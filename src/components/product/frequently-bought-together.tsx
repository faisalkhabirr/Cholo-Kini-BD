"use client";

import { useEffect, useRef, useState } from "react";
import { ProductImage } from "./product-image";
import { addProductDetailToCart } from "./product-cart-actions";
import { formatBdt } from "@/lib/money";
import type { PublicProductDetail } from "@/modules/catalog/public";

export function FrequentlyBoughtTogether({
  product,
  related,
}: {
  product: PublicProductDetail;
  related: PublicProductDetail;
}) {
  const currentVariant =
    product.variants.find((variant) => variant.inStock) ?? product.variants[0];
  const relatedVariant =
    related.variants.find((variant) => variant.inStock) ?? related.variants[0];
  const [includeCurrent, setIncludeCurrent] = useState(true);
  const [includeRelated, setIncludeRelated] = useState(true);
  const [status, setStatus] = useState<"idle" | "adding" | "added" | "error">(
    "idle",
  );
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  if (
    !currentVariant ||
    !relatedVariant ||
    !product.inStock ||
    !related.inStock
  ) {
    return null;
  }

  const count = Number(includeCurrent) + Number(includeRelated);
  const total =
    (includeCurrent ? currentVariant.priceMinor : 0) +
    (includeRelated ? relatedVariant.priceMinor : 0);

  function addBoth() {
    if (count === 0 || status === "adding") return;
    setStatus("adding");

    const added: string[] = [];
    if (includeCurrent) {
      const result = addProductDetailToCart(product, 1);
      if (result.ok) added.push(result.name);
    }
    if (includeRelated) {
      const result = addProductDetailToCart(related, 1);
      if (result.ok) added.push(result.name);
    }

    if (added.length === count) {
      setStatus("added");
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setStatus("idle"), 2500);
    } else {
      setStatus("error");
    }
  }

  return (
    <section
      aria-labelledby="fbt-title"
      className="rounded-2xl border border-ink/10 bg-page p-5 sm:p-6"
    >
      <h2 id="fbt-title" className="font-display text-xl sm:text-2xl">
        Frequently bought together
      </h2>

      <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_minmax(180px,auto)] md:items-center">
        <BundleItem
          checked={includeCurrent}
          onChange={setIncludeCurrent}
          name={product.name}
          priceMinor={currentVariant.priceMinor}
          imageUrl={product.images[0]?.thumbUrl ?? null}
        />
        <span className="hidden text-2xl text-ink/30 md:block" aria-hidden="true">
          +
        </span>
        <BundleItem
          checked={includeRelated}
          onChange={setIncludeRelated}
          name={related.name}
          priceMinor={relatedVariant.priceMinor}
          imageUrl={related.images[0]?.thumbUrl ?? null}
        />
        <span className="hidden text-2xl text-ink/30 md:block" aria-hidden="true">
          =
        </span>

        <div className="rounded-xl border border-ink/10 bg-surface p-4">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-ink/60">
            Total
          </p>
          <p className="mt-1 text-2xl font-semibold text-accent">
            {formatBdt(total)}
          </p>
          <button
            type="button"
            onClick={addBoth}
            disabled={count === 0 || status === "adding"}
            className="mt-3 flex h-11 w-full items-center justify-center rounded-lg bg-brand px-3 text-xs font-semibold uppercase tracking-wide text-ink transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {status === "adding"
              ? "Adding…"
              : count === 0
                ? "Select an item"
                : `Add ${count} ${count === 1 ? "item" : "items"} to cart`}
          </button>
        </div>
      </div>

      <p className="mt-2 min-h-4 text-xs text-ink/60" aria-live="polite">
        {status === "added"
          ? `Added ${count} ${count === 1 ? "item" : "items"} to your cart.`
          : null}
        {status === "error"
          ? "Could not add all selected items. Please try again."
          : null}
      </p>
    </section>
  );
}

function BundleItem({
  checked,
  onChange,
  name,
  priceMinor,
  imageUrl,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  name: string;
  priceMinor: number;
  imageUrl: string | null;
}) {
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors ${
        checked
          ? "border-accent bg-accent/[0.04]"
          : "border-ink/10 bg-page hover:border-ink/20"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-accent"
      />
      <span className="flex h-16 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface sm:h-20 sm:w-16">
        {imageUrl ? (
          <ProductImage
            src={imageUrl}
            alt={name}
            width={200}
            height={250}
            sizes="80px"
            className="h-full w-full object-contain p-1"
          />
        ) : (
          <span className="font-display text-lg text-ink/60">
            {name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-medium leading-5">
          {name}
        </span>
        <span className="mt-1 block text-sm font-semibold text-accent">
          {formatBdt(priceMinor)}
        </span>
      </span>
    </label>
  );
}
