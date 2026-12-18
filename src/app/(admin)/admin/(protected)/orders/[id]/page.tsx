import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderActions } from "@/components/admin/order-actions";
import { OrderCustomerForm } from "@/components/admin/order-customer-form";
import { OrderNoteForm } from "@/components/admin/order-note-form";
import {
  OrderStatusBadge,
  ORDER_STATUS_LABELS,
} from "@/components/admin/order-status-badge";
import { PrintButton } from "@/components/admin/print-button";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { ShipByExtension } from "@/components/admin/ship-by-extension";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import { shippingMethodLabel } from "@/lib/shipping";
import { displayVariantTitle } from "@/lib/variant-title";
import { hasPermission } from "@/modules/auth/permissions";
import { requireCurrentPermission } from "@/modules/auth/server";
import { getOrderAdmin } from "@/modules/orders/service";
import { allowedStaffTransitions } from "@/modules/orders/state-machine";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order detail",
  robots: { index: false, follow: false },
};

function metaText(metadata: Record<string, unknown>, key: string): string | null {
  const value = metadata[key];
  return typeof value === "string" && value ? value : null;
}

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireCurrentPermission("orders.view");
  const { id } = await params;
  const order = await getOrderAdmin(id, user);

  if (!order) {
    notFound();
  }

  const transitions = allowedStaffTransitions(user.role, order.status);
  const showShipBy =
    order.shipBy && (order.status === "confirmed" || order.status === "ready");
  const canExtend =
    Boolean(order.shipBy) &&
    (order.status === "confirmed" || order.status === "ready") &&
    !order.shipByExtendedAt &&
    hasPermission(user.role, "orders.extend_ship_by");
  const canEditCustomer =
    hasPermission(user.role, "orders.edit_customer") &&
    (order.status === "pending" ||
      order.status === "contacted" ||
      order.status === "confirmed" ||
      order.status === "ready");

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/orders" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink/60 underline print:hidden">
            <ArrowLeftIcon className="h-4 w-4" />
            Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="break-all font-display text-3xl sm:text-4xl">{order.orderNumber}</h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="mt-2 text-sm text-ink/60">
            Placed {formatDhakaDateTime(order.createdAt)} · {order.itemCount} unit
            {order.itemCount === 1 ? "" : "s"} · {formatBdt(order.totalMinor)}
          </p>
        </div>
        <PrintButton />
      </div>

      {showShipBy ? (
        <div className="mt-4 rounded-xl border border-accent/30 bg-accent/5 p-4 text-sm text-accent print:hidden">
          Dispatch deadline: {formatDhakaDateTime(order.shipBy!)}. Confirmed orders
          must ship within 72 hours.
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-2 min-w-0 space-y-8 lg:order-1">
          <section aria-labelledby="customer-heading" className="min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5">
            <h2 id="customer-heading" className="font-display text-2xl">
              Customer
            </h2>
            <p className="mt-3 font-medium">{order.customerName}</p>
            <p className="mt-1 text-sm">
              <a
                href={`tel:${order.customerPhone}`}
                className="inline-flex min-h-11 items-center underline"
              >
                {order.customerPhone}
              </a>
            </p>
            {order.customerEmail ? (
              <p className="mt-1 break-all text-sm text-ink/60">{order.customerEmail}</p>
            ) : null}

            <p className="mt-4 text-sm leading-7 text-ink/70">
              {order.addressLine}
              {order.city ? (
                <>
                  <br />
                  {order.city}
                  {order.postcode ? ` ${order.postcode}` : ""}
                </>
              ) : (
                <>
                  {order.area ? `, ${order.area}` : ""}
                  <br />
                  {[order.upazilaName, order.districtName, order.divisionName]
                    .filter(Boolean)
                    .join(", ")}
                  {order.postcode ? ` ${order.postcode}` : ""}
                  {order.landmark ? (
                    <>
                      <br />
                      Landmark: {order.landmark}
                    </>
                  ) : null}
                </>
              )}
            </p>

            {order.shippingMethod ? (
              <p className="mt-3 text-sm text-ink/70">
                Shipping: <strong>{shippingMethodLabel(order.shippingMethod) ?? order.shippingMethod}</strong>
              </p>
            ) : null}

            {order.shippingMismatch ? (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs font-medium leading-5 text-danger"
              >
                City / shipping mismatch — verify the delivery area on the confirmation call.
              </p>
            ) : null}

            {canEditCustomer ? (
              <OrderCustomerForm
                order={{
                  id: order.id,
                  version: order.version,
                  customerName: order.customerName,
                  customerPhone: order.customerPhone,
                  customerEmail: order.customerEmail,
                  addressLine: order.addressLine,
                  city: order.city ?? order.districtName,
                  postcode: order.postcode,
                }}
              />
            ) : null}

            {order.customerNote ? (
              <div className="mt-4 rounded-lg border border-line bg-paper p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-ink/60">
                  Customer note
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink/70">
                  {order.customerNote}
                </p>
              </div>
            ) : null}
            {order.adminNote ? (
              <div className="mt-3 rounded-lg border border-line bg-paper p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-ink/60">
                  Admin note
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink/70">
                  {order.adminNote}
                </p>
              </div>
            ) : null}
          </section>

          <section aria-labelledby="items-heading">
            <h2 id="items-heading" className="font-display text-2xl">
              Items
            </h2>
            <ul className="mt-3 space-y-3 sm:hidden">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-line bg-surface p-4 text-sm"
                >
                  <p className="font-medium">{item.productName}</p>
                  {displayVariantTitle(item.variantTitle) ? (
                    <p className="text-xs text-ink/60">
                      {displayVariantTitle(item.variantTitle)}
                    </p>
                  ) : null}
                  <p className="mt-1 break-all text-xs text-ink/60">SKU: {item.sku}</p>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="text-xs text-ink/60">
                      {item.qty} × {formatBdt(item.unitPriceMinor)}
                    </span>
                    <span className="font-medium">{formatBdt(item.lineTotalMinor)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 hidden overflow-x-auto rounded-xl border border-line bg-surface sm:block">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Qty</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3 text-right">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-medium">{item.productName}</p>
                        {displayVariantTitle(item.variantTitle) ? (
                          <p className="text-xs text-ink/60">
                            {displayVariantTitle(item.variantTitle)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-ink/60">{item.sku}</td>
                      <td className="px-4 py-3">{item.qty}</td>
                      <td className="px-4 py-3">{formatBdt(item.unitPriceMinor)}</td>
                      <td className="px-4 py-3 text-right">
                        {formatBdt(item.lineTotalMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatBdt(order.subtotalMinor)}</span>
              </div>
              <div className="mt-2 flex justify-between">
                <span>{shippingMethodLabel(order.shippingMethod) ?? "Delivery"}</span>
                <span>
                  {order.deliveryFeeMinor === 0
                    ? "Free"
                    : formatBdt(order.deliveryFeeMinor)}
                </span>
              </div>
              {order.discountMinor > 0 ? (
                <div className="mt-2 flex justify-between">
                  <span>Discount</span>
                  <span>−{formatBdt(order.discountMinor)}</span>
                </div>
              ) : null}
              <div className="mt-2 flex justify-between border-t border-line pt-2 text-base font-medium">
                <span>Total</span>
                <span>{formatBdt(order.totalMinor)}</span>
              </div>
              <p className="mt-2 text-xs text-ink/60">
                {order.paymentMethod.toUpperCase()} · {order.paymentStatus}
              </p>
            </div>
          </section>

          <section aria-labelledby="timeline-heading">
            <h2 id="timeline-heading" className="font-display text-2xl">
              Timeline
            </h2>
            <ol className="mt-3 space-y-3">
              {order.events.map((event) => {
                const reason = metaText(event.metadata, "reason");
                const courier = metaText(event.metadata, "courierName");
                const tracking = metaText(event.metadata, "trackingCode");
                const condition = metaText(event.metadata, "returnCondition");
                const kind = metaText(event.metadata, "kind");
                const isDetailsUpdate = kind === "customer_details_updated";
                return (
                  <li key={event.id} className="min-w-0 rounded-xl border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium">
                        {isDetailsUpdate
                          ? "Customer details updated"
                          : event.fromStatus
                            ? `${ORDER_STATUS_LABELS[event.fromStatus]} → ${ORDER_STATUS_LABELS[event.toStatus]}`
                            : `Order placed → ${ORDER_STATUS_LABELS[event.toStatus]}`}
                      </p>
                      <p className="text-xs text-ink/60">
                        {formatDhakaDateTime(event.createdAt)}
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-ink/60">
                      {event.actorName ?? "Customer / system"}
                    </p>
                    {event.note ? (
                      <p className="mt-2 whitespace-pre-line text-sm text-ink/70">
                        {event.note}
                      </p>
                    ) : null}
                    {reason || courier || tracking || condition ? (
                      <p className="mt-2 text-xs text-ink/60">
                        {reason ? `Reason: ${reason}. ` : ""}
                        {courier ? `Courier: ${courier}. ` : ""}
                        {tracking ? `Tracking: ${tracking}. ` : ""}
                        {condition ? `Condition: ${condition}.` : ""}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        <aside className="order-1 min-w-0 space-y-6 lg:order-2">
          <OrderActions
            orderId={order.id}
            status={order.status}
            transitions={transitions}
            itemCount={order.itemCount}
          />

          {showShipBy ? (
            <section className="rounded-xl border border-accent/30 bg-accent/5 p-5 print:hidden">
              <h2 className="font-display text-xl">Dispatch deadline</h2>
              <p className="mt-2 text-sm text-ink/70">
                {formatDhakaDateTime(order.shipBy!)}
              </p>
              {order.shipByExtendedAt ? (
                <p className="mt-2 text-xs text-ink/60">
                  Extended once on {formatDhakaDateTime(order.shipByExtendedAt)}.
                </p>
              ) : canExtend ? (
                <ShipByExtension orderId={order.id} shipBy={order.shipBy!} />
              ) : null}
            </section>
          ) : null}

          <section aria-labelledby="notes-heading" className="min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5">
            <h2 id="notes-heading" className="font-display text-2xl">
              Notes
            </h2>
            <OrderNoteForm orderId={order.id} />
            {order.notes.length > 0 ? (
              <ul className="mt-4 space-y-3 border-t border-line pt-4">
                {order.notes.map((note) => (
                  <li key={note.id} className="text-sm">
                    <p className="whitespace-pre-line text-ink/75">{note.body}</p>
                    <p className="mt-1 text-xs text-ink/60">
                      {note.isPinned ? "Pinned · " : ""}
                      {note.authorName ?? "Staff"} · {formatDhakaDateTime(note.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-xs text-ink/60">No internal notes yet.</p>
            )}
          </section>

          <section aria-labelledby="meta-heading" className="rounded-xl border border-line bg-surface p-5 text-sm">
            <h2 id="meta-heading" className="font-display text-2xl">
              Details
            </h2>
            <dl className="mt-3 space-y-2 text-ink/65">
              <div className="flex justify-between gap-3">
                <dt>Source</dt>
                <dd className="text-right">{order.source}</dd>
              </div>
              {order.utmSource ? (
                <div className="flex justify-between gap-3">
                  <dt>UTM source</dt>
                  <dd className="text-right">{order.utmSource}</dd>
                </div>
              ) : null}
              {order.utmCampaign ? (
                <div className="flex justify-between gap-3">
                  <dt>UTM campaign</dt>
                  <dd className="text-right">{order.utmCampaign}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt>Reservation expires</dt>
                <dd className="text-right">
                  {formatDhakaDateTime(order.reservationExpiresAt)}
                </dd>
              </div>
              {order.shipBy ? (
                <div className="flex justify-between gap-3">
                  <dt>Dispatch deadline</dt>
                  <dd className="text-right">{formatDhakaDateTime(order.shipBy)}</dd>
                </div>
              ) : null}
              {order.courierName ? (
                <div className="flex justify-between gap-3">
                  <dt>Courier</dt>
                  <dd className="text-right">
                    {order.courierName}
                    {order.trackingCode ? ` · ${order.trackingCode}` : ""}
                  </dd>
                </div>
              ) : null}
              {order.cancelledReason ? (
                <div className="flex justify-between gap-3">
                  <dt>Cancellation reason</dt>
                  <dd className="text-right">{order.cancelledReason}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        </aside>
      </div>
    </main>
  );
}
