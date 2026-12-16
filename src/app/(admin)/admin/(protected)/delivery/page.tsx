import type { Metadata } from "next";
import Link from "next/link";
import { DeliveryQueue } from "@/components/admin/delivery-queue";
import { hasPermission } from "@/modules/auth/permissions";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listDeliveryOrders } from "@/modules/orders/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Delivery",
  robots: { index: false, follow: false },
};

export default async function AdminDeliveryPage() {
  const user = await requireCurrentPermission("delivery.view");
  const orders = await listDeliveryOrders();
  const canShip = hasPermission(user.role, "orders.fulfil");
  const canExport = hasPermission(user.role, "delivery.export");

  const readyCount = orders.filter((order) => order.status === "ready").length;
  const confirmedCount = orders.filter((order) => order.status === "confirmed").length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
            Fulfilment
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl">Delivery</h1>
          <p className="mt-2 text-sm text-ink/60">
            {readyCount} ready · {confirmedCount} confirmed · grouped by district
          </p>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden">
          <Link
            href="/admin/delivery/manifest"
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm"
          >
            Print manifest
          </Link>
          {canExport ? (
            <>
              <a
                href="/api/v1/admin/delivery/export?status=ready"
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm"
              >
                Export ready CSV
              </a>
              <a
                href="/api/v1/admin/delivery/export"
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm"
              >
                Export all CSV
              </a>
            </>
          ) : null}
        </div>
      </div>

      <DeliveryQueue
        canShip={canShip}
        orders={orders.map((order) => ({
          ...order,
          shipBy: order.shipBy?.toISOString() ?? null,
          createdAt: order.createdAt.toISOString(),
        }))}
      />
    </main>
  );
}
