import type { Metadata } from "next";
import { ProductListing } from "@/components/storefront/product-listing";
import { normalizeSearchParams } from "@/lib/search-params";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "All products",
  description: "Browse imported accessories with Cash on Delivery across Bangladesh.",
  alternates: { canonical: "/shop" },
};

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = normalizeSearchParams(await searchParams);

  return (
    <ProductListing
      title="All products"
      description="Everyday accessories, imported and delivered across Bangladesh."
      basePath="/shop"
      searchParams={params}
      showCategoryFilter
    />
  );
}
