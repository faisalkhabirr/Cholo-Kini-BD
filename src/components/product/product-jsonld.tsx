import { env } from "@/lib/env";
import type { PublicProductDetail } from "@/modules/catalog/public";

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function ProductJsonLd({
  product,
  nonce,
}: {
  product: PublicProductDetail;
  nonce?: string;
}) {
  const base = env.APP_URL.replace(/\/+$/, "");
  const url = `${base}/product/${product.slug}`;

  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: product.images.map((image) => image.zoomUrl),
    description: product.shortDescription ?? product.description ?? undefined,
    sku: product.variants[0]?.sku,
    brand: product.brand
      ? {
          "@type": "Brand",
          name: product.brand,
        }
      : undefined,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "BDT",
      lowPrice: (product.minPriceMinor / 100).toFixed(2),
      highPrice: (product.maxPriceMinor / 100).toFixed(2),
      offerCount: product.variants.length,
      availability: product.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url,
    },
  };

  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: safeJson(data) }}
    />
  );
}

export function BreadcrumbJsonLd({
  categoryName,
  categorySlug,
  productName,
  productSlug,
  nonce,
}: {
  categoryName: string;
  categorySlug: string;
  productName: string;
  productSlug: string;
  nonce?: string;
}) {
  const base = env.APP_URL.replace(/\/+$/, "");
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: base },
      { "@type": "ListItem", position: 2, name: "Shop", item: `${base}/shop` },
      {
        "@type": "ListItem",
        position: 3,
        name: categoryName,
        item: `${base}/category/${categorySlug}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: productName,
        item: `${base}/product/${productSlug}`,
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: safeJson(data) }}
    />
  );
}
