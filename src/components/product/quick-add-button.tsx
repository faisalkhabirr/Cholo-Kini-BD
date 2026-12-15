"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCartStore } from "@/components/cart/cart-store";
import { MAX_QTY_PER_ITEM } from "@/modules/checkout/schemas";
import type { PublicProductSummary } from "@/modules/catalog/public";
import { addSummaryProductToCart } from "./product-cart-actions";

const buttonClass =
  "flex h-11 w-full items-center justify-center rounded-full border border-ink/15 bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-ink/40 disabled:cursor-not-allowed disabled:opacity-55";

export function QuickAddButton({ product }: { product: PublicProductSummary }) {
  const items = useCartStore((state) => state.items);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!product.inStock) {
    return (
      <button type="button" disabled className={buttonClass}>
        Out of Stock
      </button>
    );
  }

  if (!product.quickAdd) {
    return (
      <Link href={`/product/${product.slug}`} className={buttonClass}>
        Choose options
      </Link>
    );
  }

  const variantId = product.quickAdd.variantId;
  const inCart = items.find((item) => item.variantId === variantId)?.qty ?? 0;
  const atMax = inCart >= MAX_QTY_PER_ITEM;

  function handleAdd() {
    const result = addSummaryProductToCart(product, 1);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    setAdded(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleAdd}
        disabled={atMax}
        aria-live="polite"
        className={buttonClass}
      >
        {atMax ? "Max in cart" : added ? "Added to cart ✓" : "Add to cart"}
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
