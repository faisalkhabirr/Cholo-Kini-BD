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
      className="rounded-2xl border border-ink/10 bg-page p-4 shadow-sm sm:p-6"
    >
      <h2 id="fbt-title" className="font-sans text-base font-semibold text-ink sm:text-lg">
        Frequently bought together
      </h2>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <BundleItem
          checked={includeCurrent}
          onChange={setIncludeCurrent}
          name={product.name}
          priceMinor={currentVariant.priceMinor}
          imageUrl={product.images[0]?.thumbUrl ?? null}
        />
        <BundleItem
          checked={includeRelated}
          onChange={setIncludeRelated}
          name={related.name}
          priceMinor={relatedVariant.priceMinor}
          imageUrl={related.images[0]?.thumbUrl ?? null}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/10 bg-page p-3">
        <p className="text-sm text-ink/70">
          Total{" "}
          <span className="ml-1 text-lg font-bold text-shop-cta">
            {formatBdt(total)}
          </span>
        </p>
        <button
          type="button"
          onClick={addBoth}
          disabled={count === 0 || status === "adding"}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-shop-cta px-3 text-xs font-semibold uppercase tracking-wide text-white shadow-sm transition-colors hover:bg-shop-cta-hover disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
        >
          {status === "adding"
            ? "Adding…"
            : count === 0
              ? "Select an item"
              : `Add ${count} ${count === 1 ? "item" : "items"} to cart`}
        </button>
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
      className={`relative flex cursor-pointer flex-col items-center rounded-xl border p-3 text-center transition-colors ${
        checked
          ? "border-shop-cta bg-shop-cta/[0.04]"
          : "border-ink/10 bg-page hover:border-ink/20"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-label={`Include ${name}`}
        className="absolute left-2 top-2 h-5 w-5 accent-shop-cta"
      />
      <span className="flex aspect-square w-full max-w-[140px] items-center justify-center overflow-hidden rounded-lg bg-sand/30">
        {imageUrl ? (
          <ProductImage
            src={imageUrl}
            alt={name}
            width={200}
            height={250}
            sizes="140px"
            className="h-full w-full object-contain p-1.5"
          />
        ) : (
          <span className="font-display text-lg text-ink/60">
            {name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </span>
      <span className="mt-2 line-clamp-2 text-xs font-medium leading-4 text-ink sm:text-sm sm:leading-5">
        {name}
      </span>
      <span className="mt-1 block text-sm font-semibold text-shop-cta">
        {formatBdt(priceMinor)}
      </span>
    </label>
  );
}
