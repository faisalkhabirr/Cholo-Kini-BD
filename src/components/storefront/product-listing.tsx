import { FilterPanel } from "./filter-panel";
import { Pagination } from "./pagination";
import { ProductGrid } from "./product-grid";
import { SortSelect } from "./sort-select";
import {
  getCachedBrands,
  getCachedCategories,
  getCachedProductList,
} from "@/modules/catalog/cached";
import { publicProductQuerySchema } from "@/modules/catalog/schemas";

export async function ProductListing({
  title,
  description,
  basePath,
  searchParams,
  fixedCategory,
  showCategoryFilter = false,
}: {
  title: string;
  description?: string;
  basePath: string;
  searchParams: Record<string, string | undefined>;
  fixedCategory?: string;
  showCategoryFilter?: boolean;
}) {
  const parsed = publicProductQuerySchema.safeParse({
    ...searchParams,
    category: fixedCategory ?? searchParams.category,
  });
  const query = parsed.success
    ? parsed.data
    : publicProductQuerySchema.parse({ sort: "newest" });

  const [result, categories, brands] = await Promise.all([
    getCachedProductList({
      ...query,
      category: fixedCategory ?? query.category,
    }),
    getCachedCategories(),
    getCachedBrands(),
  ]);

  const filterValues = {
    ...searchParams,
    category: fixedCategory ?? searchParams.category,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    inStock: query.inStock,
    sort: query.sort,
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-2xl">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
          Cholo Kini
        </p>
        <h1 className="mt-3 font-display text-4xl sm:text-5xl">{title}</h1>
        {description ? (
          <p className="mt-4 text-sm leading-6 text-ink/60">{description}</p>
        ) : null}
      </div>

      <div className="mt-8 flex flex-col gap-8 lg:flex-row">
        <FilterPanel
          action={basePath}
          categories={categories}
          brands={brands}
          values={filterValues}
          showCategory={showCategoryFilter}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink/60">
              {result.total} {result.total === 1 ? "product" : "products"}
            </p>
            <SortSelect value={query.sort} searchParams={searchParams} />
          </div>

          <div className="mt-6">
            <h2 className="sr-only">Products</h2>
            <ProductGrid products={result.items} priorityCount={4} />
          </div>

          <Pagination
            basePath={basePath}
            searchParams={searchParams}
            page={result.page}
            pageCount={result.pageCount}
          />
        </div>
      </div>
    </main>
  );
}
