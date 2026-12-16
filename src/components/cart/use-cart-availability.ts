"use client";

import { useEffect, useState } from "react";
import type { CartItem } from "./cart-store";

type AvailabilityState = {
  unavailable: Record<string, boolean>;
  checked: boolean;
};

/**
 * Re-checks cart stock against fresh server data on mount, when the tab gains
 * focus/visibility, and periodically while the cart is open. Only boolean
 * availability is fetched; stock numbers never reach the browser.
 */
export function useCartAvailability(
  items: CartItem[],
  enabled = true,
): AvailabilityState {
  const idsKey = [...new Set(items.map((item) => item.variantId))].sort().join(",");
  const [state, setState] = useState<AvailabilityState>({
    unavailable: {},
    checked: items.length === 0,
  });

  useEffect(() => {
    if (!enabled || idsKey.length === 0) {
      setState({ unavailable: {}, checked: true });
      return;
    }

    const variantIds = idsKey.split(",");
    let cancelled = false;
    let inFlight = false;

    async function check() {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch("/api/v1/cart/availability", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ variantIds }),
          cache: "no-store",
        });
        if (!response.ok) return;
        const body = (await response.json()) as {
          data?: { variants?: Array<{ variantId: string; inStock: boolean }> };
        };
        if (cancelled || !body.data?.variants) return;
        const next: Record<string, boolean> = {};
        for (const variant of body.data.variants) {
          next[variant.variantId] = !variant.inStock;
        }
        setState({ unavailable: next, checked: true });
      } catch {
        // Network error: keep the last known state; checkout re-validates too.
      } finally {
        inFlight = false;
      }
    }

    setState((previous) => ({ ...previous, checked: previous.checked }));
    void check();
    const onFocus = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const interval = window.setInterval(() => void check(), 30_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [enabled, idsKey]);

  return state;
}
