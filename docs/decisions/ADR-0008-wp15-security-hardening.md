# ADR-0008: Security headers, CSRF, and rate limits

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP15 — security hardening

## Context

The local application handles staff sessions, customer PII, stock, and outbound
email. Before performance/staging, headers, CSRF, rate limits, dependencies, and
secret handling need a concrete baseline.

## Decision

1. **Nonce CSP in middleware.** Middleware generates a random nonce, sets
   `x-nonce` + CSP on the request and response, and all Next/JSON-LD scripts carry
   that nonce. Production script-src permits only self, the nonce, Turnstile,
   Tag Manager, and Meta Pixel. `frame-ancestors`, `object-src`, `base-uri`, and
   `form-action` are locked down.
2. **Dynamic rendering for nonces.** A per-request nonce requires dynamic
   rendering, so the root layout is `force-dynamic`. This removes ISR from the
   storefront; WP16 must restore performance with a CSP/caching strategy.
3. **Headers:** HSTS in production, nosniff, DENY framing, strict-origin
   referrer, restricted permissions, COOP, no X-Powered-By. Sensitive paths get
   `X-Robots-Tag: noindex, nofollow`.
4. **CSRF:** every cookie-authenticated mutation requires a same-origin `Origin`
   or `Sec-Fetch-Site: same-origin|none`. Missing both is rejected. Public
   checkout and signed webhooks are exempt by design.
5. **Rate limits:** login, 2FA verify, invitation accept, checkout quote,
   checkout order, search suggestions, product listing, admin APIs, and order
   confirmation. Admin uses 300/min per IP; login 10/15 min plus account lockout.
6. **Dependencies:** pnpm override forces PostCSS >=8.5.33 across Next/Tailwind/
   Vitest. `pnpm audit --prod` is clean at the time of this ADR.
7. **Secrets:** `.env` ignored; no provider keys or passwords in tracked files.
   Local PostgreSQL is bound to 127.0.0.1 only.

## Consequences

- Storefront pages are dynamic per request, increasing origin load and TTFB until
  WP16 optimization.
- Development CSP includes unsafe-eval/unsafe-inline for HMR; production does
  not allow unsafe-inline scripts.
- In-process rate limits reset on deploy and do not share across instances.
- Browser CSP violation checks, ZAP, Cloudflare origin lock, SSH/backup, and
  production monitoring remain launch/staging tasks.
- PostCSS override may need removal once Next ships a patched transitive version.
