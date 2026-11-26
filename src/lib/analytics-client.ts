"use client";

import { getConsent } from "@/lib/consent";

export type ClientEventParams = Record<string, unknown>;

export function trackClientEvent(
  gaEvent: string,
  metaEvent: string | null,
  params: ClientEventParams,
): void {
  if (typeof window === "undefined") return;
  const consent = getConsent();
  if (!consent) return;

  if (consent.analytics && window.gtag) {
    window.gtag("event", gaEvent, params);
  }
  if (consent.marketing && metaEvent && window.fbq) {
    window.fbq("track", metaEvent, params);
  }
}
