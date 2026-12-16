"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type StreamStatus = "connecting" | "live" | "reconnecting";

type LiveOrder = {
  orderId: string;
  orderNumber: string;
};

export function AdminEventStream() {
  const router = useRouter();
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const [latest, setLatest] = useState<LiveOrder | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const source = new EventSource("/api/v1/admin/events");

    source.onopen = () => setStatus("live");
    source.onerror = () => setStatus("reconnecting");

    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          type?: string;
          orderId?: string;
          orderNumber?: string;
        };
        if (
          (payload.type === "order.created" ||
            payload.type === "order.updated" ||
            payload.type === "order.alert") &&
          payload.orderId &&
          payload.orderNumber
        ) {
          setLatest({ orderId: payload.orderId, orderNumber: payload.orderNumber });
          if (!refreshTimer.current) {
            refreshTimer.current = setTimeout(() => {
              refreshTimer.current = null;
              router.refresh();
            }, 400);
          }
        }
      } catch {
        // Ignore malformed events and keep the stream open.
      }
    };

    return () => {
      source.close();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [router]);

  const label =
    status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting";

  return (
    <div className="flex min-w-0 items-center gap-1.5 text-xs text-ink">
      <span className="inline-flex items-center gap-1.5" aria-live="polite">
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 rounded-full ring-1 ring-ink/30 ${
            status === "live"
              ? "bg-success"
              : status === "connecting"
                ? "bg-accent"
                : "bg-danger"
          }`}
        />
        <span className="sr-only xl:not-sr-only">{label}</span>
      </span>
      {latest ? (
        <Link
          href={`/admin/orders/${latest.orderId}`}
          className="hidden max-w-36 truncate font-medium underline sm:inline"
        >
          {latest.orderNumber}
        </Link>
      ) : null}
    </div>
  );
}
