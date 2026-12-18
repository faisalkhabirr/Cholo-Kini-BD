import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FrequentlyBoughtTogether } from "@/components/product/frequently-bought-together";
import { BreadcrumbJsonLd, ProductJsonLd } from "@/components/product/product-jsonld";
import { ProductGallery } from "@/components/product/product-gallery";
import { ProductPurchasePanel } from "@/components/product/product-purchase-panel";
import { RelatedProducts } from "@/components/product/related-products";
import { getCspNonce } from "@/lib/csp-nonce";
import {
  getCachedProductBySlug,
  getCachedProductList,
} from "@/modules/catalog/cached";
import type { PublicProductSummary } from "@/modules/catalog/public";
import { publicProductQuerySchema } from "@/modules/catalog/schemas";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCachedProductBySlug(slug);

  if (!product) {
    return { title: "Product not found", robots: { index: false } };
  }

  const title = product.seoTitle ?? product.name;
  const description =
    product.seoDescription ??
    product.shortDescription ??
    `${product.name} at ThreeCart. Cash on Delivery across Bangladesh.`;
  const image = `/api/og/product/${product.slug}`;

  return {
    title,
    description,
    alternates: { canonical: `/product/${product.slug}` },
    openGraph: {
      type: "website",
      title,
      description,
      url: `/product/${product.slug}`,
      images: [{ url: image, width: 1200, height: 630, alt: product.name }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, nonce] = await Promise.all([
    getCachedProductBySlug(slug),
    getCspNonce(),
  ]);

  if (!product) {
    notFound();
  }

  const relatedQuery = publicProductQuerySchema.parse({
    sort: "featured",
    pageSize: 6,
  });
  const [categoryRelated, featuredRelated] = await Promise.all([
    getCachedProductList({
      ...relatedQuery,
      category: product.categorySlug,
    }),
    getCachedProductList(relatedQuery),
  ]);

  const seen = new Set<string>([product.id]);
  const related: PublicProductSummary[] = [];
  for (const item of [...categoryRelated.items, ...featuredRelated.items]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    related.push(item);
    if (related.length === 4) break;
  }

  const bundleCandidate = related.find((item) => item.inStock);
  const bundleRelated = bundleCandidate
    ? await getCachedProductBySlug(bundleCandidate.slug)
    : null;
  const details =
    product.description ??
    product.shortDescription ??
    "Product details will be added soon.";
  const discountMinor = Math.max(
    0,
    ...product.variants.map((variant) =>
      variant.compareAtPriceMinor && variant.compareAtPriceMinor > variant.priceMinor
        ? variant.compareAtPriceMinor - variant.priceMinor
        : 0,
    ),
  );

  return (
    <main className="bg-ink/[0.035]">
      <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-8">
        <ProductJsonLd product={product} nonce={nonce} />
        <BreadcrumbJsonLd
          categoryName={product.categoryName}
          categorySlug={product.categorySlug}
          productName={product.name}
          productSlug={product.slug}
          nonce={nonce}
        />

        <nav
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink/60"
          aria-label="Breadcrumb"
        >
          <Link
            href="/"
            className="inline-flex min-h-11 items-center transition-colors hover:text-shop-cta"
          >
            Home
          </Link>
          <span aria-hidden="true" className="text-ink/30">
            &gt;
          </span>
          <Link
            href="/shop"
            className="inline-flex min-h-11 items-center transition-colors hover:text-shop-cta"
          >
            Products
          </Link>
        </nav>

        <div className="mt-2 space-y-4 sm:space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
            <section className="rounded-2xl border border-ink/10 bg-page p-3 shadow-sm sm:p-5">
              <ProductGallery
                images={product.images}
                productName={product.name}
                discountMinor={discountMinor}
              />
            </section>

            <section className="min-w-0 lg:sticky lg:top-24 lg:rounded-2xl lg:border lg:border-ink/10 lg:bg-page lg:p-6 lg:shadow-sm">
              <ProductPurchasePanel product={product} />
            </section>
          </div>

          {bundleRelated && product.inStock && bundleRelated.inStock ? (
            <FrequentlyBoughtTogether
              product={product}
              related={bundleRelated}
            />
          ) : null}

          <section className="rounded-2xl border border-ink/10 bg-page p-5 shadow-sm sm:p-6">
            <h2 className="inline-flex min-h-10 items-center rounded-lg bg-shop-cta px-4 text-sm font-semibold uppercase tracking-wide text-white">
              Description
            </h2>
            <h3 className="mt-4 text-lg font-semibold">Product Details</h3>
            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink/70">
              {details}
            </p>

            <div className="mt-8 border-t border-ink/10 pt-6">
              <h3 className="text-base font-semibold">At a glance</h3>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                {product.brand ? (
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-[0.12em] text-ink/60">
                      Brand
                    </dt>
                    <dd className="mt-1 text-sm text-ink/75">{product.brand}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs font-medium uppercase tracking-[0.12em] text-ink/60">
                    Category
                  </dt>
                  <dd className="mt-1 text-sm text-ink/75">
                    {product.categoryName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-[0.12em] text-ink/60">
                    Availability
                  </dt>
                  <dd className="mt-1 text-sm text-ink/75">
                    {product.inStock ? "In stock" : "Out of stock"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-[0.12em] text-ink/60">
                    Payment
                  </dt>
                  <dd className="mt-1 text-sm text-ink/75">
                    Cash on Delivery
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-[0.12em] text-ink/60">
                    Delivery
                  </dt>
                  <dd className="mt-1 text-sm text-ink/75">
                    Across Bangladesh
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <RelatedProducts products={related} />
        </div>
      </div>
    </main>
  );
}
