# 16. Production guide — staging first (WP18)

This guide covers the Coolify staging deployment for
`https://staging.cholokinibd.shop`. Production remains untouched until WP19–WP21.

## 1. What runs where

```text
Coolify staging Compose resource
├─ migrate   one-shot Drizzle migrator, exits 0
├─ web       Next.js standalone :3000, public domain
└─ worker    pg-boss worker, no domain
        web + worker start only after migrate succeeds

External
├─ Coolify PostgreSQL 16 (internal network only, no public 5432)
└─ Cloudflare R2 / Resend / Turnstile as configured
```

Local development still uses `docker-compose.yml` and its local PostgreSQL.
`docker-compose.coolify.yml` is the deployment stack and deliberately has no
database service.

## 2. Prerequisites

- `staging.cholokinibd.shop` points at `144.79.218.147`.
- Cloudflare TLS mode is **Full (strict)**. If the proxy is enabled before the
  origin certificate exists, either issue the certificate with the record set
  to DNS-only first, or confirm the HTTP challenge path is reachable.
- The Coolify PostgreSQL service is running and its internal connection string
  is available.
- The staging domain is removed from the old failed Application before the new
  Compose resource claims it.
- Staging secrets are separate from production. Do not reuse production R2,
  Resend, or session keys.

## 3. Create the Coolify resource

1. Open the staging project/environment in Coolify.
2. Choose **+ New → Git repository → Docker Compose**.
3. Set:
   - Repository: `faisalkhabirr/Cholo-Kini-BD`
   - Branch: `main`
   - Base Directory: `/`
   - Docker Compose Location: `/docker-compose.coolify.yml`
4. Under **Advanced → Docker Compose**, enable **Connect to predefined
   network** so the containers can resolve the existing PostgreSQL service.
5. Add the domain:
   - URL: `https://staging.cholokinibd.shop`
   - Service: `web`
   - Port: `3000`
   - Search engine indexing: **Noindex**
6. Deploy.

Coolify creates the environment variables referenced by the Compose file. The
old Application can be deleted after its variables are copied and the domain is
moved.

## 4. Environment variables

Use **Developer view** to paste values once. Keep the following build-time:
`APP_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, and, if used,
`NEXT_PUBLIC_GA_MEASUREMENT_ID` / `NEXT_PUBLIC_META_PIXEL_ID`.

Everything else should be **runtime only**:

| Variable | Staging value |
|---|---|
| `DATABASE_URL` | Internal Coolify PostgreSQL URL |
| `AUTH_ENCRYPTION_KEY` | Staging-only `openssl rand -base64 32` |
| `SITE_NOINDEX` | `true` |
| `TOTP_ISSUER` | `Cholo Kini` |
| `R2_*` | Staging bucket and credentials |
| `R2_PUBLIC_BASE_URL` | `r2.dev` public URL on staging; `https://cdn.cholokinibd.shop` in production. It is written into `product_images.base_url` at upload time, so set it before the first production upload |
| `TURNSTILE_SECRET_KEY` | Staging key, or Cloudflare's always-pass test key |
| `EMAIL_FROM`, `RESEND_API_KEY`, `BREVO_API_KEY`, `RESEND_WEBHOOK_SECRET` | Staging email configuration |
| `GA4_*`, `META_*` | Leave empty on staging unless analytics is being tested |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Optional; server-only error aggregation (ADR-0011). Leave empty to disable. |

Do **not** add `NODE_ENV` to Coolify. The image sets it per stage. Do **not**
set `NEXT_PUBLIC_TURNSTILE_TEST_BYPASS` or `TURNSTILE_TEST_BYPASS` on staging;
use Cloudflare's documented test keys instead.

To mark a variable runtime-only in Developer view:

```dotenv
# coolify: buildtime=false
DATABASE_URL=...
```

Never put real secrets in Git, chat, build arguments, or logs.

## 5. Deploy flow

A deployment performs:

1. Build `web`, `worker`, and `migrator` images.
2. Start `migrate`; it applies pending SQL from `drizzle/` and exits.
3. Start `web`; Coolify waits for `/api/health` to return 200.
4. Start `worker`; it creates pg-boss queues and begins schedules.

If `migrate` fails, `web` and `worker` are not started. Read the migration logs
before retrying. Never use `drizzle-kit push` to recover.

### Automatic staging deploys from CI

`.github/workflows/ci.yml` deploys staging after `pnpm lint`, `typecheck`, the
database seeds, unit tests, and `build` all pass on a push to `main`. Three
repository secrets are required:

| Secret | Where to get it |
|---|---|
| `DEPLOY_SSH_KEY` | Private key of the restricted `github-actions-deploy` key in `/home/deploy/.ssh/authorized_keys` |
| `DEPLOY_KNOWN_HOSTS` | `ssh-keyscan -t ed25519 144.79.218.147` — pins the host key |
| `COOLIFY_API_TOKEN` | Coolify → **Keys & Tokens** → **API Tokens** → new token with the **deploy** permission only |

The origin firewall accepts only Cloudflare ranges on 80/443, so a GitHub
runner cannot call Coolify's deploy webhook directly. The job instead connects
to `deploy@144.79.218.147` on port 22 with a key restricted to
`command="sudo /usr/local/sbin/cholokini-trigger-deploy",restrict`. That script
POSTs the token from stdin to `http://127.0.0.1:8000/api/v1/deploy?uuid=...`
and logs the HTTP status to `/var/log/cholokini-deploy.log`. The token is never
written to disk or exposed on a command line. `COOLIFY_STAGING_WEBHOOK` is no
longer used and can be deleted.

