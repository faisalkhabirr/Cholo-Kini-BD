"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// TC- is current; CK- shipped before the rename and must keep working.
const ORDER_NUMBER_PATTERN = /^(?:CK|TC)-\d{8}-\d{4}$/i;

export function TrackForm({ defaultOrderNumber = "" }: { defaultOrderNumber?: string }) {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState(defaultOrderNumber);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  return (
    <form
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        const number = orderNumber.trim().toUpperCase();

        if (!ORDER_NUMBER_PATTERN.test(number)) {
          setError("Enter your order number, for example TC-20261201-1234.");
          return;
        }
        if (!phone.trim()) {
          setError("Enter the mobile number you used at checkout.");
          return;
        }

        setError(null);
        setSubmitting(true);
        try {
          const response = await fetch("/api/v1/orders/track", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ orderNumber: number, phone }),
          });
          const body = (await response.json().catch(() => null)) as {
            data?: { redirectTo?: string };
            detail?: string;
          } | null;
          if (!response.ok || !body?.data?.redirectTo) {
            setError(
              body?.detail ??
                "We could not find an order with that number and phone number.",
            );
            return;
          }
          router.push(body.data.redirectTo);
        } catch {
          setError("Network error. Check your connection and try again.");
        } finally {
          setSubmitting(false);
        }
      }}
      className="mt-8 space-y-5"
    >
      <div>
        <label htmlFor="track-order-number" className="text-sm font-medium">
          Order number
        </label>
        <input
          id="track-order-number"
          name="orderNumber"
          type="text"
          value={orderNumber}
          onChange={(event) => setOrderNumber(event.target.value)}
          placeholder="TC-20261201-1234"
          autoComplete="off"
          spellCheck={false}
          className="mt-2 h-11 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink outline-none placeholder:text-ink/60 focus:border-accent"
        />
      </div>

      <div>
        <label htmlFor="track-phone" className="text-sm font-medium">
          Mobile number used at checkout
        </label>
        <input
          id="track-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="01XXXXXXXXX"
          aria-describedby="track-phone-hint"
          className="mt-2 h-11 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink outline-none placeholder:text-ink/60 focus:border-accent"
        />
        <p id="track-phone-hint" className="mt-2 text-xs leading-5 text-ink/65">
          Use the same number you gave us when you placed the order.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="flex h-12 w-full items-center justify-center rounded-full bg-ink text-sm font-medium text-paper transition-colors hover:bg-ink/90 disabled:opacity-60"
      >
        {submitting ? "Checking…" : "Track my order"}
      </button>
    </form>
  );
}
