# Production launch runbook (WP21)

Status: **production not started.** Staging is live; production has no Coolify
application, no database, and no domain cutover yet. Staging itself is now
Cloudflare-only: the origin firewall allows Cloudflare ranges on 80/443 and
drops the Coolify/admin ports. The backup host install is complete except the
R2 bucket/token and the external monitors. This is the order of operations,
the go/no-go gate, and the first 14 days.

Owner: the business owner. Everything marked **[you]** needs a dashboard or a
credential; everything else can be run from the repository.

---

## 1. Prerequisites — done at least 7 days before cutover

| # | Item | Where | Done when |
|---|---|---|---|
| 1 | Production R2 media bucket, separate from staging | Cloudflare R2 | Bucket exists, scoped token saved in Coolify only |
| 2 | `cholokini-backups` bucket + bucket-scoped token | Cloudflare R2 | Done on staging: `backup-db.sh --check` succeeds, the nightly upload and heartbeat pass, and a 9 s restore from R2 passed on 2026-12-08. Reproduce the same setup for production |
| 3 | `cdn.cholokinibd.shop` custom domain on the **production media** bucket | R2 → bucket → Settings → Custom domains | `https://cdn.cholokinibd.shop/<key>-800.webp` returns 200 |
| 4 | Resend domain verified (SPF, DKIM, DMARC) | Resend | `mail-tester.com` score ≥ 9/10 |
| 5 | Turnstile production keys | Cloudflare Turnstile | Widget loads on the production checkout |
| 6 | GA4 property + Meta pixel/CAPI production values | GA4, Meta Events Manager | Test event visible in both |
| 7 | UptimeRobot production monitors | UptimeRobot | Four monitors, alerts reach a phone |
| 8 | Sentry project for production | Sentry | DSN ready; staging and production are separate environments |
| 9 | Courier agreement, pickup time, packaging, labels | Courier | First 20 orders can ship |
| 10 | Legal pages: privacy, terms, returns, shipping, contact | Repository (already built) | Review the wording and the 48-hour return window; pages are at `/privacy`, `/terms`, `/returns`, `/shipping`, `/contact` |

**Do not upload production product images before step 3.** The R2 public base
URL is written into `product_images.base_url` at upload time, so images
uploaded through a `r2.dev` URL keep that URL forever.

**Review the policy wording before launch.** The 48-hour damaged-item window,
3-day change-of-mind window, 2–5 business-day delivery estimate, and refund
method in `src/lib/policies.ts` are sensible defaults, not legal advice. Edit
them if the business terms differ.

---

## 2. Production environment

Create a **new** Coolify project and application from the same repository;
never clone the staging resource. Use `docker-compose.coolify.yml` and branch
`main`.

Start from `docs/16-production-guide.md` §4 and change only these values:

| Variable | Production value | Why |
|---|---|---|
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | `https://cholokinibd.shop` | Canonical host, cookies, absolute URLs |
| `AUTH_ENCRYPTION_KEY` | **newly generated** 32-byte base64 | Never share staging secrets; rotating later logs everyone out |
| `SITE_NOINDEX` | **removed or `false`** | Staging-only |
| `R2_BUCKET`, `R2_*` keys | production media bucket | Separate data |
| `R2_PUBLIC_BASE_URL` | `https://cdn.cholokinibd.shop` | Frozen into image rows |
| `EMAIL_FROM` | `Cholo Kini <orders@cholokinibd.shop>` | Verified sender |
| `RESEND_API_KEY` | production key | Separate quota and suppression list |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | production pair | Staging test keys pass everything |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID`, `GA4_*`, `META_*` | production IDs | Do not mix staging analytics |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | production DSN, `production` | Separate alert routing |

`NEXT_PUBLIC_*` values are compiled at build time. After changing one, redeploy
— editing the runtime variable alone does nothing.

### Database roles

Create the production database with a dedicated owner, not the superuser:

```sql
create role cholokini_app login password '<generated>';
create database cholokini owner cholokini_app;
-- connect to cholokini as cholokini_app, then the migrator creates the schema.
create role cholokini_backup login password '<generated>';
grant pg_read_all_data to cholokini_backup;
```

`citext` and `pg_trgm` are trusted extensions in PostgreSQL 16, so the
non-superuser owner can create them. Do not publish port 5432; Coolify keeps
the database on the internal network only.

### First-run data

The `migrate` service runs automatically on deploy. Then, once:

```bash
# settings, divisions/districts/upazilas, and delivery rates; no demo products
docker exec -it <worker-container> ./node_modules/.bin/tsx src/db/seed.ts

# the first Owner; pass the password through a shell variable, never history
read -rsp "Owner password (12+ chars): " OWNER_PASSWORD; echo
docker exec -it \
  -e OWNER_EMAIL=owner@cholokinibd.shop \
  -e OWNER_NAME="Owner" \
  -e OWNER_PASSWORD="$OWNER_PASSWORD" \
  <worker-container> ./node_modules/.bin/tsx scripts/create-owner.ts
