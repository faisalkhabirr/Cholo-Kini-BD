# ADR-0010 — WP18 container build and staging deployment

**Status:** Accepted
**Date:** 2026-12-02
**Context:** WP18 staging deployment on Coolify / Ubuntu 24.04

## Context

Coolify builds a Docker image from the repository. The repository had no
`Dockerfile`, and its only Compose file was a local development PostgreSQL
service with hardcoded dev credentials. Coolify also exposed two less obvious
blockers:

1. `sitemap.xml` was prerendered at build time and queried PostgreSQL. The
   Coolify build container is not guaranteed to reach the internal database,
   and passing the real `DATABASE_URL` as a build argument would expose it in
   image metadata.
2. Coolify environment variables are build-time by default. A build-time
   `NODE_ENV=production` can make pnpm skip dev dependencies, removing
   TypeScript, Tailwind, and other build tools.
3. The worker runs through `tsx` and imports `dotenv`, both of which were
   dev dependencies. A production-only install would crash the worker.

## Decision

### Build

Use one multi-stage root `Dockerfile` with three targets:

- `web` — Next.js standalone server (`node server.js`).
- `worker` — production dependencies plus `src` and `scripts`, run through
  `tsx src/server/worker.ts`.
- `migrator` — production dependencies plus `drizzle/`, running
  `scripts/migrate.ts` through `tsx`.

Use `node:24-bookworm-slim` rather than Alpine because `sharp` and
`@node-rs/argon2` are native modules. Stage-specific `NODE_ENV` values make the
build independent of platform-provided variables. `NEXT_PUBLIC_*` values are
passed as build arguments; secrets are not.

### Deploy

Use `docker-compose.coolify.yml` with `web`, `worker`, and a one-shot
`migrate` service. The file does not define PostgreSQL; Coolify provides the
internal database. `web` and `worker` wait for
`migrate: condition: service_completed_successfully`. The local
`docker-compose.yml` remains development-only.

### Migrations

Use Drizzle's official programmatic migrator (`drizzle-orm/node-postgres/migrator`)
inside the deploy image. This applies the same SQL journal as
`drizzle-kit migrate` without shipping `drizzle-kit`, Playwright, ESLint, or
Vitest in a runtime image. CI and local development continue to use
`pnpm db:migrate` (`drizzle-kit migrate`). `drizzle-kit push` remains forbidden.

### Build-time database independence

`sitemap.ts` and `robots.ts` are dynamic. The build uses dummy database and auth
values, so it never needs a reachable database. The sitemap is generated per
request; traffic is low enough that this is preferable to exposing deployment
secrets to the build.

### Staging noindex

Apply three independent layers:

1. `SITE_NOINDEX=true` adds `noindex, nofollow` metadata at runtime.
2. `robots.txt` returns `Disallow: /` while the flag is set.
3. The Coolify staging domain is set to **Noindex**, which adds
   `X-Robots-Tag: noindex, nofollow` to every response.

The flag is runtime-only, so the same image can be deployed to production
without rebuilding.

## Consequences

- One deployment updates web and worker together.
- A failed migration blocks the new containers instead of starting against an
  old schema.
- The Docker build does not need PostgreSQL access or secret build arguments.
- Coolify requires a new Compose resource; environment variables are entered
  once and shared by all three services.
- Compose rollback is done by redeploying the previous commit, not through
  Coolify's image rollback list.
- Sitemap requests query the database. Add a cache wrapper only if traffic
  justifies it.
- Production must take a database backup before running migrations. Staging
  data is disposable.

## Rejected alternatives

- **Nixpacks/Railpack:** less control over Next standalone output, native
  modules, and the worker process.
- **Two Coolify Applications:** keeps the existing env list, but duplicates
  worker configuration and makes migrations a manual step.
- **drizzle-kit migrator image:** worked, but installed the entire dev
  dependency tree (about 1.5 GB) and caused pnpm to attempt rewriting
  root-owned modules under a non-root user.
- **Keep sitemap ISR:** requires a live database during the image build and a
  real `DATABASE_URL` build argument.
