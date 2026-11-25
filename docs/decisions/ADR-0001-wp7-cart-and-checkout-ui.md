# ADR-0001: Client cart state and checkout form dependencies

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP7 — cart and checkout UI

## Context

The storefront has no customer accounts. The cart must survive reloads on the same
device, stay small, and remain untrusted. The checkout form has broad validation
(contact, Bangladeshi phone, cascading geo selects, optional fields) and must show
inline errors without re-rendering the whole page.

## Decision

Add three runtime dependencies for WP7:

| Dependency | Version | Purpose | Why this one |
|---|---|---|---|
| `zustand` | 5.x | Cart store with `persist` middleware | Small (~1 kB), no provider boilerplate, supports versioned `localStorage` persistence and controlled rehydration |
| `react-hook-form` | 7.x | Checkout form state | Uncontrolled inputs keep typing fast; built-in field errors, `aria-invalid` wiring, and submit handling |
| `@hookform/resolvers` | 7.x | Zod resolver for RHF | Reuses the same Zod contract on client and server; no duplicated validation rules |

The cart persists only product/variant IDs, quantities, display names, and display
prices under `ck_cart_v1`. Prices in `localStorage` are **not trusted**: WP8 and the
checkout quote endpoint re-read variant prices, stock, and delivery fees from
PostgreSQL before creating an order. No customer name, phone, address, or token is
written to the cart store.

## Alternatives considered

- **React Context + `useReducer`:** no dependency, but manual persistence,
  rehydration, and versioning; more code and easier to get hydration wrong.
- **Server-side cart:** requires customer accounts or session storage; the product
  deliberately has guest-only checkout and no accounts.
- **Server Actions for the form:** would still need client-side field state and
  inline validation; RHF is the smaller client layer.
- **Hand-written validation:** risks drifting from the server Zod contract.

## Consequences

- Cart state is client-only. Clearing browser storage loses the cart; this is
  acceptable for guest checkout.
- The checkout page renders a loading shell until persistence rehydrates, avoiding a
  flash of "empty cart".
- Bundle cost is limited to the checkout route and the storefront layout; the
  storefront shared bundle stays at 103 kB.
- WP8 must ignore client prices entirely and recompute totals server-side.
- Any cart schema change requires a new persist `version` and a migration.
