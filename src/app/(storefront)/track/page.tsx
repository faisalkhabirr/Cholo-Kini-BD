import type { Metadata } from "next";
import Link from "next/link";
import { TrackForm } from "./track-form";

export const metadata: Metadata = {
  title: "Track order",
  description: "Track a Cholo Kini order with the order number and access key.",
  robots: { index: false, follow: false },
};

export default function TrackPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Orders
      </p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl">
        Track your order
      </h1>
      <p className="mt-4 text-sm leading-7 text-ink/60">
        Enter the order number and access key from your confirmation message.
        The access key is private to your order.
      </p>

      <TrackForm />

      <p className="mt-8 text-sm leading-6 text-ink/60">
        Missing the access key? Check the confirmation email or message we sent
        when the order was placed. For anything else, see the{" "}
        <Link href="/faq" className="underline underline-offset-4 hover:text-ink">
          FAQs
        </Link>
        .
      </p>
    </main>
  );
}
