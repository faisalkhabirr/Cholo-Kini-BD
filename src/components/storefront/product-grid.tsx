import { ProductCard } from "./product-card";
import type { PublicProductSummary } from "@/modules/catalog/public";

export function ProductGrid({
  products,
  priorityCount = 0,
}: {
  products: PublicProductSummary[];
  priorityCount?: number;
}) {
  if (products.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface px-6 py-12 text-center text-sm text-ink/60">
        No products match these filters.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          priority={index < priorityCount}
        />
      ))}
    </div>
  );
}
