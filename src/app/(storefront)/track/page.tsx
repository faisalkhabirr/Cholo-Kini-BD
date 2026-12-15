import type { Metadata } from "next";
import Link from "next/link";
import { TrackForm } from "./track-form";

export const metadata: Metadata = {
  title: "Track order",
  description: "Track a ThreeCart order with the order number and checkout phone number.",
  robots: { index: false, follow: false },
};

const ORDER_NUMBER_PATTERN = /^(?:CK|TC)-\d{8}-\d{4}$/i;

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const order = typeof params.order === "string" ? params.order.trim().toUpperCase() : "";
  const defaultOrderNumber = ORDER_NUMBER_PATTERN.test(order) ? order : "";

  return (
    <main className="mx-auto max-w-xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Orders
      </p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl">
        Track your order
      </h1>
      <p className="mt-4 text-sm leading-7 text-ink/60">
        Enter your order number and the mobile number you used at checkout to
        see your order status and delivery details.
      </p>

      <TrackForm defaultOrderNumber={defaultOrderNumber} />

      <p className="mt-8 text-sm leading-6 text-ink/60">
        Your order number is in the confirmation email or message we sent when
        the order was placed. For anything else, see the{" "}
        <Link href="/faq" className="underline underline-offset-4 hover:text-ink">
          FAQs
        </Link>
        .
      </p>
    </main>
  );
}
