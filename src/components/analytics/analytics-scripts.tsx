"use client";

import { useEffect, useState } from "react";
import { CONSENT_EVENT, getConsent, type Consent } from "@/lib/consent";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || null;
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || null;

function loadScript(id: string, src: string, onLoad?: () => void) {
  if (document.getElementById(id)) {
    onLoad?.();
    return;
  }
  const script = document.createElement("script");
  script.id = id;
  script.src = src;
  script.async = true;
  script.addEventListener("load", () => onLoad?.());
  document.head.appendChild(script);
}

function ensureGa(id: string) {
  window.dataLayer = window.dataLayer ?? [];
  window.gtag =
    window.gtag ??
    ((...args: unknown[]) => {
      window.dataLayer!.push(args);
    });

  loadScript("ga4-script", `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`, () => {
    window.gtag?.("js", new Date());
    window.gtag?.("config", id, { anonymize_ip: true });
  });
}

function ensurePixel(id: string) {
  if (window.fbq) {
    window.fbq("init", id);
    window.fbq("track", "PageView");
    return;
  }

  loadScript("meta-pixel-script", "https://connect.facebook.net/en_US/fbevents.js", () => {
    window.fbq?.("init", id);
    window.fbq?.("track", "PageView");
  });
}

export function AnalyticsScripts() {
  const [consent, setConsent] = useState<Consent | null>(null);

  useEffect(() => {
    setConsent(getConsent());
    const handler = (event: Event) => {
      setConsent((event as CustomEvent<Consent>).detail);
    };
    window.addEventListener(CONSENT_EVENT, handler);
    return () => window.removeEventListener(CONSENT_EVENT, handler);
  }, []);

  useEffect(() => {
    if (GA_ID) {
      if (consent?.analytics) {
        ensureGa(GA_ID);
      } else if (window.gtag) {
        (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`] =
          true;
      }
    }

    if (PIXEL_ID) {
      if (consent?.marketing) {
        ensurePixel(PIXEL_ID);
      } else if (window.fbq) {
        window.fbq("consent", "revoke");
      }
    }
  }, [consent]);

  return null;
}
