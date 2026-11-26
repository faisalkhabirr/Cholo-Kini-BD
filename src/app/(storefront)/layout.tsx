import type { ReactNode } from "react";
import { AnalyticsScripts } from "@/components/analytics/analytics-scripts";
import { AttributionCapture } from "@/components/analytics/attribution-capture";
import { ConsentBanner } from "@/components/analytics/consent-banner";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { CartHydrator } from "@/components/cart/cart-hydrator";
import { SiteFooter } from "@/components/storefront/site-footer";
import { SiteHeader } from "@/components/storefront/site-header";

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-paper"
      >
        Skip to content
      </a>
      <AttributionCapture />
      <AnalyticsScripts />
      <CartHydrator />
      <SiteHeader />
      <div id="main-content" tabIndex={-1}>
        {children}
      </div>
      <SiteFooter />
      <CartDrawer />
      <ConsentBanner />
    </div>
  );
}
