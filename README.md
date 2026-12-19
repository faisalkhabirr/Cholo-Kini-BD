# ThreeCart

ThreeCart is a mobile-first e-commerce storefront and staff admin portal for an imported-accessories business in Bangladesh. Customers order with Cash on Delivery (COD), and staff confirm every order by phone.

- **Production:** https://threecartbd.shop
- **Staging:** https://staging.threecartbd.shop
- **Repository:** https://github.com/faisalkhabirr/Three-Cart-BD

## How it works

- **Storefront:** customers browse products, add to cart, and check out as guests (no customer accounts).
- **Admin portal:** staff manage products, photos, orders, inventory, delivery, emails, reports, and settings.
- **Orders:** COD only. Orders move through a tracked state machine (`pending → confirmed → ready → shipped → delivered`) with stock reserved until shipment.
- **Backups:** nightly encrypted PostgreSQL backups are uploaded to Cloudflare R2 for both staging and production.

## Tech stack

- Next.js 15 (App Router), React 19, TypeScript (strict)
- Tailwind CSS v4
- PostgreSQL 16 + Drizzle ORM
- pg-boss worker for background jobs
- Cloudflare R2 + sharp for product images
- Staff-only sessions with argon2id passwords and TOTP 2FA
- Coolify (Docker) hosting, Cloudflare DNS/CDN, Resend email, Sentry error tracking

## Project structure

```text
src/app/          Pages and API routes
src/components/   Storefront, cart, checkout, product, and admin UI
src/modules/      Business logic (one folder per domain, entry point service.ts)
src/db/           Drizzle schema, database client, and seed data
src/lib/          Shared helpers (env, money, phone, shipping, etc.)
src/server/       Background worker and jobs
tests/            Unit, integration, and end-to-end tests
scripts/          Operational and setup scripts
deploy/           Server scripts and systemd backup units
drizzle/          SQL migrations
docs/             Guides, decisions, and runbooks
```

## Run locally

### Requirements

- Node.js 24
- pnpm
- Docker (PostgreSQL runs in Docker)

### Setup

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open:

- Storefront: http://localhost:3000
- Admin login: http://localhost:3000/admin/login
- Health check: http://localhost:3000/api/health

Optional: load sample products with `pnpm db:seed:demo`.

Some features need extra keys to work locally. Check `.env.example` for details:

- **Turnstile** is required for checkout (test keys are documented there).
- **R2** is required for image uploads.
- **Resend** (or Brevo) is required for sending emails.

## Environment variables

Copy `.env.example` to `.env` and fill only what you need. Important rules:

- Never commit `.env` or real secrets. Production secrets live in Coolify.
- `NEXT_PUBLIC_*` variables are compiled at build time — changing one requires a rebuild/redeploy.
- Staging and production must use separate keys and buckets.

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm build` / `pnpm start` | Build and run the production server |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Run TypeScript checks |
| `pnpm test` | Run unit tests (integration tests skipped unless enabled) |
| `pnpm test:integration` | Run integration tests against the local database |
| `pnpm test:e2e` | Run Playwright end-to-end tests |
| `pnpm db:migrate` | Apply database migrations |
| `pnpm db:generate` | Generate a new SQL migration from schema changes |
| `pnpm db:seed` | Seed geo data, delivery rates, and settings (safe to re-run) |
| `pnpm db:seed:demo` | Add the demo product catalogue (local/staging only) |
| `pnpm db:seed:geo` | Regenerate geo seed data |
| `pnpm db:ping` | Check database connectivity |
| `pnpm db:studio` | Open Drizzle Studio |
| `pnpm worker` | Run the background worker (email, order expiry, alerts, reconciliation) |
| `pnpm create:owner` | Create the first staff Owner account |
| `pnpm inventory:reconcile` | Compare stock ledger with inventory totals |
| `pnpm smoke` | Smoke-test a running server on port 3000 |

**Never run `drizzle-kit push`.** Always use `db:generate` and `db:migrate`.
Never edit a migration that has already been applied.

## Deployments and operations

- Production and staging run on a VPS with Coolify using `docker-compose.coolify.yml`.
- Each deploy builds `web`, `worker`, and a one-shot `migrate` service. Migrations run before the app starts.
- Pushes to `main` run CI (lint, typecheck, migrate, seed, tests, build) and then deploy staging.
- PostgreSQL is internal-only and must never be exposed publicly.
- Nightly encrypted backups run from the VPS to Cloudflare R2.

Start with these guides:

- **Incident or server recovery:** [`docs/ops/recovery-map.md`](docs/ops/recovery-map.md)
- **Backup and restore:** [`docs/ops/backups.md`](docs/ops/backups.md)
- **Deployment guide:** [`docs/16-production-guide.md`](docs/16-production-guide.md)
- **Brand/domain cutover:** [`docs/ops/threecart-migration.md`](docs/ops/threecart-migration.md)
- **Owner password or 2FA recovery:** [`docs/ops/owner-recovery.md`](docs/ops/owner-recovery.md)

## Legacy names (intentional)

The brand and customer-facing site are **ThreeCart**, but some infrastructure still uses the old name `cholokini`. This is intentional — renaming these touches production data or the backup path.

| Old name | What it is |
|---|---|
| `/etc/cholokini`, `/opt/cholokini` | Server config and backup scripts |
| `cholokini-backup.service` / `.timer` | Staging nightly backup unit |
| `cholokini-backups` | R2 bucket holding encrypted backups (staging + production) |
| `cholokini-staging` | R2 bucket for staging product images |
| `cholokini_backup` | PostgreSQL backup role |
| `cholokini-trigger-deploy`, `/var/log/cholokini-deploy.log` | CI deploy hook and its log |

New resources use ThreeCart names: `threecart`, `threecart_app`, `threecart-images`, and `threecart-backup.*`.

Do not rename these during a normal change or during recovery. See [`docs/ops/recovery-map.md`](docs/ops/recovery-map.md) for the full mapping.

## Documentation

- [`AGENTS.md`](AGENTS.md) — binding engineering rules (read before changing code)
- [`docs/README.md`](docs/README.md) — documentation index
- [`docs/13-roadmap.md`](docs/13-roadmap.md) — project status, work packages, and quality gates
- [`plan.md`](plan.md) — master plan summary

## Security notes

- Never commit secrets or share them in chat/logs.
- Never expose PostgreSQL publicly. Locally it is bound to `127.0.0.1` only.
- Business writes go through the app/admin portal — do not edit orders, stock, audit, or image tables by hand.
- Customers only see `In Stock` / `Out of Stock` — stock counts are never exposed publicly.
- Staff actions with material impact are recorded in the audit log.
