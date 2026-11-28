import Link from "next/link";

type Category = { id: string; name: string; slug: string };

type FilterValues = {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: string;
  sort?: string;
};

function FilterForm({
  action,
  categories,
  brands,
  values,
  showCategory,
  prefix,
}: {
  action: string;
  categories: Category[];
  brands: string[];
  values: FilterValues;
  showCategory: boolean;
  prefix: string;
}) {
  return (
    <form action={action} method="get" className="space-y-5">
      {values.sort ? <input type="hidden" name="sort" value={values.sort} /> : null}

      <div>
        <label htmlFor={`${prefix}-q`} className="text-xs font-medium text-ink/60">
          Search
        </label>
        <input
          id={`${prefix}-q`}
          name="q"
          type="search"
          defaultValue={values.q ?? ""}
          placeholder="Search products"
          className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
        />
      </div>

      {showCategory ? (
        <div>
          <label htmlFor={`${prefix}-category`} className="text-xs font-medium text-ink/60">
            Category
          </label>
          <select
            id={`${prefix}-category`}
            name="category"
            defaultValue={values.category ?? ""}
            className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div>
        <label htmlFor={`${prefix}-brand`} className="text-xs font-medium text-ink/60">
          Brand
        </label>
        <select
          id={`${prefix}-brand`}
          name="brand"
          defaultValue={values.brand ?? ""}
          className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
        >
          <option value="">All brands</option>
          {brands.map((brand) => (
            <option key={brand} value={brand}>
              {brand}
            </option>
          ))}
        </select>
      </div>

      <div>
        <p className="text-xs font-medium text-ink/60">Price (৳)</p>
        <div className="mt-1 flex items-center gap-2">
          <input
            aria-label="Minimum price"
            name="minPrice"
            type="number"
            min="0"
            step="1"
            defaultValue={values.minPrice ?? ""}
            placeholder="Min"
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          />
          <span className="text-ink/60">–</span>
          <input
            aria-label="Maximum price"
            name="maxPrice"
            type="number"
            min="0"
            step="1"
            defaultValue={values.maxPrice ?? ""}
            placeholder="Max"
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="inStock"
          value="true"
          defaultChecked={values.inStock === "true"}
        />
        In stock only
      </label>

      <div className="flex gap-2">
        <button type="submit" className="h-10 flex-1 rounded-lg bg-ink text-sm text-paper">
          Apply
        </button>
        <Link
          href={action}
          className="flex h-10 items-center rounded-lg border border-line px-3 text-sm"
        >
          Reset
        </Link>
      </div>
    </form>
  );
}

export function FilterPanel({
  action,
  categories,
  brands,
  values,
  showCategory,
}: {
  action: string;
  categories: Category[];
  brands: string[];
  values: FilterValues;
  showCategory: boolean;
}) {
  return (
    <>
      <aside className="hidden w-56 shrink-0 lg:block">
        <FilterForm
          action={action}
          categories={categories}
          brands={brands}
          values={values}
          showCategory={showCategory}
          prefix="desktop"
        />
      </aside>

      <details className="mb-6 rounded-xl border border-line bg-surface p-4 lg:hidden">
        <summary className="cursor-pointer text-sm font-medium">Filters</summary>
        <div className="mt-4">
          <FilterForm
            action={action}
            categories={categories}
            brands={brands}
            values={values}
            showCategory={showCategory}
            prefix="mobile"
          />
        </div>
      </details>
    </>
  );
}
