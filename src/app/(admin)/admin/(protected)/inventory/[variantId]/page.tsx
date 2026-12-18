import Link from "next/link";
import { notFound } from "next/navigation";
import { StockAdjustmentForm } from "@/components/admin/stock-adjustment-form";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { formatDhakaDateTime } from "@/lib/datetime";
import { formatBdt } from "@/lib/money";
import { hasPermission } from "@/modules/auth/permissions";
import { requireCurrentPermission } from "@/modules/auth/server";
import {
  getInventoryDetail,
  listStockLedger,
} from "@/modules/inventory/service";

export const dynamic = "force-dynamic";

export default async function InventoryDetailPage({
  params,
}: {
  params: Promise<{ variantId: string }>;
}) {
  const user = await requireCurrentPermission("inventory.view");
  const { variantId } = await params;
  const inventory = await getInventoryDetail(variantId);

  if (!inventory) {
    notFound();
  }

  const ledger = await listStockLedger(variantId, 100);
  const canRestock = hasPermission(user.role, "inventory.restock");
  const canAdjust = hasPermission(user.role, "inventory.adjust");

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <Link href="/admin/inventory" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-ink/60 underline">
        <ArrowLeftIcon className="h-4 w-4" />
        Inventory
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="break-words font-display text-3xl sm:text-4xl">{inventory.productName}</h1>
          <p className="mt-1 break-all text-sm text-ink/60">
            {inventory.variantTitle} · {inventory.sku} · {formatBdt(inventory.priceMinor)}
          </p>
        </div>
        <span className="rounded-full border border-line px-3 py-1 text-xs">
          {inventory.productStatus}
          {inventory.variantActive ? "" : " · variant inactive"}
        </span>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "On hand", value: inventory.onHand },
          { label: "Reserved", value: inventory.reserved },
          { label: "Available", value: inventory.available },
          { label: "Threshold", value: inventory.lowStockThreshold },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-ink/60">{card.label}</p>
            <p className="mt-2 font-display text-3xl">{card.value}</p>
          </div>
        ))}
      </div>

      {inventory.isLowStock ? (
        <p className="mt-4 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          Available stock is at or below the low-stock threshold.
        </p>
      ) : null}

      <section className="mt-6 rounded-xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="font-display text-2xl">Adjust stock</h2>
        <StockAdjustmentForm
          variantId={inventory.variantId}
          canRestock={canRestock}
          canAdjust={canAdjust}
        />
      </section>

      <section className="mt-8" aria-labelledby="ledger-heading">
        <h2 id="ledger-heading" className="font-display text-2xl">
          Stock ledger
        </h2>
        <p className="mt-1 text-sm text-ink/60">
          Append-only history. Latest 100 rows.
        </p>
        <div className="mt-3 w-full max-w-full overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">On hand Δ</th>
                <th className="px-4 py-3 text-right">Reserved Δ</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Actor</th>
              </tr>
            </thead>
            <tbody>
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-ink/60">
                    No ledger rows yet.
                  </td>
                </tr>
              ) : (
                ledger.map((row) => (
                  <tr key={row.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 text-xs text-ink/60">
                      {formatDhakaDateTime(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">{row.type}</td>
                    <td className="px-4 py-3 text-right">{row.qty}</td>
                    <td className="px-4 py-3 text-right">
                      {row.onHandDelta > 0 ? "+" : ""}
                      {row.onHandDelta}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.reservedDelta > 0 ? "+" : ""}
                      {row.reservedDelta}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink/65">
                      {row.reason ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {row.orderId && row.orderNumber ? (
                        <Link
                          href={`/admin/orders/${row.orderId}`}
                          className="inline-flex min-h-11 items-center underline"
                        >
                          {row.orderNumber}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink/60">
                      {row.actorName ?? "Customer / system"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
