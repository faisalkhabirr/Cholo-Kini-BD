import type { ReactNode } from "react";
import "yet-another-react-lightbox/styles.css";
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
      <AttributionCapture />
      <AnalyticsScripts />
      <CartHydrator />
      <SiteHeader />
      {children}
      <SiteFooter />
      <CartDrawer />
      <ConsentBanner />
    </div>
  );
}
