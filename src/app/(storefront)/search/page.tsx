import type { Metadata } from "next";
import { ProductListing } from "@/components/storefront/product-listing";
import { normalizeSearchParams } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Search",
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = normalizeSearchParams(await searchParams);
  const q = params.q?.trim();

  return (
    <ProductListing
      title={q ? `Search results for “${q}”` : "Search products"}
      description={
        q
          ? "Results across the catalogue."
          : "Search chargers, cables, audio, power banks, and more."
      }
      basePath="/search"
      searchParams={params}
      showCategoryFilter
    />
  );
}
