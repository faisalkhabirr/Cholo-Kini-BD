# E2E tests

Playwright covers the critical browser flows, axe checks, the RBAC matrix, and
360 px mobile layout. Vitest remains the unit/integration runner; do not mix the
two.

```bash
pnpm test:e2e
```

`playwright.config.ts` starts a dev server on port 3100, seeds the demo
catalogue, then creates the E2E fixtures:

- product slug `e2e-test-product`, SKU `E2E-SKU`, 1,000 opening units;
- users `e2e-moderator@cholokini.test`, `e2e-worker@cholokini.test`, and
  `e2e-manager@cholokini.test`;
- password `E2E-Password-123!`.

## Turnstile bypass

Checkout needs a Turnstile token. Browser tests run with
`NEXT_PUBLIC_TURNSTILE_TEST_BYPASS=1` and `TURNSTILE_TEST_BYPASS=1`. Both the
client and server check `NODE_ENV !== "production"`, and the server only accepts
the literal `e2e-test-token`. Never set these variables in production or
staging.

## Safety

`scripts/e2e-fixtures.ts` refuses to run when `NODE_ENV=production`. Cleanup
still deletes only the named fixture product/users and their orders; point
`DATABASE_URL` at a disposable test database.

## Specs

| File | Covers |
|---|---|
| `storefront.spec.ts` | consent gate, cart persistence/Escape, COD purchase → delivered |
| `cancel-return.spec.ts` | cancel with reason, failed → returned → sellable |
| `accessibility.spec.ts` | axe WCAG 2.0/2.1 A/AA; fails on serious/critical |
| `mobile.spec.ts` | 360 px home/PDP/cart/checkout overflow |
| `rbac.spec.ts` | Worker scope, permissions, anonymous access, CSRF origin |

Failed runs write screenshots, video, traces, and `error-context.md` under
`test-results/`. Both `test-results/` and `playwright-report/` are gitignored.
