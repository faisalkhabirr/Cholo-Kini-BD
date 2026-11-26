# ADR-0007: Consent-gated analytics and purchase measurement

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP14 — SEO, analytics, and Meta

## Context

The storefront needs GA4 and Meta measurement without sending raw PII, firing
conversion events before confirmation, or loading tracking scripts before consent.

## Decision

1. **Consent is explicit and stored client-side.** `ck_consent` records
   analytics/marketing choices for 180 days. Necessary storage keeps the cart and
   consent choice. Scripts and client events check consent every time.
2. **Scripts load only after consent.** GA4 and Meta Pixel are injected at runtime,
   not in the base layout. Withdrawing consent disables GA and revokes Pixel
   consent; scripts already loaded cannot be un-downloaded.
3. **Client events:** page view (Pixel), `view_item`/ViewContent,
   `add_to_cart`/AddToCart, `begin_checkout`/InitiateCheckout. Parameters contain
   product IDs, names, prices, quantities, and order number only.
4. **Purchase is server-first.** Confirming an order calls the GA4 Measurement
   Protocol and Meta CAPI with deterministic event/transaction IDs:
   `purchase:{orderId}`. The call happens after the DB transaction and audit;
   failures are logged and do not reverse confirmation.
5. **Consent is persisted on the order.** Checkout sends analytics/marketing
   consent; `orders.analytics_consent` and `orders.marketing_consent` gate the
   server events. Missing consent means no server measurement.
6. **Hashed identifiers only.** Meta receives SHA-256 email, phone digits, and
   hashed external ID. GA4 receives a hashed client ID. Raw phone/email/address,
   access keys, and order URLs with keys never leave in analytics payloads.
7. **Client-side Purchase is a dedupe backup.** If a customer revisits a
   confirmed order page with consent, Pixel/GA4 fire Purchase using the same
   `purchase:{orderId}` event ID as CAPI, so Meta can deduplicate.
8. **First-touch attribution.** UTM/`fbclid` from the first landing are stored in
   `ck_attribution` for 90 days and attached to checkout; no PII.
9. **SEO.** Home adds Organization + WebSite/SearchAction JSON-LD. Existing
   product metadata, canonical URLs, sitemap, robots, and product/breadcrumb
   JSON-LD remain.

## Consequences

- Analytics is off by default until the visitor chooses.
- Orders placed before consent was granted carry `false` flags; staff cannot
  retroactively change consent.
- No Lead event is sent at placement yet; Purchase on confirmed is the measured
  conversion.
- CAPI/GA calls have no queue/retry; a provider outage loses the server event.
  Client-side Purchase can still fire on a later order-page visit.
- Meta/GA credentials remain env-only and are never exposed to the client except
  the public measurement/pixel IDs.
