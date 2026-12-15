import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { PurchasePixel } from "@/components/analytics/purchase-pixel";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import {
  ORDER_TRACK_COOKIE,
  verifyOrderTrackingCookie,
} from "@/lib/order-tracking";
import { shippingMethodLabel } from "@/lib/shipping";
import { displayVariantTitle } from "@/lib/variant-title";
import {
  getOrderConfirmation,
  getOrderConfirmationByNumber,
} from "@/modules/orders/service";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}): Promise<Metadata> {
  const { orderNumber } = await params;
  return {
    title: `Order ${orderNumber}`,
    robots: { index: false, follow: false },
  };
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Awaiting confirmation call",
  contacted: "Contacted — confirmation in progress",
  confirmed: "Confirmed",
  ready: "Ready for dispatch",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Delivery failed",
  returned: "Returned",
  expired: "Expired",
};

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orderNumber } = await params;
  const paramsValue = await searchParams;
  const key = typeof paramsValue.key === "string" ? paramsValue.key : "";

  const cookieValue = (await cookies()).get(ORDER_TRACK_COOKIE)?.value;
  const cookieOk = verifyOrderTrackingCookie(cookieValue, orderNumber);
  const keyOk = /^[A-Za-z0-9_-]{20,100}$/.test(key);

  if (!cookieOk && !keyOk) {
    notFound();
  }

  const order = cookieOk
    ? await getOrderConfirmationByNumber(orderNumber)
    : await getOrderConfirmation(orderNumber, key);
  if (!order) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <PurchasePixel
        orderId={order.orderId}
        orderNumber={order.orderNumber}
        status={order.status}
        totalMinor={order.totalMinor}
        items={order.items}
      />
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Order received
      </p>
      <h1 className="mt-2 font-display text-4xl">Thank you, {order.customerName.split(" ")[0]}.</h1>
      <p className="mt-3 text-sm leading-6 text-ink/60">
        We will call {order.customerPhoneMasked} to confirm your order before
        dispatch. Payment is Cash on Delivery.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-surface p-4 text-sm">
        <p>
          <span className="text-ink/60">Order</span>{" "}
          <span className="font-medium">{order.orderNumber}</span>
        </p>
        <p>
          <span className="text-ink/60">Status</span>{" "}
          <span className="font-medium">
            {STATUS_LABELS[order.status] ?? order.status}
          </span>
        </p>
        <p>
          <span className="text-ink/60">Placed</span>{" "}
          {formatDhakaDateTime(order.createdAt)}
        </p>
      </div>

      <section className="mt-8" aria-labelledby="order-items-heading">
        <h2 id="order-items-heading" className="font-display text-2xl">
          Your items
        </h2>
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {order.items.map((item) => (
            <li key={`${item.sku}-${item.qty}`} className="flex items-start justify-between gap-4 py-4">
              <div>
                <p className="text-sm font-medium">{item.productName}</p>
                <p className="mt-1 text-xs text-ink/60">
                  {displayVariantTitle(item.variantTitle) ?? item.sku} · Qty {item.qty}
                </p>
              </div>
              <p className="shrink-0 text-sm">{formatBdt(item.lineTotalMinor)}</p>
            </li>
          ))}
        </ul>

        <div className="mt-4 space-y-2 rounded-xl border border-line bg-surface p-4 text-sm">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatBdt(order.subtotalMinor)}</span>
          </div>
          <div className="flex justify-between">
            <span>{shippingMethodLabel(order.shippingMethod) ?? "Delivery"}</span>
            <span>
              {order.deliveryFeeMinor === 0
                ? "Free"
                : formatBdt(order.deliveryFeeMinor)}
            </span>
          </div>
          {order.discountMinor > 0 ? (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>−{formatBdt(order.discountMinor)}</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-line pt-2 text-base font-medium">
            <span>Total</span>
            <span>{formatBdt(order.totalMinor)}</span>
          </div>
          <p className="text-xs text-ink/60">
            Cash on Delivery. Pay the courier when the parcel arrives.
          </p>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="delivery-heading">
        <h2 id="delivery-heading" className="font-display text-2xl">
          Delivery address
        </h2>
        <p className="mt-3 text-sm leading-7 text-ink/65">
          {order.customerName}
          <br />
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
              {order.upazilaName || order.districtName ? (
                <>
                  <br />
                  {[order.upazilaName, order.districtName]
                    .filter(Boolean)
                    .join(", ")}
                </>
              ) : null}
              {order.divisionName ? (
                <>
                  <br />
                  {order.divisionName}
                </>
              ) : null}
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
      </section>

      <div className="mt-8 rounded-xl border border-line bg-sand/50 p-4 text-xs leading-5 text-ink/60">
        Use Track order with your order number and phone number to view this order
        again. We never show stock counts.
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/shop"
          className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 text-sm font-medium text-paper"
        >
          Continue shopping
        </Link>
      </div>
    </main>
  );
}
