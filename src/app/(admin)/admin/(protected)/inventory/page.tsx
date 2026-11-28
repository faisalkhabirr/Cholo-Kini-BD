import Link from "next/link";
import { formatDhakaDateTime } from "@/lib/datetime";
import { normalizeSearchParams } from "@/lib/search-params";
import { requireCurrentPermission } from "@/modules/auth/server";
import {
  inventoryListQuerySchema,
  type InventoryListQuery,
} from "@/modules/inventory/schemas";
import { listInventoryAdmin } from "@/modules/inventory/service";

export const dynamic = "force-dynamic";

function pageHref(input: {
  page: number;
  q?: string;
  lowStock?: InventoryListQuery["lowStock"];
}) {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.lowStock) params.set("lowStock", input.lowStock);
  if (input.page > 1) params.set("page", String(input.page));
  const query = params.toString();
  return query ? `/admin/inventory?${query}` : "/admin/inventory";
}

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCurrentPermission("inventory.view");
  const raw = normalizeSearchParams(await searchParams);
  const q = raw.q?.trim() || undefined;
  const lowStock = raw.lowStock === "true" || raw.lowStock === "false"
    ? raw.lowStock
    : undefined;
  const requestedPage = Number(raw.page ?? "1");
  const page =
    Number.isFinite(requestedPage) && requestedPage > 0 ? Math.floor(requestedPage) : 1;

  const result = await listInventoryAdmin(
    inventoryListQuerySchema.parse({ q, lowStock, page, pageSize: 50 }),
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div>
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
          Stock
        </p>
        <h1 className="mt-2 font-display text-4xl">Inventory</h1>
        <p className="mt-2 text-sm text-ink/60">
          Staff-only counts. Customers only ever see In Stock / Out of Stock.
        </p>
      </div>

      <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label htmlFor="q" className="text-xs font-medium text-ink/60">
            Search
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q ?? ""}
            placeholder="SKU, product, or variant"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor="lowStock" className="text-xs font-medium text-ink/60">
            Stock level
          </label>
          <select
            id="lowStock"
            name="lowStock"
            defaultValue={lowStock ?? ""}
            className="mt-1 h-11 rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">All</option>
            <option value="true">Low stock</option>
            <option value="false">Above threshold</option>
          </select>
        </div>
        <button
          type="submit"
          className="h-11 rounded-lg border border-line px-5 text-sm font-medium"
        >
          Filter
        </button>
        {q || lowStock ? (
          <Link
            href="/admin/inventory"
            className="inline-flex h-11 items-center px-2 text-sm underline text-ink/60"
          >
            Clear
          </Link>
        ) : null}
      </form>

      <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
            <tr>
              <th className="px-4 py-3">Variant</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">On hand</th>
              <th className="px-4 py-3 text-right">Reserved</th>
              <th className="px-4 py-3 text-right">Available</th>
              <th className="px-4 py-3 text-right">Threshold</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-ink/60">
                  No inventory matches this filter.
                </td>
              </tr>
            ) : (
              result.items.map((item) => (
                <tr key={item.variantId} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{item.productName}</p>
                    <p className="text-xs text-ink/60">
                      {item.variantTitle} · {item.sku}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full border border-line px-2 py-1 text-xs">
                      {item.productStatus}
                    </span>
                    {!item.variantActive ? (
                      <span className="ml-1 text-xs text-ink/60">inactive</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right">{item.onHand}</td>
                  <td className="px-4 py-3 text-right">{item.reserved}</td>
                  <td className="px-4 py-3 text-right">
                    <span
                      className={
                        item.isLowStock ? "font-medium text-danger" : undefined
                      }
                    >
                      {item.available}
                    </span>
                    {item.isLowStock ? (
                      <span className="ml-2 rounded-full border border-danger/30 px-2 py-0.5 text-[11px] text-danger">
                        Low
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right text-ink/60">
                    {item.lowStockThreshold}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink/60">
                    {formatDhakaDateTime(item.updatedAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/inventory/${item.variantId}`}
                      className="text-sm underline"
                    >
                      History
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink/60">
        <p>
          {result.total} variant{result.total === 1 ? "" : "s"}
          {result.pageCount > 1 ? ` · page ${result.page} of ${result.pageCount}` : ""}
        </p>
        {result.pageCount > 1 ? (
          <div className="flex items-center gap-2">
            {result.page > 1 ? (
              <Link
                href={pageHref({ page: result.page - 1, q, lowStock })}
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4"
              >
                Previous
              </Link>
            ) : null}
            {result.page < result.pageCount ? (
              <Link
                href={pageHref({ page: result.page + 1, q, lowStock })}
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4"
              >
                Next
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
