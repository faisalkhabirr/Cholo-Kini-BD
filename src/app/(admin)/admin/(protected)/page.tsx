import Link from "next/link";
import { OrderStatusBadge } from "@/components/admin/order-status-badge";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import { hasPermission, ROLE_LABELS } from "@/modules/auth/permissions";
import { requireCurrentUser } from "@/modules/auth/server";
import {
  getOrderStatusCounts,
  listOrdersAdmin,
} from "@/modules/orders/service";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const user = await requireCurrentUser();
  const [counts, recent] = await Promise.all([
    getOrderStatusCounts(user),
    listOrdersAdmin({ page: 1, pageSize: 5 }, user),
  ]);

  const cards =
    user.role === "WORKER"
      ? [
          {
            label: "To dispatch",
            value: counts.confirmed + counts.ready,
            hint: "Confirmed and ready orders",
          },
          { label: "Shipped", value: counts.shipped, hint: "Waiting for delivery" },
          { label: "Delivered", value: counts.delivered, hint: "All time" },
          { label: "Failed / returned", value: counts.failed + counts.returned, hint: "Needs attention" },
        ]
      : [
          {
            label: "Pending queue",
            value: counts.pending + counts.contacted,
            hint: "Needs a confirmation call",
          },
          {
            label: "To dispatch",
            value: counts.confirmed + counts.ready,
            hint: "Within the 72-hour deadline",
          },
          { label: "Shipped", value: counts.shipped, hint: "In transit" },
          { label: "Delivered", value: counts.delivered, hint: "All time" },
        ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
            Staff portal
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl">Dashboard</h1>
          <p className="mt-2 text-sm text-ink/60">
            {user.name} · {ROLE_LABELS[user.role]}
          </p>
        </div>
        {hasPermission(user.role, "orders.view") ? (
          <Link
            href="/admin/orders"
            className="inline-flex h-11 items-center rounded-lg bg-ink px-5 text-sm font-medium text-paper"
          >
            Open order queue
          </Link>
        ) : null}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-ink/60">
              {card.label}
            </p>
            <p className="mt-2 font-display text-4xl">{card.value}</p>
            <p className="mt-1 text-xs text-ink/60">{card.hint}</p>
          </div>
        ))}
      </div>

      <section className="mt-8" aria-labelledby="recent-orders-heading">
        <div className="flex items-end justify-between gap-4">
          <h2 id="recent-orders-heading" className="font-display text-2xl">
            Recent orders
          </h2>
          <Link href="/admin/orders" className="inline-flex min-h-11 items-center text-sm underline">
            View all
          </Link>
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Placed</th>
              </tr>
            </thead>
            <tbody>
              {recent.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-ink/60">
                    No orders yet. New orders will appear here automatically.
                  </td>
                </tr>
              ) : (
                recent.items.map((order) => (
                  <tr key={order.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/admin/orders/${order.id}`} className="inline-flex min-h-11 items-center font-medium underline">
                        {order.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p>{order.customerName}</p>
                      <p className="text-xs text-ink/60">{order.districtName}</p>
                    </td>
                    <td className="px-4 py-3">{formatBdt(order.totalMinor)}</td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-ink/60">
                      {formatDhakaDateTime(order.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="shortcuts-heading">
        <h2 id="shortcuts-heading" className="font-display text-2xl">
          Tools
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {hasPermission(user.role, "products.view") ? (
            <Link
              href="/admin/products"
              className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
            >
              <p className="font-medium">Products</p>
              <p className="mt-1 text-sm text-ink/60">
                Catalogue, variants, images, publishing.
              </p>
            </Link>
          ) : null}
          {hasPermission(user.role, "delivery.view") ? (
            <Link
              href="/admin/delivery"
              className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
            >
              <p className="font-medium">Delivery</p>
              <p className="mt-1 text-sm text-ink/60">
                Confirmed/ready by district, CSV, bulk ship.
              </p>
            </Link>
          ) : null}
          {hasPermission(user.role, "inventory.view") ? (
            <Link
              href="/admin/inventory"
              className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
            >
              <p className="font-medium">Inventory</p>
              <p className="mt-1 text-sm text-ink/60">
                On-hand, reserved, low stock, and ledger.
              </p>
            </Link>
          ) : null}
          {hasPermission(user.role, "categories.manage") ? (
            <Link
              href="/admin/categories"
              className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
            >
              <p className="font-medium">Categories</p>
              <p className="mt-1 text-sm text-ink/60">Organise the catalogue.</p>
            </Link>
          ) : null}
          {hasPermission(user.role, "reports.view") ? (
            <Link
              href="/admin/reports"
              className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
            >
              <p className="font-medium">Reports</p>
              <p className="mt-1 text-sm text-ink/60">
                Orders, revenue, top products, low stock.
              </p>
            </Link>
          ) : null}
          {hasPermission(user.role, "emails.manage") ? (
            <Link
              href="/admin/emails"
              className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
            >
              <p className="font-medium">Emails</p>
              <p className="mt-1 text-sm text-ink/60">
                Outbox status, retries, and resend.
              </p>
            </Link>
          ) : null}
        </div>
      </section>
    </main>
  );
}
