# ADR-0009: Performance and accessibility strategy after nonce CSP

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP16 — performance and accessibility

## Context

WP15 required a per-request CSP nonce, which forced all pages to render
dynamically and removed ISR. The storefront still needs fast first paint, a small
client bundle, keyboard support, and reduced-motion behaviour.

## Decision

1. **Keep the strict nonce CSP.** We do not weaken production `script-src` for
   static-page speed. Instead, reduce DB work behind the dynamic render with
   `unstable_cache`:
   - banners/products/products detail: 60s;
   - categories/brands: 300s.
   No cache tags yet; catalogue edits can take up to 5 minutes to appear on
   cached reads.
2. **Split the PDP lightbox.** `yet-another-react-lightbox` + thumbnail/zoom
   plugins load in a separate chunk only after the customer opens the image.
   PDP first-load JS dropped from ~167 kB to ~150 kB.
3. **Image priority.** The first four product-grid images on listing pages use
   `priority`; PDP first image already did.
4. **No web font download.** The design uses system serif/sans stacks; there is
   no font network request to optimize.
5. **Accessibility fixes:** skip links on storefront/admin, focus trap in the
   cart drawer and admin transition dialog, visible focus ring, reduced-motion
   CSS, carousel pause/play, and autoplay disabled when reduced motion is set.
6. **Measurement honesty:** local TTFB and build sizes are measured. LCP, CLS,
   INP, axe, and real 360/390 px screenshots were not available without a
   browser; they remain WP17/launch checks.

## Consequences

- Dynamic HTML remains the origin cost; `unstable_cache` reduces DB load but not
  full-page render work. Load testing is required before accepting 2k VUs.
- Catalogue changes may lag up to 5 minutes on cached home/product reads.
- The lightbox has a small delay on first open while its chunk loads.
- Accessibility is improved structurally but not yet verified by axe or a screen
  reader.
- If WP17/18 finds LCP unacceptable, revisit CSP/hash/cache strategy with a new
  ADR; do not silently add `unsafe-inline`.
