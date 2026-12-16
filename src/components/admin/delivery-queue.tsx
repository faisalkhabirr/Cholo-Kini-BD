"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { OrderStatusBadge } from "@/components/admin/order-status-badge";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import { shippingMethodLabel } from "@/lib/shipping";
import type { OrderStatus } from "@/modules/orders/state-machine";

export type DeliveryOrderView = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  districtName: string | null;
  upazilaName: string | null;
  area: string | null;
  addressLine: string;
  city: string | null;
  landmark: string | null;
  postcode: string | null;
  shippingMethod: string | null;
  shippingMismatch: boolean;
  itemCount: number;
  totalMinor: number;
  customerNote: string | null;
  shipBy: string | null;
  createdAt: string;
};

type BulkResult = {
  shipped: Array<{ orderId: string; orderNumber: string }>;
  failed: Array<{ orderId: string; code: string; detail: string }>;
};

export function DeliveryQueue({
  orders,
  canShip,
}: {
  orders: DeliveryOrderView[];
  canShip: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [courierName, setCourierName] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, DeliveryOrderView[]>();
    for (const order of orders) {
      const area = order.city ?? order.districtName ?? "Other";
      const list = map.get(area) ?? [];
      list.push(order);
      map.set(area, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [orders]);

  const selectable = orders.filter((order) => order.status === "ready");
  const allSelected =
    selectable.length > 0 &&
    selectable.every((order) => selected.includes(order.id));

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  function toggleAll() {
    setSelected(allSelected ? [] : selectable.map((order) => order.id));
  }

  async function shipSelected(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected.length === 0) return;

    setBusy(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/v1/admin/delivery/ship", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderIds: selected,
          courierName,
          trackingCode: trackingCode || undefined,
        }),
      });
      const body = (await response.json()) as {
        data?: BulkResult;
        detail?: string;
      };

      if (!response.ok || !body.data) {
        setError(body.detail ?? "Could not ship the selected orders.");
        return;
      }

      setResult(body.data);
      setSelected([]);
      setCourierName("");
      setTrackingCode("");
      router.refresh();
    } catch {
      setError("Network error. No orders were shipped.");
    } finally {
      setBusy(false);
    }
  }

  if (orders.length === 0) {
    return (
      <div className="mt-6 rounded-xl border border-line bg-surface px-6 py-12 text-center text-ink/60">
        No confirmed or ready orders. Confirmed orders appear here after the
        confirmation call.
      </div>
    );
  }

  return (
    <div>
      {canShip ? (
        <form
          onSubmit={shipSelected}
          className="mt-6 rounded-xl border border-line bg-surface p-4 print:hidden"
        >
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-44 flex-1">
              <label htmlFor="bulk-courier" className="text-xs font-medium text-ink/60">
                Courier
              </label>
              <input
                id="bulk-courier"
                required
                minLength={2}
                value={courierName}
                onChange={(event) => setCourierName(event.target.value)}
                placeholder="Pathao, Steadfast, In-house…"
                className="mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3 text-base"
              />
            </div>
            <div className="min-w-44 flex-1">
              <label htmlFor="bulk-tracking" className="text-xs font-medium text-ink/60">
                Tracking <span className="font-normal">(optional)</span>
              </label>
              <input
                id="bulk-tracking"
                value={trackingCode}
                onChange={(event) => setTrackingCode(event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3 text-base"
              />
            </div>
            <button
              type="submit"
              disabled={busy || selected.length === 0 || !courierName.trim()}
              className="h-11 rounded-lg bg-ink px-5 text-sm font-medium text-paper disabled:opacity-50"
            >
              {busy
                ? "Shipping…"
                : `Ship selected (${selected.length})`}
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink/60">
            <button type="button" onClick={toggleAll} className="min-h-11 underline">
              {allSelected ? "Clear ready selection" : "Select all ready orders"}
            </button>
            <span>Only Ready orders can ship. Confirmed orders must be marked ready first.</span>
          </div>

          {error ? (
            <p role="alert" className="mt-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
              {error}
            </p>
          ) : null}
          {result ? (
            <div role="status" className="mt-2 space-y-1 rounded-lg border border-line bg-paper p-3 text-xs">
              <p className="text-success">
                Shipped {result.shipped.length} order
                {result.shipped.length === 1 ? "" : "s"}.
              </p>
              {result.failed.length > 0 ? (
                <div className="text-danger">
                  <p>{result.failed.length} failed:</p>
                  <ul className="mt-1 list-inside list-disc">
                    {result.failed.map((failure) => (
                      <li key={failure.orderId}>
                        {failure.code}: {failure.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </form>
      ) : null}

      <div className="mt-6 space-y-8">
        {groups.map(([district, districtOrders], index) => {
          const cod = districtOrders.reduce((sum, order) => sum + order.totalMinor, 0);
          const ready = districtOrders.filter((order) => order.status === "ready");
          const headingId = `delivery-district-${index}`;
          return (
            <section key={district} aria-labelledby={headingId}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={headingId} className="font-display text-2xl">
                  {district}
                </h2>
                <p className="text-sm text-ink/60">
                  {districtOrders.length} order
                  {districtOrders.length === 1 ? "" : "s"} · {ready.length} ready ·{" "}
                  {formatBdt(cod)} COD
                </p>
              </div>

              <ul className="mt-3 space-y-3">
                {districtOrders.map((order) => {
                  const selectableOrder = canShip && order.status === "ready";
                  return (
                    <li
                      key={order.id}
                      className="rounded-xl border border-line bg-surface p-4"
                    >
                      <div className="flex flex-wrap items-start gap-3">
                        {selectableOrder ? (
                          <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                            <span className="sr-only">
                              Select {order.orderNumber}
                            </span>
                            <input
                              type="checkbox"
                              checked={selected.includes(order.id)}
                              onChange={() => toggle(order.id)}
                              className="h-5 w-5"
                            />
                          </label>
                        ) : null}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/admin/orders/${order.id}`}
                              className="inline-flex min-h-11 items-center font-medium underline"
                            >
                              {order.orderNumber}
                            </Link>
                            <OrderStatusBadge status={order.status} />
                            <span className="text-sm font-medium">
                              {formatBdt(order.totalMinor)} COD
                            </span>
                          </div>

                          <p className="mt-2 text-sm font-medium">
                            {order.customerName} ·{" "}
                            <a href={`tel:${order.customerPhone}`} className="inline-flex min-h-11 items-center underline">
                              {order.customerPhone}
                            </a>
                          </p>
                          <p className="mt-1 text-sm leading-6 text-ink/65">
                            {order.addressLine}
                            {order.city ? (
                              <>
                                <br />
                                {order.city}
                                {order.postcode ? ` ${order.postcode}` : ""}
                                {order.shippingMethod
                                  ? ` · ${shippingMethodLabel(order.shippingMethod) ?? order.shippingMethod}`
                                  : ""}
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
                          </p>
                          {order.shippingMismatch ? (
                            <p className="mt-1 text-xs font-medium text-danger">
                              City / shipping mismatch — verify the delivery area.
                            </p>
                          ) : null}
                          {order.customerNote ? (
                            <p className="mt-1 text-xs text-ink/60">
                              Note: {order.customerNote}
                            </p>
                          ) : null}
                        </div>

                        <div className="text-right text-xs text-ink/60">
                          <p>{order.itemCount} item{order.itemCount === 1 ? "" : "s"}</p>
                          {order.shipBy ? (
                            <p className="mt-1">
                              Dispatch by {formatDhakaDateTime(order.shipBy)}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
