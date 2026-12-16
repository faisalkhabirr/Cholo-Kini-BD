import Link from "next/link";
import { formatBdt } from "@/lib/money";
import { normalizeSearchParams } from "@/lib/search-params";
import { requireCurrentPermission } from "@/modules/auth/server";
import { dhakaDateString, resolveReportRange } from "@/modules/reports/range";
import { getReportData } from "@/modules/reports/service";

export const dynamic = "force-dynamic";

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireCurrentPermission("reports.view");
  const raw = normalizeSearchParams(await searchParams);
  const resolved = resolveReportRange({ from: raw.from, to: raw.to });
  const today = dhakaDateString();
  const fallback = resolveReportRange({ from: today, to: today });
  const range = resolved.ok ? resolved.range : fallback.ok ? fallback.range : null;

  if (!range) {
    throw new Error("Could not resolve today's report range");
  }

  const data = await getReportData({ range, viewer: user });
  const maxDaily = Math.max(
    1,
    ...data.daily.flatMap((day) => [day.created, day.confirmed, day.delivered]),
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
            Numbers
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl">Reports</h1>
          <p className="mt-2 text-sm text-ink/60">
            {range.from} to {range.to} · Asia/Dhaka ·{" "}
            {data.limited ? "order counts only" : "full operations view"}
          </p>
        </div>
        {!data.limited ? (
          <a
            href={`/api/v1/admin/reports/export?from=${range.from}&to=${range.to}`}
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm print:hidden"
          >
            Export CSV
          </a>
        ) : null}
      </div>

      <form method="get" className="mt-6 grid gap-3 sm:flex sm:flex-wrap sm:items-end print:hidden">
        <div className="min-w-0 sm:w-auto">
          <label htmlFor="from" className="text-xs font-medium text-ink/60">
            From
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={range.from}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base sm:w-auto sm:text-sm"
          />
        </div>
        <div className="min-w-0 sm:w-auto">
          <label htmlFor="to" className="text-xs font-medium text-ink/60">
            To
          </label>
          <input
            id="to"
            name="to"
            type="date"
            defaultValue={range.to}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base sm:w-auto sm:text-sm"
          />
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-ink px-5 text-sm font-medium text-paper"
        >
          Apply
        </button>
        {!resolved.ok ? (
          <p role="alert" className="text-xs text-danger">
            {resolved.error} Showing today.
          </p>
        ) : null}
      </form>

      {data.limited ? (
        <p className="mt-4 rounded-lg border border-line bg-surface p-3 text-xs text-ink/60">
          Moderator access shows order counts only. Revenue, top products, and stock
          views require Manager or Owner.
        </p>
      ) : null}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Orders created", value: String(data.counts.created) },
          { label: "Confirmed", value: String(data.counts.confirmed) },
          { label: "Delivered", value: String(data.counts.delivered) },
          {
            label: "Cancellation rate",
            value:
              data.counts.created > 0
                ? pct(data.counts.cancelled / data.counts.created)
                : "0%",
          },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-ink/60">{card.label}</p>
            <p className="mt-2 font-display text-3xl">{card.value}</p>
          </div>
        ))}
      </div>

      {data.revenue ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-ink/60">
              Confirmed pipeline
            </p>
            <p className="mt-2 font-display text-3xl">
              {formatBdt(data.revenue.confirmedPipelineMinor)}
            </p>
            <p className="mt-1 text-xs text-ink/60">
              Confirmed/ready/shipped/delivered orders confirmed in range
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-ink/60">
              Delivered cash
            </p>
            <p className="mt-2 font-display text-3xl">
              {formatBdt(data.revenue.deliveredCashMinor)}
            </p>
            <p className="mt-1 text-xs text-ink/60">
              Delivered in range; later returns not counted
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs uppercase tracking-wide text-ink/60">
              Average delivered order
            </p>
            <p className="mt-2 font-display text-3xl">
              {formatBdt(data.revenue.averageDeliveredOrderMinor)}
            </p>
            <p className="mt-1 text-xs text-ink/60">Delivered cash ÷ delivered orders</p>
          </div>
        </div>
      ) : null}

      <section className="mt-8" aria-labelledby="daily-heading">
        <h2 id="daily-heading" className="font-display text-2xl">
          Orders per day
        </h2>
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-ink/60">
          <span><span className="mr-1 inline-block h-2 w-2 bg-accent" />Created</span>
          <span><span className="mr-1 inline-block h-2 w-2 bg-success" />Confirmed</span>
          <span><span className="mr-1 inline-block h-2 w-2 bg-ink" />Delivered</span>
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface p-4">
          <div className="flex h-40 min-w-[600px] items-end gap-1">
            {data.daily.map((day) => (
              <div
                key={day.date}
                className="flex h-full min-w-2 flex-1 items-end justify-center gap-0.5"
                title={`${day.date}: created ${day.created}, confirmed ${day.confirmed}, delivered ${day.delivered}`}
              >
                <div
                  className="w-1.5 rounded-t bg-accent"
                  style={{ height: `${(day.created / maxDaily) * 100}%` }}
                />
                <div
                  className="w-1.5 rounded-t bg-success"
                  style={{ height: `${(day.confirmed / maxDaily) * 100}%` }}
                />
                <div
                  className="w-1.5 rounded-t bg-ink"
                  style={{ height: `${(day.delivered / maxDaily) * 100}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-xs text-ink/60">
            <span>{data.daily[0]?.date}</span>
            <span>{data.daily[data.daily.length - 1]?.date}</span>
          </div>
        </div>

        <details className="mt-3 rounded-xl border border-line bg-surface p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Daily numbers table
          </summary>
          <div className="mt-3 max-h-80 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-ink/60">
                <tr>
                  <th className="py-2">Date</th>
                  <th className="py-2 text-right">Created</th>
                  <th className="py-2 text-right">Confirmed</th>
                  <th className="py-2 text-right">Delivered</th>
                </tr>
              </thead>
              <tbody>
                {data.daily.map((day) => (
                  <tr key={day.date} className="border-t border-line/70">
                    <td className="py-1.5">{day.date}</td>
                    <td className="py-1.5 text-right">{day.created}</td>
                    <td className="py-1.5 text-right">{day.confirmed}</td>
                    <td className="py-1.5 text-right">{day.delivered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      {!data.limited ? (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section aria-labelledby="top-products-heading">
            <h2 id="top-products-heading" className="font-display text-2xl">
              Top products
            </h2>
            <p className="mt-1 text-xs text-ink/60">
              Confirmed/ready/shipped/delivered/returned orders created in range.
            </p>
            <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts?.length ? (
                    data.topProducts.map((product) => (
                      <tr key={product.sku} className="border-b border-line last:border-0">
                        <td className="px-4 py-3">
                          <p>{product.productName}</p>
                          <p className="text-xs text-ink/60">{product.sku}</p>
                        </td>
                        <td className="px-4 py-3 text-right">{product.qty}</td>
                        <td className="px-4 py-3 text-right">
                          {formatBdt(product.revenueMinor)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-ink/60">
                        No qualifying order items.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="cancellations-heading">
            <h2 id="cancellations-heading" className="font-display text-2xl">
              Cancellation reasons
            </h2>
            <div className="mt-3 rounded-xl border border-line bg-surface p-4">
              {data.cancellations?.length ? (
                <ul className="divide-y divide-line text-sm">
                  {data.cancellations.map((row) => (
                    <li key={row.reason} className="flex justify-between gap-4 py-2">
                      <span>{row.reason}</span>
                      <span className="font-medium">{row.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink/60">No cancellations in range.</p>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {!data.limited ? (
        <section className="mt-8" aria-labelledby="low-stock-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="low-stock-heading" className="font-display text-2xl">
              Low stock
            </h2>
            <Link href="/admin/inventory?lowStock=true" className="inline-flex min-h-11 items-center text-sm underline">
              Open inventory
            </Link>
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
                <tr>
                  <th className="px-4 py-3">Variant</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-right">Threshold</th>
                </tr>
              </thead>
              <tbody>
                {data.lowStock?.length ? (
                  data.lowStock.map((item) => (
                    <tr key={item.variantId} className="border-b border-line last:border-0">
                      <td className="px-4 py-3">
                        <p>{item.productName}</p>
                        <p className="text-xs text-ink/60">
                          {item.variantTitle} · {item.sku}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right text-danger">
                        {item.available}
                      </td>
                      <td className="px-4 py-3 text-right text-ink/60">
                        {item.threshold}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-ink/60">
                      No low-stock variants.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </main>
  );
}
