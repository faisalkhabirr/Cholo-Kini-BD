"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type AdjustmentType = "restock" | "adjustment" | "damage";

export function StockAdjustmentForm({
  variantId,
  canRestock,
  canAdjust,
}: {
  variantId: string;
  canRestock: boolean;
  canAdjust: boolean;
}) {
  const router = useRouter();
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [type, setType] = useState<AdjustmentType>(
    canRestock ? "restock" : "adjustment",
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idempotencyKey = useRef<string | null>(null);

  const numericDelta = Number(delta);
  const signValid =
    Number.isInteger(numericDelta) &&
    numericDelta !== 0 &&
    ((numericDelta > 0 && type === "restock") ||
      (numericDelta < 0 && type !== "restock"));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!signValid) {
      setError(
        "Use a positive whole number with restock, or a negative whole number with adjustment/damage.",
      );
      return;
    }

    setBusy(true);
    const key = idempotencyKey.current ?? crypto.randomUUID();
    idempotencyKey.current = key;

    try {
      const response = await fetch(
        `/api/v1/admin/inventory/${variantId}/adjustments`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify({
            delta: numericDelta,
            reason,
            type,
          }),
        },
      );
      const body = (await response.json()) as {
        detail?: string;
        data?: { duplicate: boolean; onHand: number; reserved: number; available: number };
      };

      if (!response.ok) {
        setError(body.detail ?? "Could not adjust stock.");
        if (response.status < 500) idempotencyKey.current = null;
        return;
      }

      idempotencyKey.current = null;
      setDelta("");
      setReason("");
      setSuccess(
        body.data?.duplicate
          ? "This adjustment was already applied."
          : `Adjusted. On hand ${body.data?.onHand}, reserved ${body.data?.reserved}, available ${body.data?.available}.`,
      );
      router.refresh();
    } catch {
      setError("Network error. The adjustment was not saved.");
    } finally {
      setBusy(false);
    }
  }

  if (!canRestock && !canAdjust) {
    return (
      <p className="mt-4 rounded-lg border border-line bg-paper p-3 text-xs text-ink/55">
        Your role can view stock but cannot adjust it.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="adjustment-delta" className="text-sm font-medium">
            Delta <span className="text-danger">*</span>
          </label>
          <input
            id="adjustment-delta"
            type="number"
            step="1"
            required
            value={delta}
            onChange={(event) => setDelta(event.target.value)}
            placeholder="+10 or -2"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div>
          <label htmlFor="adjustment-type" className="text-sm font-medium">
            Type
          </label>
          <select
            id="adjustment-type"
            value={type}
            onChange={(event) => setType(event.target.value as AdjustmentType)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          >
            {canRestock ? <option value="restock">Restock (+)</option> : null}
            {canAdjust ? <option value="adjustment">Correction (−)</option> : null}
            {canAdjust ? <option value="damage">Damage / write-off (−)</option> : null}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="adjustment-reason" className="text-sm font-medium">
          Reason <span className="text-danger">*</span>
        </label>
        <input
          id="adjustment-reason"
          required
          minLength={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Supplier restock, cycle count correction, damaged in warehouse…"
          className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
        />
      </div>

      <p className="text-xs text-ink/45">
        Adjustments are delta-only. Negative adjustments cannot make on-hand lower
        than reserved. Every change writes an append-only ledger row and an audit
        entry.
      </p>

      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
          {error}
        </p>
      ) : null}
      {success ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/5 p-3 text-xs text-success">
          {success}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={busy || !signValid || reason.trim().length < 3}
        className="flex h-12 w-full items-center justify-center rounded-full bg-ink text-sm font-medium text-paper disabled:opacity-50"
      >
        {busy ? "Saving…" : "Apply adjustment"}
      </button>
    </form>
  );
}
