import type { Metadata } from "next";
import { CartNoticeBar } from "@/components/cart/cart-notice-bar";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { getCachedCartNotice } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const notice = await getCachedCartNotice();
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Cash on Delivery
      </p>
      <h1 className="mt-2 font-display text-4xl">Checkout</h1>
      <p className="mt-2 max-w-xl text-sm leading-6 text-ink/60">
        We call every order before dispatch. Choose Inside CTG (৳80) or Outside CTG
        (৳130) delivery at checkout.
      </p>
      <CartNoticeBar notice={notice} className="mt-6" />
      <CheckoutForm />
    </main>
  );
}
