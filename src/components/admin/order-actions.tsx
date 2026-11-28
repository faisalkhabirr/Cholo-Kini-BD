"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { trapTabKey } from "@/lib/focus-trap";
import type {
  OrderStatus,
  StaffTransition,
} from "@/modules/orders/state-machine";

const CONSEQUENCES: Record<OrderStatus, string> = {
  pending: "No action.",
  contacted: "Marks the customer as reached. Stock stays reserved.",
  confirmed:
    "Locks the reservation and sets a 72-hour dispatch deadline. A confirmation email is queued when the customer provided one.",
  cancelled:
    "Releases the reserved units back to available stock and closes the order.",
  ready: "Marks the parcel ready. The 72-hour deadline stays unchanged.",
  shipped: "Deducts the ordered units from on-hand and reserved stock.",
  delivered: "Marks Cash on Delivery collected. Stock was already deducted at shipping.",
  failed:
    "Marks delivery failed. Stock stays deducted until the parcel is returned.",
  returned:
    "Sellable returns are restocked. Damaged returns are recorded without increasing on-hand stock.",
  expired: "Releases the reservation and closes the order as expired.",
};

export function OrderActions({
  orderId,
  status,
  transitions,
  itemCount,
}: {
  orderId: string;
  status: OrderStatus;
  transitions: StaffTransition[];
  itemCount: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<StaffTransition | null>(null);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [courierName, setCourierName] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [returnCondition, setReturnCondition] = useState<"sellable" | "damaged">(
    "sellable",
  );
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelected(null);
        return;
      }
      trapTabKey(dialogRef.current, event);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [selected]);

  function open(transition: StaffTransition) {
    setSelected(transition);
    setNote("");
    setReason("");
    setCourierName("");
    setTrackingCode("");
    setReturnCondition("sellable");
    setError(null);
    setStale(false);
    setSuccess(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;

    setBusy(true);
    setError(null);
    setStale(false);

    try {
      const response = await fetch(`/api/v1/admin/orders/${orderId}/transitions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          toStatus: selected.to,
          expectedStatus: status,
          note: note.trim() || undefined,
          reason: reason.trim() || undefined,
          courierName: courierName.trim() || undefined,
          trackingCode: trackingCode.trim() || undefined,
          returnCondition:
            selected.to === "returned" ? returnCondition : undefined,
        }),
      });
      const body = (await response.json()) as { detail?: string };

      if (!response.ok) {
        setError(body.detail ?? "The order could not be updated.");
        setStale(response.status === 409);
        return;
      }

      setSelected(null);
      setSuccess(`${selected.label} saved.`);
      router.refresh();
    } catch {
      setError("Network error. The order was not changed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const consequence = selected ? CONSEQUENCES[selected.to] : "";

  return (
    <section
      aria-labelledby="order-actions-heading"
      className="rounded-xl border border-line bg-surface p-5 print:hidden"
    >
      <h2 id="order-actions-heading" className="font-display text-2xl">
        Actions
      </h2>
      <p className="mt-1 text-xs text-ink/60">
        Only transitions allowed for your role and this status are shown.
      </p>

      {transitions.length === 0 ? (
        <p className="mt-4 text-sm text-ink/60">
          No actions are available for this order in its current state.
        </p>
      ) : (
        <div className="mt-4 grid gap-2">
          {transitions.map((transition) => (
            <button
              key={transition.to}
              type="button"
              onClick={() => open(transition)}
              className={`flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium ${
                transition.to === "cancelled" ||
                transition.to === "failed" ||
                transition.to === "expired"
                  ? "border border-danger/40 text-danger hover:bg-danger/5"
                  : transition.to === "confirmed" || transition.to === "shipped"
                    ? "bg-ink text-paper"
                    : "border border-line bg-surface hover:border-accent"
              }`}
            >
              {transition.label}
            </button>
          ))}
        </div>
      )}

      {success ? (
        <p role="status" className="mt-4 rounded-lg border border-success/30 bg-success/5 p-3 text-xs text-success">
          {success}
        </p>
      ) : null}

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 p-4 backdrop-blur-sm sm:items-center">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="transition-title"
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-paper p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="transition-title" className="font-display text-2xl">
                  {selected.label}
                </h3>
                <p className="mt-1 text-sm text-ink/60">{selected.label} for {itemCount} unit{itemCount === 1 ? "" : "s"}.</p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setSelected(null)}
                className="flex h-11 min-w-11 items-center justify-center rounded-full text-sm text-ink/60 hover:bg-sand"
              >
                Close
              </button>
            </div>

            <p className="mt-4 rounded-lg border border-line bg-surface p-3 text-sm leading-6 text-ink/70">
              {consequence}
            </p>

            <form onSubmit={submit} className="mt-4 space-y-4">
              {selected.requires === "reason" ||
              selected.requires === "return_condition" ? (
                <div>
                  <label htmlFor="transition-reason" className="text-sm font-medium">
                    Reason <span className="text-danger">*</span>
                  </label>
                  <textarea
                    id="transition-reason"
                    required
                    rows={3}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base"
                  />
                </div>
              ) : null}

              {selected.requires === "courier" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="transition-courier" className="text-sm font-medium">
                      Courier <span className="text-danger">*</span>
                    </label>
                    <input
                      id="transition-courier"
                      required
                      value={courierName}
                      onChange={(event) => setCourierName(event.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
                    />
                  </div>
                  <div>
                    <label htmlFor="transition-tracking" className="text-sm font-medium">
                      Tracking code <span className="font-normal text-ink/60">(optional)</span>
                    </label>
                    <input
                      id="transition-tracking"
                      value={trackingCode}
                      onChange={(event) => setTrackingCode(event.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
                    />
                  </div>
                </div>
              ) : null}

              {selected.requires === "return_condition" ? (
                <fieldset>
                  <legend className="text-sm font-medium">Condition</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {(["sellable", "damaged"] as const).map((condition) => (
                      <label
                        key={condition}
                        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${
                          returnCondition === condition
                            ? "border-ink bg-surface"
                            : "border-line"
                        }`}
                      >
                        <input
                          type="radio"
                          name="return-condition"
                          value={condition}
                          checked={returnCondition === condition}
                          onChange={() => setReturnCondition(condition)}
                        />
                        {condition === "sellable" ? "Sellable — restock" : "Damaged — no restock"}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              <div>
                <label htmlFor="transition-note" className="text-sm font-medium">
                  Note <span className="font-normal text-ink/60">(optional)</span>
                </label>
                <textarea
                  id="transition-note"
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base"
                />
              </div>

              {error ? (
                <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs leading-5 text-danger">
                  {error}
                  {stale ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        router.refresh();
                      }}
                      className="ml-2 underline"
                    >
                      Refresh order
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex h-12 flex-1 items-center justify-center rounded-full bg-ink text-sm font-medium text-paper disabled:opacity-50"
                >
                  {busy ? "Saving…" : selected.label}
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="flex h-12 flex-1 items-center justify-center rounded-full border border-line text-sm"
                >
                  Keep current status
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
