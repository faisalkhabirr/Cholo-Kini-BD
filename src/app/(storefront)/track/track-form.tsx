"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// TC- is current; CK- shipped before the rename and must keep working.
const ORDER_NUMBER_PATTERN = /^(?:CK|TC)-\d{8}-\d{4}$/i;
const ACCESS_KEY_PATTERN = /^[A-Za-z0-9_-]{20,100}$/;

export function TrackForm() {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const number = orderNumber.trim().toUpperCase();
        const key = accessKey.trim();

        if (!ORDER_NUMBER_PATTERN.test(number)) {
          setError("Enter your order number, for example CK-20261201-1234.");
          return;
        }
        if (!ACCESS_KEY_PATTERN.test(key)) {
          setError(
            "Enter the access key from your confirmation link — the long code after “key=”.",
          );
          return;
        }

        setError(null);
        router.push(
          `/order/${encodeURIComponent(number)}?key=${encodeURIComponent(key)}`,
        );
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
          placeholder="CK-20261201-1234"
          autoComplete="off"
          spellCheck={false}
          className="mt-2 h-11 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink outline-none placeholder:text-ink/60 focus:border-accent"
        />
      </div>

      <div>
        <label htmlFor="track-access-key" className="text-sm font-medium">
          Access key
        </label>
        <input
          id="track-access-key"
          name="accessKey"
          type="text"
          value={accessKey}
          onChange={(event) => setAccessKey(event.target.value)}
          placeholder="From your confirmation link"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="track-access-key-hint"
          className="mt-2 h-11 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink outline-none placeholder:text-ink/60 focus:border-accent"
        />
        <p id="track-access-key-hint" className="mt-2 text-xs leading-5 text-ink/65">
          The confirmation link looks like /order/TC-…?key=… — copy the part
          after <span className="font-mono">key=</span>.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        className="flex h-12 w-full items-center justify-center rounded-full bg-ink text-sm font-medium text-paper transition-colors hover:bg-ink/90"
      >
        Track my order
      </button>
    </form>
  );
}