unset OWNER_PASSWORD
```

`SEED_DEMO` must **not** be set. The demo catalogue is for local development.

---

## 3. Cloudflare

- DNS: `cholokinibd.shop` and `www` proxied to the VPS; `www` redirects to the
  apex.
- SSL/TLS mode **Full (strict)**; Always Use HTTPS on; minimum TLS 1.2; HSTS
  enabled with `max-age=31536000; includeSubDomains`.
- Origin locked to Cloudflare: Authenticated Origin Pulls, or a firewall rule
  that only allows Cloudflare IP ranges on 80/443. Never expose Coolify's
  admin port. **Staging is done:** `DOCKER-USER` allows only Cloudflare ranges
  on 80/443 and drops 8000/8080/6001/6002; the same rule set must be applied to
  the production host.
- WAF managed rules on. Do not enable a challenge on `/api/*` or checkout —
  Turnstile already covers order creation.
- Cache rules: bypass `/admin`, `/api`, `/checkout`, `/cart`, `/order`; cache
  `/_next/static/*` and `cdn.cholokinibd.shop/*` aggressively.
- Remove any `X-Robots-Tag: noindex` rule that was added for staging.

---

## 4. Cutover day

Work in this order. Stop at the first failure.

1. **Freeze.** No merges to `main` except the launch fix. Announce the window.
2. **Tag.** `git tag v1.0.0 && git push origin v1.0.0` on the commit that
   passed staging.
3. **Back up staging** (last known-good data) and confirm the newest object is
   in R2.
4. **Create the production database** and roles from §2. Note the internal
   hostname.
5. **Create the production app** with the env from §2. Set `SITE_NOINDEX` off.
   Deploy. Watch `migrate`, then `web` and `worker` logs.
6. **Seed** settings/geo/rates, then create the Owner and enable TOTP.
7. **Verify** from a phone on mobile data. Run the deployment verifier with
   `EXPECT_NOINDEX=0`; every check must pass:

```bash
BASE_URL=https://cholokinibd.shop EXPECT_NOINDEX=0 EXPECT_SENTRY=configured \
  bash scripts/verify-deployment.sh
```

   Then the individual signals:

```bash
curl -sS https://cholokinibd.shop/api/health
# {"status":"ok","db":"ok",...}

curl -sSI https://cholokinibd.shop/ | grep -i x-robots-tag
# nothing: production must be indexable

curl -sS https://cholokinibd.shop/robots.txt
# must NOT contain "Disallow: /"

curl -sS https://cholokinibd.shop/sitemap.xml | grep -c "<url>"
```

8. **Security smoke:** `/admin` redirects to `/admin/login`; an anonymous
   admin API call is 401; a cookie-less mutation is 403; PostgreSQL is not
   reachable from outside; `curl -sSI https://cholokinibd.shop/` shows HSTS,
   CSP, nosniff, and `frame-ancestors 'none'`.
9. **One real order.** Place it yourself with your own phone and the office
   address. Confirm it, ship it, deliver it, and check stock, the timeline,
   the confirmation email, and the CSV row. Keep the order number in the
   launch log; exclude it from revenue review.
10. **Marketing off until step 9 passes.** Only then enable the Facebook post
    and any ads, to a small audience.

### Rollback triggers

Roll back if any of these is true after cutover:

- `/api/health` is not `ok` twice, 10 minutes apart.
- Checkout returns 5xx for a real attempt.
- Stock is wrong or an order cannot be confirmed.
- Admin login fails for the Owner.

Rollback is Coolify → application → **Rollback** → previous image. It is fast
and does not need CI. If the bad change included a migration, the previous
image still runs because migrations are expand-only; do not reverse the SQL,
write a forward migration. The Git-revert path is the fallback when the image
is gone.

---

## 5. Go / no-go

All items must be checked, or explicitly waived with a reason, before step 9 of
§4.

| Area | Item | Evidence |
|---|---|---|
| UAT | Staff completed the WP20 pack and signed it | `docs/uat/wp20-uat.md` sign-off |
| Data | Nightly backup ran on production; one restore drill passed | `docs/ops/backups.md` drill table |
| Monitoring | UptimeRobot alive on `/api/health`; Sentry receiving events | Monitor status, Sentry issue list |
| Security | No critical/high advisories; headers and origin lock verified | `pnpm audit`, §4 step 8 |
| Performance | Staging Lighthouse and k6 results accepted | `docs/perf/wp18-staging.md` |
| Commerce | One real COD order delivered end to end | Order number in the launch log |
| Content | 20+ products, legal pages, real contact details | Storefront walkthrough |
| Email | SPF/DKIM/DMARC pass; confirmation email received on a phone | Mail-tester score, email log |
| Ops | Rollback rehearsed; staff know the trigger and the click path | `docs/perf/wp18-staging.md` rehearsal |
| Access | Owner + Manager + Worker accounts with 2FA; no shared password | Admin staff list |

Sign-off:

| Role | Name | Date | Go / No-go |
|---|---|---|---|
| Owner | | | |
| Manager | | | |
| Developer | | | |

---

## 6. Hypercare — 14 days

**Every day**

- Sentry: new issues, error rate.
- UptimeRobot: any downtime or TLS warning.
- Pending orders older than 4 hours; confirmed orders without a ready
  transition after 24 hours.
- `email_outbox` failures and bounces.
- Stock reconciliation alerts.
- Checkout conversion and COD cash collected vs delivered.

**Day 1** — watch the first 10 orders end to end; verify courier pickup.
**Day 3** — review cancellations and failed deliveries; adjust delivery fees
if couriers charge differently.
**Day 7** — first weekly backup restore check; review the top 20 orders for
fraud; confirm Resend volume is within the free tier.
**Day 14** — hypercare exit: error rate stable, no stock mismatches, staff
confident. Then plan the next iteration; do not start a refactor during
hypercare.

**Freeze rule:** during hypercare, fix blockers only. Cosmetic changes wait.
