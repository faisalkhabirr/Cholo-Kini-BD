import type { Metadata } from "next";
import { PlusIcon } from "@/components/ui/icons";
import Link from "next/link";
import { formatBdt } from "@/lib/money";
import { SHIPPING_METHODS } from "@/lib/shipping";

export const metadata: Metadata = {
  title: "FAQs",
  description:
    "Answers about ordering, Cash on Delivery, phone confirmation and delivery at ThreeCart.",
};

const FAQS = [
  {
    id: "how-to-order",
    question: "How do I place an order?",
    answer:
      "Browse the catalogue, add what you need to the cart, and complete checkout. You can pay with Cash on Delivery when the parcel arrives.",
  },
  {
    id: "account",
    question: "Do I need an account?",
    answer:
      "No. Checkout is guest-based. We only ask for the details needed to confirm and deliver your order.",
  },
  {
    id: "phone-confirmation",
    question: "Will you call me?",
    answer:
      "Yes. We call every order to confirm it before dispatch. Please keep the phone number you enter at checkout reachable.",
  },
  {
    id: "delivery-charge",
    question: "How is delivery charged?",
    answer: `Delivery is ${SHIPPING_METHODS.map((method) => `${method.label} ${formatBdt(method.feeMinor)}`).join(" or ")}. The total is shown before you place the order.`,
  },
  {
    id: "delivery-area",
    question: "Where do you deliver?",
    answer: "We deliver across Bangladesh through our delivery partners.",
  },
  {
    id: "payment",
    question: "What payment methods do you accept?",
    answer:
      "Cash on Delivery is the available payment method at launch.",
  },
  {
    id: "tracking",
    question: "How do I track my order?",
    answer:
      "Use the Track Order page with your order number and the mobile number you used at checkout.",
  },
] as const;

export default function FaqPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
        Help
      </p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl">
        Frequently asked questions
      </h1>
      <p className="mt-4 max-w-xl text-sm leading-7 text-ink/60">
        Short answers to the questions we hear most. If your question is not
        here,{" "}
        <Link
          href="/contact"
          className="text-ink underline underline-offset-4 transition-colors hover:text-accent"
        >
          contact us
        </Link>
        .
      </p>

      <div className="mt-10 border-t border-line">
        {FAQS.map((item) => (
          <details
            id={item.id}
            key={item.id}
            className="group scroll-mt-32 border-b border-line py-5"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium [&::-webkit-details-marker]:hidden">
              {item.question}
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center text-accent transition-transform duration-200 group-open:rotate-45"
              >
                <PlusIcon className="h-5 w-5" />
              </span>
            </summary>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-ink/65">
              {item.answer}
            </p>
          </details>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-5 text-sm">
        <Link
          href="/track"
          className="inline-flex h-11 items-center rounded-full bg-ink px-6 font-medium text-paper transition-colors hover:bg-ink/90"
        >
          Track an order
        </Link>
        <Link href="/shop" className="text-ink/60 underline underline-offset-4 hover:text-ink">
          Continue shopping
        </Link>
      </div>
    </main>
  );
}
