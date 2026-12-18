import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ConsentSettingsButton } from "@/components/analytics/consent-banner";
import {
  PhoneIcon,
  TrackIcon,
  WhatsappIcon,
} from "@/components/storefront/header-icons";
import {
  SUPPORT_PHONE,
  SUPPORT_WHATSAPP,
  supportMailtoHref,
  supportTelHref,
  supportWhatsAppHref,
} from "@/lib/contact";
import { SUPPORT_EMAIL } from "@/lib/contact-server";
import { getCachedCategories } from "@/modules/catalog/cached";

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/returns", label: "Returns" },
  { href: "/shipping", label: "Shipping" },
  { href: "/contact", label: "Contact" },
] as const;

export async function SiteFooter() {
  const categories = await getCachedCategories();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-24 border-t border-ink/10 bg-page">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div id="about" className="scroll-mt-40" tabIndex={-1}>
            <h2 className="sr-only">About ThreeCart</h2>
            <Link
              href="/"
              aria-label="ThreeCart home"
              className="inline-block transition-opacity hover:opacity-85"
            >
              <Image
                src="/brand/threecart-logo.png"
                alt="ThreeCart"
                width={393}
                height={113}
                className="h-11 w-auto sm:h-12"
              />
            </Link>
            <p className="mt-4 max-w-lg text-sm leading-7 text-ink/65">
              ThreeCart is a Bangladesh-based online store for imported
              everyday accessories — baby care, grooming, kitchen and home.
              Order with Cash on Delivery; we call to confirm every order
              before dispatch.
            </p>

            <div className="mt-6 space-y-3">
              <div className="flex items-start gap-3 text-sm text-ink/70">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <span>Bangladesh</span>
              </div>
              <div className="flex items-start gap-3 text-sm">
                <MailIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <a
                  href={supportMailtoHref(SUPPORT_EMAIL)}
                  className="break-all text-ink/70 underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>
              </div>
              <div className="flex items-start gap-3 text-sm">
                <PhoneIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <a
                  href={supportTelHref()}
                  className="text-ink/70 underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  {SUPPORT_PHONE}
                </a>
              </div>
              <div className="flex items-start gap-3 text-sm">
                <WhatsappIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <a
                  href={supportWhatsAppHref(
                    SUPPORT_WHATSAPP,
                    "Hi ThreeCart, I have a question.",
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink/70 underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  WhatsApp {SUPPORT_WHATSAPP}
                </a>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <TrustChip icon={<BanknoteIcon />}>Cash on Delivery</TrustChip>
              <TrustChip icon={<TrackIcon className="h-3.5 w-3.5" />}>
                Nationwide delivery
              </TrustChip>
              <TrustChip icon={<ShieldIcon />}>No card details</TrustChip>
            </div>
          </div>

          <div className="rounded-2xl border border-line/70 bg-surface p-5 sm:p-6">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
              Need a hand?
            </p>
            <h2 className="mt-2 font-display text-2xl leading-tight">
              Track an order or read the common questions.
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink/60">
              Use the order number and access key from your confirmation
              message, or check ordering, delivery and Cash on Delivery
              answers.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/track"
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink/90"
              >
                Track order
              </Link>
              <Link
                href="/faq"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-line px-5 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent"
              >
                Read FAQs
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-12 grid gap-8 border-t border-ink/10 pt-10 sm:grid-cols-2 lg:grid-cols-4">
          <FooterColumn title="Shop">
            <FooterLink href="/shop">All products</FooterLink>
            {categories.map((category) => (
              <FooterLink
                key={category.id}
                href={`/category/${category.slug}`}
              >
                {category.name}
              </FooterLink>
            ))}
            <FooterLink href="/shop?sort=newest">New arrivals</FooterLink>
            <FooterLink href="/shop?sort=featured">Featured</FooterLink>
          </FooterColumn>

          <FooterColumn title="Help">
            <FooterLink href="/track">Track order</FooterLink>
            <FooterLink href="/faq#how-to-order">How to order</FooterLink>
            <FooterLink href="/faq#delivery-charge">
              Delivery charges
            </FooterLink>
            <FooterLink href="/faq#payment">Payment</FooterLink>
            <FooterLink href="/faq">FAQs</FooterLink>
          </FooterColumn>

          <FooterColumn title="Company">
            <FooterLink href="/#about">About us</FooterLink>
            <FooterLink href="/contact">Contact us</FooterLink>
          </FooterColumn>

          <div>
            <h2 className="text-base font-semibold text-accent">Pay with</h2>
            <div className="mt-3 rounded-2xl border border-line/70 bg-surface p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/30 text-accent">
                  <BanknoteIcon className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Cash on Delivery</p>
                  <p className="mt-0.5 text-xs leading-5 text-ink/60">
                    Pay when your parcel arrives.
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-5 text-ink/60">
                We call to confirm every order before dispatch. No card
                details are collected online.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-ink/10 pt-6 text-xs text-ink/60">
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5">
            {LEGAL_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex min-h-11 items-center transition-colors hover:text-accent sm:min-h-0 sm:py-1"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p>© {year} ThreeCart. All rights reserved.</p>
            <ConsentSettingsButton className="flex min-h-11 items-center text-xs text-ink/60 transition-colors hover:text-accent" />
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <h2 className="text-base font-semibold text-accent">{title}</h2>
      <ul className="mt-3">{children}</ul>
    </div>
  );
}

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const className =
    "flex min-h-11 items-center text-sm text-ink/65 transition-colors hover:text-accent sm:min-h-0 sm:py-1";

  return (
    <li>
      {href.startsWith("mailto:") ? (
        <a href={href} className={className}>
          {children}
        </a>
      ) : (
        <Link href={href} className={className}>
          {children}
        </Link>
      )}
    </li>
  );
}

function TrustChip({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line/60 bg-surface px-3 text-[11px] font-medium text-ink/70">
      <span aria-hidden="true" className="text-accent">
        {icon}
      </span>
      {children}
    </span>
  );
}

function MapPinIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 21s7-5.2 7-11a7 7 0 10-14 0c0 5.8 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

function MailIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M4 7l8 6 8-6" />
    </svg>
  );
}

function BanknoteIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M7 9h.01M17 15h.01" />
    </svg>
  );
}

function ShieldIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}
