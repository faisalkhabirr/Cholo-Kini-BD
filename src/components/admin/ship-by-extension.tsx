"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatDhakaDateTime } from "@/lib/datetime";

export function ShipByExtension({
  orderId,
  shipBy,
}: {
  orderId: string;
  shipBy: Date;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/v1/admin/orders/${orderId}/extend-ship-by`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );
      const body = (await response.json()) as { detail?: string };

      if (!response.ok) {
        setError(body.detail ?? "Could not extend the deadline.");
        return;
      }

      setOpen(false);
      setReason("");
      router.refresh();
    } catch {
      setError("Network error. The deadline was not changed.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          window.setTimeout(() => inputRef.current?.focus(), 0);
        }}
        className="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg border border-line px-4 text-sm print:hidden"
      >
        Extend deadline by 24 hours
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-lg border border-line bg-paper p-3 print:hidden">
      <p className="text-xs leading-5 text-ink/55">
        One extension is allowed. Current deadline:{" "}
        {formatDhakaDateTime(shipBy)}.
      </p>
      <label htmlFor="extension-reason" className="mt-2 block text-sm font-medium">
        Written reason <span className="text-danger">*</span>
      </label>
      <input
        ref={inputRef}
        id="extension-reason"
        required
        minLength={3}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
      />
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 flex-1 items-center justify-center rounded-lg bg-ink text-sm font-medium text-paper disabled:opacity-50"
        >
          {busy ? "Saving…" : "Extend deadline"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="flex h-11 flex-1 items-center justify-center rounded-lg border border-line text-sm"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
