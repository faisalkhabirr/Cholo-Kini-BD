import type { ReactNode } from "react";
import "yet-another-react-lightbox/styles.css";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { CartHydrator } from "@/components/cart/cart-hydrator";
import { SiteFooter } from "@/components/storefront/site-footer";
import { SiteHeader } from "@/components/storefront/site-header";

export default function StorefrontLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <CartHydrator />
      <SiteHeader />
      {children}
      <SiteFooter />
      <CartDrawer />
    </div>
  );
}
