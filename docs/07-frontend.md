# 07. Frontend plan

## 1. Page map

| Route | Page | Rendering | Notes |
|---|---|---|---|
| `/` | Home | Server + ISR 60s | Hero carousel, categories, featured, new arrivals |
| `/shop` | All products | Server + ISR | Fallback listing |
| `/category/[slug]` | Category | Server + ISR | Breadcrumbs, category copy |
| `/product/[slug]` | PDP | Server + ISR; availability client | Gallery, variants, CTAs |
| `/search` | Search | Server, dynamic | `noindex` |
| `/cart` | Cart | Client shell | Drawer fallback |
| `/checkout` | Checkout | Server shell + client form | `no-store`; Turnstile |
| `/order/[orderNumber]` | Confirmation | Server, access key | `no-store` |
| `/track` | Track order | Client form + server action | Order + phone |
| `/about`, `/contact`, `/faq`, `/privacy`, `/terms`, `/returns`, `/shipping` | Static | Content |
| `/admin/...` | Admin | Server shell + client | See `08-admin.md` |
| `not-found.tsx`, `error.tsx` | 404/error | — | Useful recovery links |
| `/sitemap.xml`, `/robots.txt`, `/api/og/product/[slug]` | Generated | — | SEO |

## 2. Component structure

```text
src/components/
├─ ui/            button, input, select, dialog, sheet, table, badge,
│                 skeleton, toast, empty-state
├─ storefront/    header, mobile-nav, search-dialog, footer, hero-carousel,
│                 category-grid, product-card, product-grid, filter-sidebar,
│                 mobile-filter-sheet, sort-select, pagination, trust-strip
├─ product/       gallery, lightbox, variant-selector, quantity-stepper,
│                 price, stock-badge, add-to-cart-bar, product-jsonld
├─ cart/          drawer, line, summary, empty
├─ checkout/      form, contact-fields, address-fields, delivery-method,
│                 order-summary, turnstile
└─ admin/         shell, sidebar, topbar, dashboard-cards, orders-table,
                  order-detail, timeline, transition-dialog, notes-panel,
                  inventory-table, adjust-stock-dialog, movement-history,
                  product-form, image-uploader, variant-editor, reports,
                  staff-table, audit-table
```

Rules:
- `components/ui` has no domain logic.
- Storefront components receive plain props; no DB access.
- Admin tables/forms are client components fed by `/api/v1`.
- Every interactive component has loading, empty, error, disabled states.
- No component imports Drizzle/pg.

## 3. Design system

### Brand attributes

Quiet, precise, tactile, trustworthy. Real product photography, generous whitespace, one accent, no fake urgency.

### Colour tokens

| Token | Hex | Use |
|---|---|---|
| `--color-ink` | `#0B0B0C` | Text, primary buttons |
| `--color-paper` | `#FAFAF7` | Page background |
| `--color-surface` | `#FFFFFF` | Cards/sheets |
| `--color-sand` | `#EDE8DF` | Bands/placeholders |
| `--color-line` | `#E3E0D8` | Borders |
| `--color-accent` | `#B4532A` | Links/focus/selected |
| `--color-success` | `#1F6F5C` | In stock |
| `--color-danger` | `#B42318` | Errors/destructive |
| `--color-muted` | `#71717A` | Meta/disabled |

WCAG AA contrast for body text. Accent is not body text.

### Typography

- Display: **Instrument Serif** (self-hosted, subset Latin).
- UI/body: **Manrope**.
- Bangla: **Noto Sans Bengali** only on Bangla content.
- Prices: Manrope tabular numerals.
- Scale: display 40–72px, H1 32–48, H2 24–32, body 16, small 13–14, admin tables 13–14.
- `next/font`, `display: swap`, preload only the display font; no layout shift.

### Spacing and shape

- 4px scale: 4, 8, 12, 16, 24, 32, 48, 64, 96.
- Container 1280px; gutters 16/24/32.
- Section padding 48–64 mobile, 80–96 desktop.
- Product grid 2/3/4 columns; 4:5 image.
- Radii 8 input, 12 card, 20 hero.
- Borders 1px; subtle shadows only on sheets/lightbox.
- Motion 180–240ms, ease-out; respect reduced motion.

### Buttons

- Primary ink; accent for one CTA only; secondary outline; destructive danger.
- 48px height, 44px minimum target, visible focus ring.
- Loading state preserves width; icon-only buttons have `aria-label`.

### Product card

- 4:5 image, second-image hover, 2-line name, price/compare-at, In/Out text.
- Single-variant: Add to Cart; multi-variant: Choose options.
- Out-of-stock cards dimmed but browsable.
- No fake ratings/reviews.

## 4. Gallery

- `next/image` with correct `sizes`; first image `priority`; blurhash placeholder.
- Desktop hover zoom + click lightbox; mobile swipe (Embla) + pinch zoom (lightbox).
- Thumbnails rails; arrow keys; Escape; focus trap; alt text from admin.
- Lightbox lazy-loaded on first open; video Phase 2.
- Upload pipeline: 8 MB max, JPEG/PNG/WebP, magic bytes, sharp re-encode, EXIF strip, 400/800/1600/2400 AVIF + WebP, R2 immutable keys.
- `ProductImage` uses `next/image` with `unoptimized` because the variants are already optimized on R2; keep `sizes` and explicit width/height to prevent CLS.
- No runtime image transformations at request time.

