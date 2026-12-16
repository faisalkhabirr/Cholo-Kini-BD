import Link from "next/link";
import { OrderStatusBadge, ORDER_STATUS_LABELS } from "@/components/admin/order-status-badge";
import { normalizeSearchParams } from "@/lib/search-params";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import { requireCurrentPermission } from "@/modules/auth/server";
import {
  getOrderStatusCounts,
  listOrdersAdmin,
} from "@/modules/orders/service";
import {
  FULFILMENT_STATUSES,
  ORDER_STATUSES,
  type OrderStatus,
} from "@/modules/orders/state-machine";
import { parseOrderStatus } from "@/modules/orders/schemas";

export const dynamic = "force-dynamic";

const TAB_ORDER: OrderStatus[] = [
  "pending",
  "contacted",
  "confirmed",
  "ready",
  "shipped",
  "delivered",
  "failed",
  "returned",
  "cancelled",
  "expired",
];

function pageHref(input: {
  page: number;
  q?: string;
  status?: OrderStatus;
}) {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.status) params.set("status", input.status);
  if (input.page > 1) params.set("page", String(input.page));
  const query = params.toString();
  return query ? `/admin/orders?${query}` : "/admin/orders";
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireCurrentPermission("orders.view");
  const params = normalizeSearchParams(await searchParams);
  const q = params.q?.trim() || undefined;
  const status = parseOrderStatus(params.status);
  const requestedPage = Number(params.page ?? "1");
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.floor(requestedPage) : 1;

  const [result, counts] = await Promise.all([
    listOrdersAdmin({ q, status, page, pageSize: 25 }, user),
    getOrderStatusCounts(user),
  ]);

  const visibleTabs =
    user.role === "WORKER"
      ? TAB_ORDER.filter((item) =>
          (FULFILMENT_STATUSES as readonly string[]).includes(item),
        )
      : TAB_ORDER;

  const allCount = ORDER_STATUSES.reduce((sum, item) => sum + counts[item], 0);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent sm:text-sm">
            Fulfilment
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl">Orders</h1>
          <p className="mt-2 text-sm text-ink/60">
            {user.role === "WORKER"
              ? "Confirmed through returned orders only."
              : "Every order, newest first. Live updates arrive automatically."}
          </p>
        </div>
      </div>

      <div className="-mx-4 mt-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <nav aria-label="Order status" className="flex min-w-max gap-1 border-b border-line">
          <Link
            href={pageHref({ page: 1, q })}
            className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm ${
              status
                ? "border-transparent text-ink/60 hover:text-ink"
                : "border-ink font-medium text-ink"
            }`}
          >
            All <span className="ml-1.5 text-xs text-ink/60">{allCount}</span>
          </Link>
          {visibleTabs.map((item) => (
            <Link
              key={item}
              href={pageHref({ page: 1, q, status: item })}
              className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm ${
                status === item
                  ? "border-ink font-medium text-ink"
                  : "border-transparent text-ink/60 hover:text-ink"
              }`}
            >
              {ORDER_STATUS_LABELS[item]}
              <span className="ml-1.5 text-xs text-ink/60">{counts[item]}</span>
            </Link>
          ))}
        </nav>
      </div>

      <form method="get" className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <div className="min-w-0">
          <label htmlFor="q" className="text-xs font-medium text-ink/60">
            Search
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Order number, phone, or name"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base sm:text-sm"
          />
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-lg border border-line px-5 text-sm font-medium"
        >
          Search
        </button>
        {q || status ? (
          <Link
            href="/admin/orders"
            className="inline-flex min-h-11 items-center justify-center px-2 text-sm text-ink/60 underline"
          >
            Clear
          </Link>
        ) : null}
      </form>

      {result.items.length === 0 ? (
        <p className="mt-5 rounded-xl border border-line bg-surface px-4 py-12 text-center text-sm text-ink/60">
          No orders match this view yet.
        </p>
      ) : (
        <>
          <div className="mt-4 space-y-3 lg:hidden">
            {result.items.map((order) => (
              <article
                key={order.id}
                className="rounded-xl border border-line bg-surface p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
                  >
                    {order.orderNumber}
                  </Link>
                  <OrderStatusBadge status={order.status} />
                </div>
                <p className="text-sm font-medium">{order.customerName}</p>
                <p className="text-xs text-ink/60">
                  {order.customerPhone} · {order.city ?? order.districtName ?? "—"}
                </p>
                {order.shippingMismatch ? (
                  <p className="mt-2 inline-flex rounded-full border border-danger/30 bg-danger/5 px-2 py-1 text-[11px] text-danger">
                    Verify area
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {order.itemCount} item{order.itemCount === 1 ? "" : "s"}
                  </span>
                  <span className="font-medium">{formatBdt(order.totalMinor)}</span>
                </div>
                <p className="mt-1 text-xs text-ink/60">
                  Placed {formatDhakaDateTime(order.createdAt)}
                </p>
              </article>
            ))}
          </div>

          <div className="mt-5 hidden overflow-x-auto rounded-xl border border-line bg-surface lg:block">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">District</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Placed</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((order) => (
                  <tr key={order.id} className="border-b border-line last:border-0 hover:bg-sand/20">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p>{order.customerName}</p>
                      <p className="text-xs text-ink/60">{order.customerPhone}</p>
                    </td>
                    <td className="px-4 py-3 text-ink/70">
                      {order.city ?? order.districtName ?? "—"}
                      {order.shippingMismatch ? (
                        <span className="ml-2 inline-flex rounded-full border border-danger/30 bg-danger/5 px-2 py-0.5 text-[11px] text-danger">
                          Verify area
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">{order.itemCount}</td>
                    <td className="px-4 py-3">{formatBdt(order.totalMinor)}</td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-ink/60">
                      {formatDhakaDateTime(order.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink/60">
        <p>
          {result.total} order{result.total === 1 ? "" : "s"}
          {result.pageCount > 1 ? ` · page ${result.page} of ${result.pageCount}` : ""}
        </p>
        {result.pageCount > 1 ? (
          <div className="flex items-center gap-2">
            {result.page > 1 ? (
              <Link
                href={pageHref({ page: result.page - 1, q, status })}
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4"
              >
                Previous
              </Link>
            ) : null}
            {result.page < result.pageCount ? (
              <Link
                href={pageHref({ page: result.page + 1, q, status })}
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