One-time host setup (the script is in the repository):

```bash
install -m 0755 deploy/bin/cholokini-trigger-deploy \
  /usr/local/sbin/cholokini-trigger-deploy
install -d -m 0700 /etc/cholokini
printf '%s\n' 'http://127.0.0.1:8000/api/v1/deploy?uuid=<app-uuid>' \
  > /etc/cholokini/coolify-deploy.url
chmod 600 /etc/cholokini/coolify-deploy.url
# Append the public key with:
# command="sudo /usr/local/sbin/cholokini-trigger-deploy",restrict ssh-ed25519 ...
```

When any of the three secrets is missing, the job logs a warning annotation and
skips the deploy instead of failing the build. The run is green, so check the
`deploy-staging` job before assuming a push reached staging. To deploy without
a new commit, run the workflow from the Actions tab (**Run workflow**); the
deploy job still waits for every `ci` step to pass.

The job then waits for `/api/health` to report a *lower* `uptimeSeconds` than
before the deploy. A 200 alone is not enough: Coolify keeps the old container
serving while it builds, so uptime is the only proof that the new process
started.

## 6. First-run data

Open the **worker** container terminal in Coolify and run:

```bash
./node_modules/.bin/tsx src/db/seed.ts
./node_modules/.bin/tsx scripts/create-owner.ts
```

The seed is idempotent. `create-owner` prints the TOTP secret and recovery codes
once; store them offline. Do not keep `OWNER_EMAIL` or `OWNER_PASSWORD` in the
permanent Coolify environment.

Optional catalogue-only seed:

```bash
./node_modules/.bin/tsx scripts/seed-current-catalogue.ts
```

## 7. Verification

Run the deployment verifier first; it checks pages, security headers, noindex,
the admin gate, and the order-detail PATCH route:

```bash
BASE_URL=https://staging.cholokinibd.shop EXPECT_NOINDEX=1 \
  bash scripts/verify-deployment.sh
```

Then check the individual signals:

```bash
curl -s https://staging.cholokinibd.shop/api/health
# {"status":"ok","db":"ok",...}

curl -sI https://staging.cholokinibd.shop | grep -i x-robots-tag
# x-robots-tag: noindex, nofollow

curl -s https://staging.cholokinibd.shop/robots.txt
# User-Agent: *
# Disallow: /

curl -s https://staging.cholokinibd.shop/ | grep -o 'name="robots"[^>]*'
# name="robots" content="noindex, nofollow"
```

Then check:

- Home, shop, category, and a product page render over HTTPS.
- `/admin` redirects to login; the Owner account signs in with 2FA.
- A test product can be created and published.
- The worker logs show queue activity and no restart loop.
- Restart web and worker from Coolify; both return healthy.
- Redeploy the previous commit to rehearse rollback. Migrations are
  expand-only, so the previous app remains compatible.

## 8. Rollback

Coolify keeps commit-tagged images for Compose services. Open the application
→ **Rollback**, pick the previous commit, and click **Roll back to this
image**. It redeploys the retained image without rebuilding or running CI,
which is the fast path when a deploy is bad. Keep **Images to keep** at 2 or
more (the default) so the previous image survives. The deployment history
labels the action `Rollback`.

If the image is gone (retention set to 0, or the bad commit never built), use
the Git fallback: `git revert <bad-sha>`, push, and wait for the
`deploy-staging` job's fresh-uptime check to pass. That path runs the full CI
gate and a new build, so it is slower and depends on CI being healthy.

Do not reverse a migration by editing applied SQL; write a new forward
migration. Expand-only migrations keep the previous image compatible with the
current schema.

## 9. Production delta (WP19–WP21)

Before production:

- Take and verify a database backup before running migrations.
- Configure the nightly encrypted `pg_dump` to the separate R2 bucket.
- Set `SITE_NOINDEX=false` (or remove it) at runtime.
- Set the production domain to **Indexable**.
- Add Sentry and UptimeRobot checks against `/api/health`.
- Use dedicated database roles instead of the PostgreSQL superuser.
- Rehearse restore and rollback, then complete the go/no-go checklist.

The full cutover sequence, Cloudflare settings, go/no-go gate, and hypercare
schedule are in `docs/ops/launch-runbook.md`. Do not improvise the order: the
R2 CDN domain must exist before the first production image upload, and the
Owner account must be created before the storefront is announced.

## 10. Troubleshooting

| Symptom | Check |
|---|---|
| `migrate` exits non-zero | `DATABASE_URL`, network attachment, and the migration log. Do not start web/worker. |
| `web` unhealthy | Container logs, then `DATABASE_URL` and `/api/health` from inside the container. |
| `worker` restart loop | `DATABASE_URL`, `AUTH_ENCRYPTION_KEY`, and pg-boss errors in runtime logs. |
| 502 from Coolify proxy | Domain targets service `web` on port `3000`; the container listens on `0.0.0.0`. |
| Missing `X-Robots-Tag` | Domain's **Noindex** setting; the metadata and `robots.txt` layers still block indexing. |
| Build cannot resolve database | It should not need one. The build uses dummy values; check that `sitemap.ts` and `robots.ts` remain dynamic. |
| `NEXT_PUBLIC_*` value stale | These are compiled at build time. Redeploy after changing them. |
