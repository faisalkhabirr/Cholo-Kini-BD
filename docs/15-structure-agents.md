# 15. Project structure and AI working rules

## 1. Repository structure

```text
cholo-kini/
├─ AGENTS.md
├─ plan.md
├─ README.md
├─ docs/
│  ├─ 01-overview.md ... 15-structure-agents.md
│  ├─ decisions/ADR-*.md
│  ├─ runbooks/
│  └─ api/openapi.json
├─ src/
│  ├─ app/
│  │  ├─ (storefront)/...
│  │  ├─ (admin)/admin/...
│  │  ├─ api/v1/...
│  │  ├─ api/webhooks/...
│  │  ├─ api/health/route.ts
│  │  ├─ api/og/product/[slug]/route.tsx
│  │  ├─ layout.tsx
│  │  ├─ globals.css
│  │  ├─ sitemap.ts
│  │  └─ robots.ts
│  ├─ modules/
│  │  ├─ auth/service.ts
│  │  ├─ catalog/service.ts
│  │  ├─ catalog/public.ts
│  │  ├─ catalog/schemas.ts
│  │  ├─ catalog/errors.ts
│  │  ├─ inventory/service.ts
│  │  ├─ orders/service.ts
│  │  ├─ checkout/service.ts
│  │  ├─ delivery/service.ts
│  │  ├─ media/service.ts
│  │  ├─ media/sharp.ts
│  │  ├─ media/r2.ts
│  │  ├─ media/types.ts
│  │  └─ media/errors.ts
│  │  ├─ notifications/service.ts
│  │  ├─ reports/service.ts
│  │  ├─ settings/service.ts
│  │  └─ audit/service.ts
│  ├─ components/
│  │  ├─ ui/
│  │  ├─ storefront/
│  │  ├─ product/
│  │  ├─ cart/
│  │  ├─ checkout/
│  │  └─ admin/
│  ├─ db/
│  │  ├─ index.ts
│  │  ├─ seed.ts
│  │  └─ schema/
│  │     ├─ index.ts
│  │     ├─ enums.ts
│  │     ├─ staff.ts
│  │     ├─ geo.ts
│  │     ├─ catalog.ts
│  │     ├─ orders.ts
│  │     ├─ inventory.ts
│  │     └─ ops.ts
│  ├─ lib/
│  │  ├─ env.ts
│  │  ├─ money.ts
│  │  ├─ phone.ts
│  │  ├─ rate-limit.ts
│  │  ├─ result.ts
│  │  ├─ logger.ts
│  │  └─ cache.ts
│  └─ server/
│     ├─ worker.ts
│     └─ jobs/{email,expiry,reconcile}.ts
├─ tests/
│  ├─ unit/
│  ├─ integration/
│  ├─ e2e/
│  └─ factories/
├─ scripts/
│  ├─ create-owner.ts
│  ├─ seed-geo.ts
│  ├─ db-ping.ts
│  └─ smoke.sh
├─ docker/
│  ├─ Dockerfile
│  ├─ docker-compose.yml
│  └─ Caddyfile
├─ drizzle/
├─ .github/workflows/ci.yml
├─ package.json
├─ pnpm-lock.yaml
├─ tsconfig.json
├─ next.config.ts
├─ eslint.config.mjs
├─ prettier.config.mjs
└─ vitest.config.mts
```

WP0/WP1 currently have the root, `src/app`, `src/db` (schema + seed), `src/lib`, tests, scripts, docs, and `drizzle/` migrations. Domain module folders are added in WP2+.

## 2. Module boundaries

| Rule | Why |
|---|---|
| Business logic only in `src/modules/<name>/service.ts` | One place to test/change |
| Routes validate, authorize, call service, map HTTP | Thin controllers |
| Only `src/db/index.ts` creates Drizzle/pg | One pool, easy mocking |
| Modules call other modules’ services, not tables | Boundaries/extraction |
| R2 only in `media`; Resend only in `notifications`; auth only in `auth` | Vendor isolation |
| No DB imports in components/client | Security/bundle |
| `server-only` on server modules | Prevent client leaks |
| Zod schemas shared by routes/forms/tests | One contract |
| Money/stock changes only via services | Integrity |

