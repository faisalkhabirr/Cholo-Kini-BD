import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductListing } from "@/components/storefront/product-listing";
import { normalizeSearchParams } from "@/lib/search-params";
import { listPublicCategories } from "@/modules/catalog/public";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const categories = await listPublicCategories();
  const category = categories.find((item) => item.slug === slug);

  if (!category) {
    return { title: "Category not found", robots: { index: false } };
  }

  return {
    title: category.name,
    description: `Shop ${category.name.toLowerCase()} at Cholo Kini. Cash on Delivery across Bangladesh.`,
    alternates: { canonical: `/category/${category.slug}` },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const categories = await listPublicCategories();
  const category = categories.find((item) => item.slug === slug);

  if (!category) {
    notFound();
  }

  return (
    <ProductListing
      title={category.name}
      description={`${category.name} selected for everyday use. Cash on Delivery available.`}
      basePath={`/category/${category.slug}`}
      searchParams={normalizeSearchParams(await searchParams)}
      fixedCategory={category.slug}
    />
  );
}
