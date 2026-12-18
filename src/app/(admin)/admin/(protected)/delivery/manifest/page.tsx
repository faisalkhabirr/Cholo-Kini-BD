import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/admin/print-button";
import { AlertTriangleIcon, ArrowLeftIcon } from "@/components/ui/icons";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listDeliveryOrders } from "@/modules/orders/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Delivery manifest",
  robots: { index: false, follow: false },
};

export default async function DeliveryManifestPage() {
  await requireCurrentPermission("delivery.view");
  const orders = await listDeliveryOrders();

  const groups = new Map<string, typeof orders>();
  for (const order of orders) {
    const area = order.city ?? order.districtName ?? "Other";
    const list = groups.get(area) ?? [];
    list.push(order);
    groups.set(area, list);
  }

  const total = orders.reduce((sum, order) => sum + order.totalMinor, 0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/admin/delivery" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink/60 underline">
          <ArrowLeftIcon className="h-4 w-4" />
          Delivery
        </Link>
        <PrintButton />
      </div>

      <h1 className="mt-3 font-display text-2xl sm:text-3xl">Delivery manifest</h1>
      <p className="mt-1 text-sm text-ink/60">
        {orders.length} order{orders.length === 1 ? "" : "s"} ·{" "}
        {formatBdt(total)} COD · generated {formatDhakaDateTime(new Date())}
      </p>

      {orders.length === 0 ? (
        <p className="mt-8 text-sm text-ink/60">No confirmed or ready orders.</p>
      ) : (
        <div className="mt-6 space-y-6">
          {[...groups.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([district, districtOrders]) => {
              const cod = districtOrders.reduce((sum, order) => sum + order.totalMinor, 0);
              return (
                <section key={district}>
                  <h2 className="font-display text-xl">
                    {district} · {districtOrders.length} · {formatBdt(cod)}
                  </h2>
                  <div className="mt-2 w-full max-w-full overflow-x-auto rounded-xl border border-line bg-surface"><table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-line">
                        <th className="py-2 pr-2">Order</th>
                        <th className="py-2 pr-2">Customer</th>
                        <th className="py-2 pr-2">Phone</th>
                        <th className="py-2 pr-2">Address</th>
                        <th className="py-2 pr-2">Items</th>
                        <th className="py-2 pr-2 text-right">COD</th>
                        <th className="py-2 text-right">Deadline</th>
                      </tr>
                    </thead>
                    <tbody>
                      {districtOrders.map((order) => (
                        <tr key={order.id} className="border-b border-line/70 align-top">
                          <td className="py-2 pr-2 font-medium">{order.orderNumber}</td>
                          <td className="py-2 pr-2">{order.customerName}</td>
                          <td className="py-2 pr-2">{order.customerPhone}</td>
                          <td className="py-2 pr-2">
                            {order.addressLine}
                            {order.city ? (
                              <>
                                , {order.city}
                                {order.postcode ? ` ${order.postcode}` : ""}
                              </>
                            ) : (
                              <>
                                {order.area ? `, ${order.area}` : ""}
                                {order.upazilaName || order.districtName
                                  ? `, ${[order.upazilaName, order.districtName].filter(Boolean).join(", ")}`
                                  : ""}
                                {order.postcode ? ` ${order.postcode}` : ""}
                                {order.landmark ? ` · ${order.landmark}` : ""}
                              </>
                            )}
                            {order.shippingMismatch ? (
                              <span className="mt-1 flex items-center gap-1 text-xs font-medium text-danger">
                                <AlertTriangleIcon className="h-3.5 w-3.5" />
                                Verify area
                              </span>
                            ) : null}
                            {order.customerNote ? (
                              <span className="block text-ink/60">
                                Note: {order.customerNote}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2 pr-2">{order.itemCount}</td>
                          <td className="py-2 pr-2 text-right">
                            {formatBdt(order.totalMinor)}
                          </td>
                          <td className="py-2 text-right">
                            {order.shipBy ? formatDhakaDateTime(order.shipBy) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </section>
              );
            })}
        </div>
      )}
    </main>
  );
}
