"use client";

import { useEffect } from "react";
import { useCartStore } from "./cart-store";

export function CartHydrator() {
  useEffect(() => {
    void Promise.resolve(useCartStore.persist.rehydrate())
      .catch(() => undefined)
      .finally(() => useCartStore.getState().setHasHydrated(true));
  }, []);

  return null;
}
