"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function OrderNoteForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) return;

    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/v1/admin/orders/${orderId}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body, isPinned }),
      });
      const result = (await response.json()) as { detail?: string };

      if (!response.ok) {
        setError(result.detail ?? "Could not add the note.");
        return;
      }

      setBody("");
      setIsPinned(false);
      router.refresh();
    } catch {
      setError("Network error. The note was not saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 print:hidden">
      <label htmlFor="order-note" className="text-sm font-medium">
        Add a note
      </label>
      <textarea
        id="order-note"
        rows={3}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base"
        placeholder="Call outcome, delivery instruction, internal note…"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-xs text-ink/60">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(event) => setIsPinned(event.target.checked)}
            className="h-5 w-5 accent-ink"
          />
          Pin note
        </label>
        <button
          type="submit"
          disabled={busy || !body.trim()}
          className="flex h-11 items-center justify-center rounded-lg bg-ink px-5 text-sm font-medium text-paper disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save note"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
