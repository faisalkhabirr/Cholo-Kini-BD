import Link from "next/link";
import { hasPermission } from "@/modules/auth/permissions";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listCategories, listProductsAdmin } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; categoryId?: string }>;
}) {
  const user = await requireCurrentPermission("products.view");
  const params = await searchParams;
  const status = ["DRAFT", "ACTIVE", "ARCHIVED"].includes(params.status ?? "")
    ? (params.status as "DRAFT" | "ACTIVE" | "ARCHIVED")
    : undefined;

  const [products, categories] = await Promise.all([
    listProductsAdmin({
      q: params.q,
      status,
      categoryId: params.categoryId,
    }),
    listCategories(),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
            Catalogue
          </p>
          <h1 className="mt-2 font-display text-4xl">Products</h1>
        </div>
        {hasPermission(user.role, "products.manage") ? (
          <Link
            href="/admin/products/new"
            className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper"
          >
            New product
          </Link>
        ) : null}
      </div>

      <form className="mt-8 flex flex-wrap items-end gap-3" method="get">
        <div className="min-w-56 flex-1">
          <label htmlFor="q" className="text-xs font-medium text-ink/60">
            Search
          </label>
          <input
            id="q"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, brand, or slug"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="status" className="text-xs font-medium text-ink/60">
            Status
          </label>
          <select
            id="status"
            name="status"
            defaultValue={params.status ?? ""}
            className="mt-1 h-11 rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">All</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
        <div>
          <label htmlFor="categoryId" className="text-xs font-medium text-ink/60">
            Category
          </label>
          <select
            id="categoryId"
            name="categoryId"
            defaultValue={params.categoryId ?? ""}
            className="mt-1 h-11 rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">All</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="h-11 rounded-lg border border-line px-4 text-sm">
          Filter
        </button>
      </form>

      <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Availability</th>
              <th className="px-4 py-3">Featured</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {products.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-ink/60">
                  No products yet.
                </td>
              </tr>
            ) : (
              products.map((product) => (
                <tr key={product.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{product.name}</p>
                    <p className="text-xs text-ink/60">{product.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-ink/70">{product.categoryName ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full border border-line px-2 py-1 text-xs">
                      {product.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2 py-1 text-xs font-medium ${
                        product.inStock
                          ? "border-success/30 bg-success/5 text-success"
                          : "border-danger/30 bg-danger/5 text-danger"
                      }`}
                    >
                      {product.inStock
                        ? `In stock · ${product.availableStock}`
                        : "Out of stock"}
                    </span>
                  </td>
                  <td className="px-4 py-3">{product.isFeatured ? "Yes" : "—"}</td>
                  <td className="px-4 py-3 text-ink/60">
                    {product.updatedAt.toLocaleDateString("en-BD")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="text-sm underline"
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
