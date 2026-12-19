# Monitoring and alerts

Status (updated 2026-12-19): the healthchecks.io backup check is configured and
pings after a verified upload; restore drills and the production restore drill
passed (`docs/ops/backups.md`). Production `/api/health` reported
`"sentry":"configured"` at cutover on 2026-12-13
(`docs/ops/threecart-migration.md`); verify alert routing in Sentry. UptimeRobot
checks are not created yet and remain owner-side.

## UptimeRobot

Create these monitors for staging and production. All of them use a 5-minute
interval and alert after two consecutive failures. As of 2026-12-19 these
monitors are still listed as not created (owner-side).

| Monitor | URL | Type | Pass condition |
|---|---|---|---|
| API health | `https://staging.threecartbd.shop/api/health` | HTTP(s) — keyword | `200` and body contains `"status":"ok"` |
| Storefront | `https://staging.threecartbd.shop/` | HTTP(s) | `200` |
| Admin login | `https://staging.threecartbd.shop/admin/login` | HTTP(s) | `200` (not `/admin`, which redirects) |
| TLS expiry | `staging.threecartbd.shop` | SSL/Domain | more than 14 days left |

`/api/health` returns `{"status":"ok","db":"ok",...}` and a non-200 when the
database ping fails, so the keyword check covers both the process and the DB.

Alert contacts: the owner's email plus a phone/Telegram contact. Put the
production monitors in a separate alert group from staging so a staging deploy
does not page anyone.

Cloudflare rewrites response bodies only for HTML; the keyword monitor sees the
JSON unchanged.

### When the API health check fires

1. `curl -sS https://<host>/api/health` — read `status`, `db`, and `latencyMs`.
2. `docker ps` on the VPS — are `web`, `worker`, and PostgreSQL running?
3. `journalctl` / Coolify logs for the `web` container: OOM, migration failure,
   or database connection errors.
4. `df -h` — a full disk breaks PostgreSQL first.
5. If the database is down, restore from the newest backup only after the
   cause is understood; see `docs/ops/backups.md`.

A single failed check during a Coolify deploy is expected. Two failures ten
minutes apart is not; deploys take 5–8 minutes.

## Sentry

Wired in the repository (ADR-0011). Production reported
`"sentry":"configured"` at cutover on 2026-12-13; confirm the project, DSN, and
alert rules are active for both environments. Server-side only — no browser
SDK, no session replay, no tracing.

What is in place:

- `src/instrumentation.ts` registers `Sentry.captureRequestError`, so route
  handlers, server components, and server actions are captured without
  per-route code.
- `SENTRY_DSN` is optional; without it every Sentry call is a no-op.
- `dataCollection` is set to collect nothing (no user, cookies, headers,
  bodies, or query strings), and `beforeSend` masks phone/email/address/token
  keys and Bangladeshi phone numbers as a second layer. See
  `src/lib/sentry.ts`.
- Release comes from `SENTRY_RELEASE`, falling back to Coolify's
  `SOURCE_COMMIT`, so an alert names the commit.
- Environment comes from `SENTRY_ENVIRONMENT`, falling back to `staging` when
  `APP_URL` contains it, otherwise `NODE_ENV`.

### Connect it (one time)

1. Create a project in Sentry (Node.js / Next.js platform), free plan.
2. Copy the **DSN** into the Coolify environment for the `web` service:
   `SENTRY_DSN`, `SENTRY_ENVIRONMENT=staging`. Never commit it.
3. Redeploy. Confirm the DSN reached the container:

```bash
curl -sS https://staging.threecartbd.shop/api/health
# look for "sentry":"configured"; "disabled" means the env did not reach it
BASE_URL=https://staging.threecartbd.shop EXPECT_NOINDEX=1 \
  EXPECT_SENTRY=configured bash scripts/verify-deployment.sh
```

   Then verify outbound egress from the VPS with a one-off event:

```bash
SENTRY_DSN=<dsn> node -e "const S=require('@sentry/nextjs'); S.init({dsn:process.env.SENTRY_DSN}); S.captureException(new Error('sentry wiring check')); setTimeout(()=>process.exit(0),2000)"
```

   The event should appear under the project with no `service` tag — it did
   not go through Next. The first real 500 from the app is the proof that the
   instrumentation hook works; it will carry `service: web` and the release
   commit.

4. Create alerts: **new issue** and **error rate > 1% over 5 minutes**. Route
   them to the same channel as UptimeRobot, but keep staging and production
   alerts in separate projects or environments.

The worker does not initialize Sentry; queue failures still show in logs and
the email outbox. Extending it is a small follow-up.

## Other signals

- **Backups:** the healthchecks.io check is configured and pings after each
  verified upload; alert when the ping is missing for 26 hours. See
  `docs/ops/backups.md`.
- **Disk:** Coolify shows host metrics; alert above 80%. The 150 GB disk holds
  images, PostgreSQL, and Docker layers.
- **Email:** Resend webhooks and the `email_outbox` failure count; a bounce rate
  above 5% or failed sends above 10% needs a human.
- **Orders:** the admin dashboard already surfaces pending orders older than
  4 hours and confirmed orders without a ready transition after 24 hours.
- **Inventory:** `scripts/reconcile-inventory.ts` runs nightly in the worker;
  a mismatch is an operational incident, not a warning.

## What is deliberately not monitored

- Marketing pages for SEO position — search console, not uptime.
- Cloudflare edge errors — they appear as 5xx from the origin monitor.
- Worker queue depth — the worker is supervised by Coolify; a restart loop
  shows up as health/order failures. Revisit after the first 30 days of real
  traffic.
