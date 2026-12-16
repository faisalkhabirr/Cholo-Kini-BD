import Link from "next/link";
import { EmailResendButton } from "@/components/admin/email-resend-button";
import { formatDhakaDateTime } from "@/lib/datetime";
import { normalizeSearchParams } from "@/lib/search-params";
import { requireCurrentPermission } from "@/modules/auth/server";
import {
  EMAIL_STATUSES,
  emailListQuerySchema,
} from "@/modules/notifications/schemas";
import { listEmailOutboxAdmin } from "@/modules/notifications/service";

export const dynamic = "force-dynamic";

const STATUS_STYLES: Record<string, string> = {
  pending: "border-accent/40 bg-accent/5 text-accent",
  sent: "border-success/40 bg-success/5 text-success",
  failed: "border-danger/30 bg-danger/5 text-danger",
  bounced: "border-danger/30 bg-danger/5 text-danger",
  suppressed: "border-line bg-sand text-ink/60",
};

function pageHref(input: { page: number; q?: string; status?: string }) {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.status) params.set("status", input.status);
  if (input.page > 1) params.set("page", String(input.page));
  const query = params.toString();
  return query ? `/admin/emails?${query}` : "/admin/emails";
}

export default async function AdminEmailsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCurrentPermission("emails.manage");
  const raw = normalizeSearchParams(await searchParams);
  const q = raw.q?.trim() || undefined;
  const status =
    raw.status && (EMAIL_STATUSES as readonly string[]).includes(raw.status)
      ? (raw.status as (typeof EMAIL_STATUSES)[number])
      : undefined;
  const requestedPage = Number(raw.page ?? "1");
  const page =
    Number.isFinite(requestedPage) && requestedPage > 0 ? Math.floor(requestedPage) : 1;

  const result = await listEmailOutboxAdmin(
    emailListQuerySchema.parse({ q, status, page, pageSize: 50 }),
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div>
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
          Notifications
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">Emails</h1>
        <p className="mt-2 text-sm text-ink/60">
          Outbox status. The worker sends queued mail every minute when Resend or
          Brevo is configured.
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
            placeholder="Recipient, order, or template"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor="status" className="text-xs font-medium text-ink/60">
            Status
          </label>
          <select
            id="status"
            name="status"
            defaultValue={status ?? ""}
            className="mt-1 h-11 rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">All</option>
            {EMAIL_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="h-11 rounded-lg border border-line px-5 text-sm font-medium"
        >
          Filter
        </button>
        {q || status ? (
          <Link
            href="/admin/emails"
            className="inline-flex min-h-11 items-center px-2 text-sm underline text-ink/60"
          >
            Clear
          </Link>
        ) : null}
      </form>

      <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
            <tr>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Template</th>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Attempts</th>
              <th className="px-4 py-3">Last error</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-ink/60">
                  No emails match this view.
                </td>
              </tr>
            ) : (
              result.items.map((row) => (
                <tr key={row.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 text-xs text-ink/60">
                    {formatDhakaDateTime(row.createdAt)}
                  </td>
                  <td className="px-4 py-3">{row.template}</td>
                  <td className="px-4 py-3 break-all">{row.toEmail}</td>
                  <td className="px-4 py-3">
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
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2 py-1 text-xs ${STATUS_STYLES[row.status] ?? "border-line"}`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">{row.attempts}</td>
                  <td className="max-w-48 px-4 py-3 text-xs text-ink/60">
                    {row.lastError ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    {row.status !== "suppressed" && row.status !== "bounced" ? (
                      <EmailResendButton id={row.id} />
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink/60">
        <p>
          {result.total} email{result.total === 1 ? "" : "s"}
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
