/**
 * Public contact constants that are safe to import from client components.
 *
 * Never import `@/lib/env` here: this module is pulled into browser bundles
 * (for example by the product purchase panel), and `env` parses server-only
 * variables that do not exist in the browser.
 *
 * Server-only values live in `contact-server.ts`.
 */
export const SUPPORT_PHONE = "+8801895712707";
export const SUPPORT_WHATSAPP = "+8801895712707";
export const SUPPORT_EMAIL_PUBLIC = "threecartshopbd@gmail.com";

export function supportTelHref(phone: string = SUPPORT_PHONE): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function supportWhatsAppHref(
  phone: string = SUPPORT_WHATSAPP,
  message?: string,
): string {
  const digits = phone.replace(/\D/g, "");
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function supportMailtoHref(
  email: string = SUPPORT_EMAIL_PUBLIC,
): string {
  return `mailto:${email}`;
}
