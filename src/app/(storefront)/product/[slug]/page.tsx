import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BreadcrumbJsonLd, ProductJsonLd } from "@/components/product/product-jsonld";
import { ProductGallery } from "@/components/product/product-gallery";
import { ProductPurchasePanel } from "@/components/product/product-purchase-panel";
import { getCspNonce } from "@/lib/csp-nonce";
import { getCachedProductBySlug } from "@/modules/catalog/cached";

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
    `${product.name} at Cholo Kini. Cash on Delivery across Bangladesh.`;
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

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <ProductJsonLd product={product} nonce={nonce} />
      <BreadcrumbJsonLd
        categoryName={product.categoryName}
        categorySlug={product.categorySlug}
        productName={product.name}
        productSlug={product.slug}
        nonce={nonce}
      />

      <nav className="text-sm text-ink/60" aria-label="Breadcrumb">
        <Link href="/shop" className="hover:text-ink">Shop</Link>
        <span className="mx-2">/</span>
        <Link href={`/category/${product.categorySlug}`} className="hover:text-ink">
          {product.categoryName}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink/70">{product.name}</span>
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <ProductGallery images={product.images} productName={product.name} />
        <div className="lg:pt-4">
          <ProductPurchasePanel product={product} />

          {product.description ? (
            <div className="mt-10 border-t border-line pt-6">
              <h2 className="text-sm font-medium">Details</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-ink/60">
                {product.description}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
