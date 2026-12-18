import Link from "next/link";
import { ProductImage } from "./product-image";
import { QuickAddButton } from "./quick-add-button";
import { ArrowRightIcon } from "@/components/ui/icons";
import { formatPriceRange } from "@/lib/money";
import type { PublicProductSummary } from "@/modules/catalog/public";

export function RelatedProducts({
  products,
}: {
  products: PublicProductSummary[];
}) {
  if (products.length === 0) return null;

  return (
    <section aria-labelledby="related-products-title">
      <div className="flex items-end justify-between gap-4 border-b border-ink/10 pb-3">
        <h2
          id="related-products-title"
          className="font-display text-xl sm:text-2xl"
        >
          Related Products
        </h2>
        <Link
          href="/shop"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent hover:underline"
        >
          More Products
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {products.map((product) => (
          <RelatedProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}

function RelatedProductCard({ product }: { product: PublicProductSummary }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-ink/10 bg-page">
      <Link
        href={`/product/${product.slug}`}
        className="block aspect-[4/5] overflow-hidden bg-surface p-3"
      >
        {product.imageUrl ? (
          <ProductImage
            src={product.imageUrl}
            alt={product.imageAlt || product.name}
            width={400}
            height={500}
            sizes="(max-width: 768px) 50vw, 20vw"
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-display text-2xl text-ink/60">
            {product.name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-3">
        <h3 className="line-clamp-2 text-sm font-medium leading-5">
          <Link
            href={`/product/${product.slug}`}
            className="transition-colors hover:text-accent"
          >
            {product.name}
          </Link>
        </h3>
        <p className="mt-1 text-sm font-semibold text-accent">
          {formatPriceRange(product.minPriceMinor, product.maxPriceMinor)}
        </p>
        <div className="mt-auto pt-3">
          <QuickAddButton product={product} />
        </div>
      </div>
    </article>
  );
}
