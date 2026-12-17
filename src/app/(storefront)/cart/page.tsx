import type { Metadata } from "next";
import { CartNoticeBar } from "@/components/cart/cart-notice-bar";
import { CartPageView } from "@/components/cart/cart-page";
import { getCachedCartNotice } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cart",
  robots: { index: false, follow: false },
};

export default async function CartPage() {
  const notice = await getCachedCartNotice();
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Your selection
      </p>
      <h1 className="mt-2 font-display text-4xl">Cart</h1>
      <CartNoticeBar notice={notice} className="mt-6" />
      <CartPageView />
    </main>
  );
}