## 5. Hero carousel

- Embla; 5s autoplay; pause hover/focus/hidden; swipe; arrows/dots; keyboard.
- `prefers-reduced-motion` disables autoplay.
- First slide priority; fixed aspect ratio (16:9 desktop, 4:5 mobile) to prevent CLS.
- Max 3 active slides; one headline, one line, one CTA.
- Analytics `banner_impression`/`banner_click`.

## 6. Mobile-first

- Design at 360×800; test 390, 412, 768, 1024, 1440.
- Sticky bottom PDP bar (price + Add to Cart/Buy Now); sticky checkout submit.
- Filters as bottom sheet; native selects for geo; `inputmode="tel"`; 16px inputs.
- 44px targets; no hover-only actions; safe-area insets.
- Initial JS ≤170 KB gzip; lazy-load lightbox/charts; no autoplay video.
- Skeletons for grid/PDP/order; retry banner on poor network.
- Cart persists in localStorage (`ck_cart_v1`) for 30 days; validate at checkout.

## 7. Cart and checkout UX

- Add to Cart opens drawer (right desktop, bottom sheet mobile).
- Buy Now: one item, straight to checkout.
- Quantity limits: 5/line, 20/order.
- One-page checkout: contact, address, review; sticky summary desktop, collapsible mobile.
- Phone `+880` prefix; normalize on blur.
- Delivery fee updates on district; free-over progress.
- COD preselected with explanation.
- Submit disabled while pending; retries same idempotency key.
- `OUT_OF_STOCK`: highlight lines, offer remove/reduce.
- `PRICE_CHANGED`: show old/new total; require confirmation.
- Success: redirect to confirmation with access key; clear cart only after success.

## 8. SEO and social

- Metadata API, title template, canonical.
- Product title includes name, price, brand; description 120–160 chars.
- `noindex` on admin, cart, checkout, order, search, deep filters.
- OG/Twitter tags; 1200×630 PNG per product via `/api/og/product/[slug]`.
- JSON-LD: Organization, WebSite SearchAction, BreadcrumbList, Product/Offer, ItemList, FAQ.
- Sitemap dynamic; robots disallow admin/API/cart/checkout/order/track.
- Meta domain verification; `fb:app_id`; `facebookexternalhit` allowed.
- Absolute URLs from `APP_URL`; no PII in URLs.
- Unique category/product copy, alt text, internal links.
- Facebook/WhatsApp preview test after domain is live.

**WP14 implementation:** consent banner, consent-gated GA4/Meta scripts, client view/cart/checkout events, server Purchase on confirmation, hashed CAPI/GA identifiers, client Purchase dedupe backup, first-touch UTM/fbclid cookie, and Organization/WebSite JSON-LD. Lead on placement is not implemented yet.

## 9. Analytics events

| Event | When | Destination |
|---|---|---|
| `page_view` | Public page | GA4/Pixel |
| `view_item` | PDP | GA4/Pixel ViewContent |
| `add_to_cart` | Add | GA4/Pixel |
| `begin_checkout` | Checkout view | GA4/Pixel |
| `lead` | Order placed | Pixel Lead + CAPI |
| `purchase` | Order confirmed | Pixel Purchase + CAPI |
| `search` | Search submit | GA4 |
| `track_order` | Tracking success | GA4 |
| `banner_click` | CTA | GA4 |

- Pixel/CAPI share `event_id` for dedupe.
- Purchase on Confirmed, not placement.
- Hash PII (SHA-256) for CAPI; never send raw phone/email.
- Consent banner; checkout works without marketing consent.
- UTM/`fbclid` captured and attached to order.

## 10. Performance budgets

| Metric | Budget |
|---|---|
| LCP | ≤2.5s p75 mobile |
| CLS | ≤0.1 |
| INP | ≤200ms |
| TTFB (cached) | ≤800ms |
| Initial JS | ≤170KB gzip |
| Hero image | ≤200KB |
| PDP above-fold images | ≤400KB |
| API p95 | ≤500ms |

Mechanisms: RSC, server-rendered HTML, image variants, lazy JS, font subsetting, ISR/tag cache, Cloudflare static/image cache, no heavy UI libraries, Lighthouse CI.

**WP16 local observations:** PDP 150 kB first-load after lazy lightbox split; home 121 kB; checkout 159 kB; shared 103 kB. Warm TTFB locally 10–60 ms. Home/product/category/brand data cached 60–300 s behind dynamic nonce-CSP pages. LCP/CLS/INP/axe/screen-reader and 360 px visual checks remain WP17.

## 11. Accessibility

- WCAG 2.1 AA: contrast, labels, focus, keyboard, alt text.
- Dialogs/sheets focus trap; Escape closes; return focus.
- Carousel pause control; reduced motion.
- `aria-live` for cart/order status; errors linked with `aria-describedby`.
- No colour-only status.
- Test with keyboard and a screen reader on key flows.

## 12. Content rules

- Factual specs, what’s in the box, compatibility, warranty/replacement.
- Real photos; no watermarked supplier images if avoidable.
- No fake discounts/reviews/countdowns.
- English UI; Bangla product content allowed with `lang="bn"`.
- Show COD, delivery fee/time, return policy near CTAs.
