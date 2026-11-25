import type { Metadata } from "next";
import { CartPageView } from "@/components/cart/cart-page";

export const metadata: Metadata = {
  title: "Cart",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Your selection
      </p>
      <h1 className="mt-2 font-display text-4xl">Cart</h1>
      <CartPageView />
    </main>
  );
}
