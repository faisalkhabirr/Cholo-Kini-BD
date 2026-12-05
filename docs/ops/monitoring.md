# Monitoring and alerts

Status: UptimeRobot checks are not created yet. Sentry is **not wired** — the
SDK is not a dependency, and adding one needs an ADR under `AGENTS.md`.

## UptimeRobot

Create these monitors against staging first, then production after WP21. All
of them use a 5-minute interval and alert after two consecutive failures.

| Monitor | URL | Type | Pass condition |
|---|---|---|---|
| API health | `https://staging.cholokinibd.shop/api/health` | HTTP(s) — keyword | `200` and body contains `"status":"ok"` |
| Storefront | `https://staging.cholokinibd.shop/` | HTTP(s) | `200` |
| Admin login | `https://staging.cholokinibd.shop/admin/login` | HTTP(s) | `200` (not `/admin`, which redirects) |
| TLS expiry | `staging.cholokinibd.shop` | SSL/Domain | more than 14 days left |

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

Not installed. `@sentry/nextjs` is a new dependency and needs an ADR plus
approval (AGENTS §14). The app already logs structured errors through
`src/lib/logger.ts`, so nothing is silently swallowed, but there is no
aggregation or alerting.

If approved, the minimum wiring is:

- server-side DSN only (`SENTRY_DSN`), no public client token;
- `sendDefaultPii: false` and a `beforeSend` that drops `phone`, `address`,
  `email`, cookies, and `Authorization` headers — checkout and admin payloads
  must never reach Sentry;
- `tracesSampleRate` at 0.05–0.1, error sampling at 1.0;
- release name set to the commit SHA so an alert points at a deploy;
- alerts: new issue, and error rate above 1% over 5 minutes;
- no session replay on `/admin` or checkout.

Until then, alerts are UptimeRobot (availability) and the backup heartbeat
(data safety). Neither catches application exceptions.

## Other signals

- **Backups:** healthchecks.io ping from `backup-db.sh`; alert when the ping is
  missing for 26 hours. See `docs/ops/backups.md`.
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
