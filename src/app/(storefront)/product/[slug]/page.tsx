import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductImage } from "@/components/product/product-image";
import { formatPriceRange } from "@/lib/money";
import { getPublicProductBySlug } from "@/modules/catalog/public";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublicProductBySlug(slug);

  if (!product) {
    return { title: "Product not found", robots: { index: false } };
  }

  return {
    title: product.seoTitle ?? product.name,
    description:
      product.seoDescription ??
      product.shortDescription ??
      `${product.name} at Cholo Kini. Cash on Delivery across Bangladesh.`,
    alternates: { canonical: `/product/${product.slug}` },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getPublicProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const image = product.images[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <nav className="text-sm text-ink/50">
        <Link href="/shop" className="hover:text-ink">Shop</Link>
        <span className="mx-2">/</span>
        <Link href={`/category/${product.categorySlug}`} className="hover:text-ink">
          {product.categoryName}
        </Link>
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="overflow-hidden rounded-2xl bg-sand">
          {image ? (
            <ProductImage
              src={image.url}
              alt={image.alt || product.name}
              width={image.width}
              height={image.height}
              sizes="(max-width: 1024px) 100vw, 55vw"
              priority
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center">
              <span className="font-display text-5xl text-ink/20">
                {product.name.slice(0, 2).toUpperCase()}
              </span>
            </div>
          )}
        </div>

        <div className="lg:pt-4">
          {product.brand ? (
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-ink/45">
              {product.brand}
            </p>
          ) : null}
          <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">
            {product.name}
          </h1>
          <p className="mt-4 text-xl font-medium">
            {formatPriceRange(product.minPriceMinor, product.maxPriceMinor)}
          </p>
          <p className={`mt-2 text-sm ${product.inStock ? "text-success" : "text-danger"}`}>
            {product.inStock ? "In Stock" : "Out of Stock"}
          </p>

          {product.shortDescription ? (
            <p className="mt-6 text-base leading-7 text-ink/65">
              {product.shortDescription}
            </p>
          ) : null}

          <div className="mt-8 rounded-xl border border-line bg-surface p-5">
            <p className="text-sm font-medium">Variants</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {product.variants.map((variant) => (
                <span
                  key={variant.id}
                  className={`rounded-full border px-3 py-1.5 text-xs ${
                    variant.inStock
                      ? "border-line text-ink/70"
                      : "border-line/60 text-ink/30 line-through"
                  }`}
                >
                  {variant.title}
                </span>
              ))}
            </div>
            <p className="mt-4 text-xs text-ink/45">
              Cart, checkout, and ordering are added in the next work package.
            </p>
          </div>

          {product.description ? (
            <div className="mt-8">
              <h2 className="text-sm font-medium">Details</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink/60">
                {product.description}
              </p>
            </div>
          ) : null}

          <div className="mt-8 flex flex-wrap gap-3 text-sm">
            <Link href="/shop" className="rounded-full border border-line px-5 py-3">
              Continue shopping
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
