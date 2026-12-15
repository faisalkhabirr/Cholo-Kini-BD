import Link from "next/link";
import { QuickAddButton } from "@/components/product/quick-add-button";
import { ProductImage } from "@/components/product/product-image";
import { formatPriceRange } from "@/lib/money";
import type { PublicProductSummary } from "@/modules/catalog/public";

export function ProductCard({
  product,
  priority = false,
}: {
  product: PublicProductSummary;
  priority?: boolean;
}) {
  return (
    <div className="group flex h-full flex-col">
      <Link href={`/product/${product.slug}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-sand">
          {product.imageUrl ? (
            <ProductImage
              src={product.imageUrl}
              alt={product.imageAlt || product.name}
              width={400}
              height={500}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              priority={priority}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#E6DED2] to-[#D8D2C7]">
              <span className="font-display text-3xl text-ink/60">
                {product.name.slice(0, 2).toUpperCase()}
              </span>
            </div>
          )}
          {!product.inStock ? (
            <span className="absolute left-3 top-3 rounded-full bg-paper/90 px-2.5 py-1 text-xs">
              Out of stock
            </span>
          ) : null}
        </div>
        <div className="mt-3">
          {product.brand ? (
            <p className="text-xs uppercase tracking-wide text-ink/60">{product.brand}</p>
          ) : null}
          <h3 className="mt-1 line-clamp-2 text-[15px] font-medium leading-6">
            {product.name}
          </h3>
          <p className="mt-1 text-sm font-semibold">
            {formatPriceRange(product.minPriceMinor, product.maxPriceMinor)}
          </p>
        </div>
      </Link>
      <div className="mt-3">
        <QuickAddButton product={product} />
      </div>
    </div>
  );
}
