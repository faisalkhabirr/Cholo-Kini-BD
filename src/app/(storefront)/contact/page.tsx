import type { Metadata } from "next";
import Link from "next/link";
import {
  SUPPORT_PHONE,
  SUPPORT_WHATSAPP,
  supportMailtoHref,
  supportTelHref,
  supportWhatsAppHref,
} from "@/lib/contact";
import { SUPPORT_EMAIL } from "@/lib/contact-server";

export const metadata: Metadata = {
  title: "Contact us",
  description:
    "Call, WhatsApp or email ThreeCart about an order, a return, or a product question. Support hours and what to include.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Help
      </p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl">Contact us</h1>
      <p className="mt-4 max-w-xl text-sm leading-7 text-ink/65">
        Call, WhatsApp or email us — include your order number so we can find
        the order without asking twice.
      </p>

      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-line/70 bg-surface p-5">
          <h2 className="font-display text-xl">Email</h2>
          <p className="mt-2 text-sm leading-7 text-ink/65">
            <a
              href={supportMailtoHref(SUPPORT_EMAIL)}
              className="break-all text-ink underline underline-offset-4 transition-colors hover:text-accent"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
          <p className="mt-2 text-xs leading-6 text-ink/50">
            We aim to reply within one business day.
          </p>
        </div>

        <div className="rounded-2xl border border-line/70 bg-surface p-5">
          <h2 className="font-display text-xl">Phone & WhatsApp</h2>
          <p className="mt-2 text-sm leading-7 text-ink/65">
            <a
              href={supportTelHref()}
              className="text-ink underline underline-offset-4 transition-colors hover:text-accent"
            >
              Call: {SUPPORT_PHONE}
            </a>
          </p>
          <p className="mt-1 text-sm leading-7 text-ink/65">
            <a
              href={supportWhatsAppHref(
                SUPPORT_WHATSAPP,
                "Hi ThreeCart, I have a question.",
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink underline underline-offset-4 transition-colors hover:text-accent"
            >
              WhatsApp: {SUPPORT_WHATSAPP}
            </a>
          </p>
        </div>

        <div className="rounded-2xl border border-line/70 bg-surface p-5">
          <h2 className="font-display text-xl">Support hours</h2>
          <p className="mt-2 text-sm leading-7 text-ink/65">
            Every day, 10:00–20:00 (Asia/Dhaka).
          </p>
          <p className="mt-2 text-xs leading-6 text-ink/50">
            Messages sent outside these hours are answered the next day.
          </p>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="before-you-write">
        <h2 id="before-you-write" className="font-display text-2xl">
          Before you write
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-ink/65">
          <li>
            For an order question, include the order number (for example
            CK-20261207-0001) and the phone number used at checkout.
          </li>
          <li>
            For a damaged or wrong item, attach a photo of the item and the
            packaging, and tell us whether you want a replacement or a refund.
          </li>
          <li>
            For a delivery delay, check the{" "}
            <Link
              href="/track"
              className="text-ink underline underline-offset-4 transition-colors hover:text-accent"
            >
              Track Order
            </Link>{" "}
            page first; it shows the latest status we have.
          </li>
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="quick-links">
        <h2 id="quick-links" className="font-display text-2xl">
          Quick links
        </h2>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/track"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink/90"
          >
            Track an order
          </Link>
          <Link
            href="/faq"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-5 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent"
          >
            Read FAQs
          </Link>
          <Link
            href="/returns"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-5 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent"
          >
            Returns and refunds
          </Link>
        </div>
      </section>

      <section className="mt-10 border-t border-line pt-8" aria-labelledby="business">
        <h2 id="business" className="font-display text-2xl">
          ThreeCart
        </h2>
        <p className="mt-3 text-sm leading-7 text-ink/65">
          We are an online store based in Bangladesh and deliver nationwide
          through courier partners. Every order is confirmed by phone before
          dispatch, and payment is Cash on Delivery.
        </p>
      </section>
    </main>
  );
}
