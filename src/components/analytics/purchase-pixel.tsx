"use client";

import { useEffect, useRef } from "react";
import { getConsent } from "@/lib/consent";
import type { OrderConfirmationItem } from "@/modules/orders/service";

export function PurchasePixel({
  orderId,
  orderNumber,
  status,
  totalMinor,
  items,
}: {
  orderId: string;
  orderNumber: string;
  status: string;
  totalMinor: number;
  items: OrderConfirmationItem[];
}) {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    if (!["confirmed", "ready", "shipped", "delivered"].includes(status)) return;
    sent.current = true;

    const consent = getConsent();
    if (!consent) return;

    const value = totalMinor / 100;
    const contents = items.map((item) => ({
      id: item.sku,
      quantity: item.qty,
      item_price: item.unitPriceMinor / 100,
    }));

    if (consent.analytics && window.gtag) {
      window.gtag("event", "purchase", {
        transaction_id: orderNumber,
        value,
        currency: "BDT",
        items: items.map((item) => ({
          item_id: item.sku,
          item_name: item.productName,
          item_variant: item.variantTitle ?? undefined,
          quantity: item.qty,
          price: item.unitPriceMinor / 100,
        })),
      });
    }

    if (consent.marketing && window.fbq) {
      window.fbq(
        "track",
        "Purchase",
        {
          value,
          currency: "BDT",
          content_ids: items.map((item) => item.sku),
          content_type: "product",
          contents,
          num_items: items.reduce((sum, item) => sum + item.qty, 0),
          order_id: orderNumber,
        },
        { eventID: `purchase:${orderId}` },
      );
    }
  }, [items, orderId, orderNumber, status, totalMinor]);

  return null;
}
