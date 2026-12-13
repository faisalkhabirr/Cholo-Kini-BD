/**
 * Public contact constants that are safe to import from client components.
 *
 * Never import `@/lib/env` here: this module is pulled into browser bundles
 * (for example by the product purchase panel), and `env` parses server-only
 * variables that do not exist in the browser.
 *
 * Server-only values live in `contact-server.ts`.
 */
export const SUPPORT_PHONE = "";
export const SUPPORT_WHATSAPP = "";