## 3. AI workflow

1. Read `AGENTS.md`, `docs/13-roadmap.md`, and the relevant docs.
2. Write a short plan: files, tests, assumptions, acceptance.
3. **Stop for explicit approval.**
4. Implement the smallest vertical slice: DB → service → API → UI → tests.
5. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
6. Report acceptance criteria with real output.
7. Do not commit/push unless told.
8. Update docs/OpenAPI/ADR if behavior changed.

### Prompt template

```text
You are implementing WP<N> only.

Read:
- AGENTS.md
- docs/13-roadmap.md (WP<N>)
- docs/04-database.md, 05-api.md, 06-orders-inventory.md as relevant

Goal: <one sentence>

Files to change:
- ...

Out of scope:
- ...

Acceptance:
- ...

Constraints:
- Modular monolith; service.ts business logic.
- Drizzle expand-only; money integer poisha; UTC/Asia-Dhaka.
- Server-side Zod + permission; RFC 7807 errors.
- Inventory: reserve/confirm lock/ship deduct/72h; no stock numbers public.
- Tests for inventory/order/auth.
- Mobile 360px + keyboard.

Verify:
- pnpm lint, typecheck, test, build.
- List manual steps and evidence.

Do not:
- Add dependencies without an ADR.
- Refactor unrelated modules.
- Weaken auth/validation/tests.
- Commit/push unless told.
```

## 4. ADR template

```md
# ADR-000N: <Title>

- Status: Proposed | Accepted | Superseded
- Date: YYYY-MM-DD
- Deciders: <names>

## Context
Problem, constraints, forces.

## Decision
What we chose, specifically.

## Consequences
Positive, negative, risks, follow-ups.

## Alternatives considered
What else, why rejected.

## Verification
Metrics/tests that prove it worked.
```

## 5. Commit conventions

`feat(scope): ...`
`fix(scope): ...`
`test(scope): ...`
`docs(scope): ...`
`chore(scope): ...`
`refactor(scope): ...`

Branch: `wp<N>-short-name`. Keep PRs <400 lines where possible. No mixed refactors/features.

## 6. Common failure modes

| Failure | Prevention |
|---|---|
| Client sends prices/totals | Server recomputes; accept IDs/qty only |
| Direct DB in component | Import rule + review |
| Missing permission | Endpoint authz test matrix |
| Float money | Integer `*_minor` |
| Timezone bugs | UTC DB, Asia/Dhaka render, midnight tests |
| Duplicate order | Idempotency + unique index + disabled button |
| Oversell | Conditional UPDATE; no read-then-write; k6 |
| Stock numbers leaked | Public API test asserts only `inStock` |
| Stale stock page | Tag invalidation + fresh availability |
| PII in logs/URLs | Redaction, POST tracking, access key |
| Premature Redis/K8s | Trigger table |
| AI invents pattern | Read existing code; one pattern |
| Giant PR | Split by WP |
| “Tests later” | DoD requires tests |
| Schema drift | Drizzle migration + docs update |
| `drizzle-kit push` | Forbidden; use generate/migrate |
| Confirm deducts stock | Must lock only; deduct at shipped |
| 72h rule forgotten | pg-boss jobs + tests |

## 7. Definition of Done

- Acceptance met or honestly reported not met.
- Typecheck/lint/test/build pass.
- Permissions/validation/errors/loading/empty states.
- Mobile 360px + keyboard.
- Audit/ledger for material changes.
- Docs/OpenAPI/ADR updated.
- No secrets.
- Staging smoke (when staging exists).

## 8. Documentation rules

- `docs/` is source of truth; update when behavior changes.
- ADRs immutable once accepted; supersede with a new ADR.
- API changes update `docs/api/openapi.json`.
- Runbooks tested, not just written.
- No secrets/real PII in docs/tests.
- `AGENTS.md` wins on conflict until corrected with an ADR.
