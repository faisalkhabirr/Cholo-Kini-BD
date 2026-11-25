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
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="inline-flex items-center gap-1.5" aria-live="polite">
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${
            status === "live"
              ? "bg-success"
              : status === "connecting"
                ? "bg-accent"
                : "bg-danger"
          }`}
        />
        {label}
      </span>
      {latest ? (
        <Link
          href={`/admin/orders/${latest.orderId}`}
          className="truncate underline hover:text-ink"
        >
          {latest.orderNumber}
        </Link>
      ) : null}
    </div>
  );
}
