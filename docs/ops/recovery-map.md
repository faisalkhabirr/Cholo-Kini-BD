# Recovery map — ThreeCart

**Last reviewed:** 2026-12-19. **Start here during an incident.** This page
contains **no secret values** — only names, paths, and where each secret is
stored. Detailed procedures remain in the linked runbooks.

> If the server is down and you are reading this offline: the repo docs that
> matter are this file, `docs/ops/backups.md`, `docs/ops/threecart-migration.md`,
> `docs/ops/owner-recovery.md`, and `docs/16-production-guide.md`.

## 1. First 5 minutes

```bash
# 1. Is it the app, the DB, or the whole VPS?
curl -sS https://threecartbd.shop/api/health
curl -sS https://staging.threecartbd.shop/api/health

# 2. On the VPS (144.79.218.147)
ssh root@144.79.218.147
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
df -h /
systemctl list-timers | grep -E 'cholokini|threecart'
```

- Single failed check during a deploy is expected (deploys take 5–8 minutes);
  two failures 10 minutes apart is not.
- **Identify containers by listing all of `docker ps`** and checking Coolify
  labels/domains — container names may contain `cholokini`, UUIDs, or
  `threecart`. Do not rely on `grep -i threecart`.
- **Do not** delete containers, volumes, images, or R2 objects to "clean up".
  **Do not** run `drizzle-kit push`. **Do not** restore over the live DB.
- Coolify UI is not public (origin firewall). Tunnel in if needed:
  `ssh -L 8000:127.0.0.1:8000 root@144.79.218.147` → `http://localhost:8000`.

## 2. Environment facts

| Item | Production | Staging |
|---|---|---|
| Public URL | `https://threecartbd.shop` (`www` 301 → apex) | `https://staging.threecartbd.shop` |
| PostgreSQL database | `threecart` | `postgres` |
| App DB role | `threecart_app` | per Coolify env |
| Backup R2 key prefix | `db/prod` | `db` |
| Dumps | `db/prod/daily/threecart-YYYYMMDDTHHMMSSZ.dump.age` (+ `weekly/`) | `db/daily/cholokini-…dump.age` (+ `weekly/`) |
| Media R2 bucket | `threecart-images` (served via `cdn.threecartbd.shop`) | `cholokini-staging` |
| Backup timer | `threecart-backup.timer` @ 03:00 Asia/Dhaka | `cholokini-backup.timer` @ 02:30 Asia/Dhaka |
| Backup env file | `/etc/cholokini/backup-prod.env` | `/etc/cholokini/backup.env` |
| Heartbeat file | `/var/lib/cholokini-backup/last-success-prod` | `/var/lib/cholokini-backup/last-success` |

Shared:

- **VPS:** `144.79.218.147`, hostname `server1.cholokinibd.shop`, ExonHost
  BDIX-VPS 4 (8 GB / 4 CPU / 150 GB), Coolify + Traefik.
- **Coolify project:** shown as `cholokini` (older records: `cholokinibd`);
  staging app UUID `x9izk7gsjzfwthpvsohv971b`; production app UUID is in
  Coolify and in `/etc/cholokini/coolify-deploy.url` on the VPS.
- **Backup R2 bucket:** `cholokini-backups` (private; Cloudflare R2).
- **Backup DB role:** `cholokini_backup` (`pg_read_all_data`).
- **Scripts / config on VPS:** `/opt/cholokini/scripts/`, `/etc/cholokini/`
  (`backup.env`, `backup-prod.env`, `rclone.conf`, `coolify-deploy.url`).
- **Age recipient** (public key only): in both backup env files; private key is
  **offline only** — see §5.

## 3. Frozen legacy names (do not rename during recovery)

| Name | What it is |
|---|---|
| `cholokini-backups` | R2 bucket holding **both** production and staging encrypted dumps |
| `cholokini_backup` | PostgreSQL role used by `backup*.env` |
| `/etc/cholokini`, `/opt/cholokini` | Config, env files, rclone config, scripts (referenced by systemd units) |
| `cholokini-backup.service/.timer` | Staging nightly backup (02:30) |
| `threecart-backup.service/.timer` | Production nightly backup (03:00); reference copies now in `deploy/systemd/` |
| `/usr/local/sbin/cholokini-trigger-deploy`, `/etc/cholokini/coolify-deploy.url`, `/var/log/cholokini-deploy.log` | CI → Coolify deploy forced command, app webhook URL, log |
| `cholokini-staging` | Staging R2 media bucket |
| `cholokini` / `cholokinibd` | Coolify project name; `server1.cholokinibd.shop` hostname; old domain 301 zone |

New resources use ThreeCart names: DB `threecart`, app role
`threecart_app`, media bucket `threecart-images`.

## 4. Common operations

### Verify a deploy / site

```bash
# Production: must NOT be noindex; expect Sentry configured
BASE_URL=https://threecartbd.shop EXPECT_NOINDEX=0 EXPECT_SENTRY=configured \
  bash scripts/verify-deployment.sh

# Staging: must be noindex
BASE_URL=https://staging.threecartbd.shop EXPECT_NOINDEX=1 \
  bash scripts/verify-deployment.sh
```

### Check backups are fresh

```bash
# Staging
rclone --config /etc/cholokini/rclone.conf lsl r2:cholokini-backups/db/daily | tail -3
# Production
rclone --config /etc/cholokini/rclone.conf lsl r2:cholokini-backups/db/prod/daily | tail -3
# Run a production backup now
systemctl start threecart-backup.service
journalctl -u threecart-backup.service -n 50 --no-pager
cat /var/lib/cholokini-backup/last-success-prod
```

### Restore latest production backup (drill or disaster)

`restore-db.sh` defaults to the **staging** env file and `/etc/cholokini/age.key`.
For production you must pass `BACKUP_ENV_FILE` and an offline `--identity`:

```bash
# Retrieve the age private key from offline storage to a root-only temp path first.
install -m 0600 /path/from/offline/age.key /root/threecart-age.key

# Scratch/drill target: name MUST contain restore, scratch, or drill.
BACKUP_ENV_FILE=/etc/cholokini/backup-prod.env \
  /opt/cholokini/scripts/restore-db.sh --latest \
  --identity /root/threecart-age.key \
  --target "postgresql://<restore-role>:<password>@<db-host>:5432/threecart_restore"

shred -u /root/threecart-age.key
```

- `--latest` reads `db/prod/daily` only when `BACKUP_ENV_FILE` points at
  `backup-prod.env`.
- For a **real** restore into a new server's `threecart` DB, add `--force`
  only after confirming the target URL is the new server, not the live one.
- Full drill, role ownership, and failure modes: `docs/ops/backups.md`.

### Total VPS loss — rebuild order

1. New Ubuntu 24.04 VPS, same or better specs; SSH key; firewall; swap; Docker
   + Coolify (see `docs/ops/threecart-migration.md` §4 and
   `docs/16-production-guide.md`).
2. Internal PostgreSQL 16; create role `threecart_app`, DB `threecart`, role
   `cholokini_backup` (`grant pg_read_all_data`).
3. Install `age`, `rclone`; place `/opt/cholokini` scripts/docs; restore
   `/etc/cholokini/backup-prod.env`, `backup.env`, `rclone.conf` from the
   offline secret vault (rotate R2 tokens for the new host).
4. Install `deploy/systemd/cholokini-backup.*` and
   `deploy/systemd/threecart-backup.*`; `daemon-reload`; enable timers.
5. Restore the newest `db/prod/daily/threecart-*.dump.age` into `threecart`
   (age key from offline storage); verify counts.
6. Deploy production app from `main` with `docker-compose.coolify.yml`; paste
   env vars; point domain `https://threecartbd.shop`; run the verifier.
7. Update Cloudflare `A @` to the new IP; update CI deploy
   (`DEPLOY_KNOWN_HOSTS`, app UUID in `coolify-deploy.url`, SSH key on new host).
8. Run a fresh backup, a scratch restore drill, and a test order. Keep the old
   VPS for 7 days if possible.

### Deploy rollback / owner break-glass

- **Bad deploy:** Coolify → application → Rollback → previous image (~2 min).
  Fallback: `git revert <sha>` → push main → CI gate + deploy.
- **Owner locked out:**
  ```bash
  docker exec -it <worker-container> ./node_modules/.bin/tsx \
    scripts/reset-owner-access.ts --email <owner-email> --reset-2fa --reset-password
  ```
  Details: `docs/ops/owner-recovery.md`.

## 5. Secret inventory (locations only — NEVER values)

Fill the exact vault item names for your setup. Actual values belong only in
the password manager / encrypted offline vault, never in Git or chat.

| Secret / asset | Where stored (vault item) | Notes |
|---|---|---|
| Coolify production env vars (`DATABASE_URL`, `APP_URL`, `NEXT_PUBLIC_*`, `SITE_NOINDEX`, `TOTP_ISSUER`, R2, Resend/Brevo, Turnstile, GA4/Meta, Sentry) | Coolify env + vault `<prod-env>` | `NEXT_PUBLIC_*` are build-time; redeploy after change |
| `AUTH_ENCRYPTION_KEY` (prod + staging, separate) | Coolify env + vault | Rotating it invalidates sessions, order-tracking cookies, and encrypted TOTP secrets — staff 2FA re-enrollment needed |
| DB passwords (`threecart_app`, `cholokini_backup`, Coolify superuser) | Coolify DB credentials + vault | Update `backup-prod.env` / `DATABASE_URL` if changed |
| R2 tokens: `threecart-images`, `cholokini-staging`, `cholokini-backups` | Cloudflare + vault | Bucket-scoped; rotate backup token after VPS rebuild |
| Resend API key + webhook secret; Brevo fallback key | Coolify + vault | Webhook path `/api/webhooks/email` |
| Turnstile site/secret keys (prod/stage) | Coolify env + vault | Checkout fails closed if missing |
| Sentry DSN / release env | Coolify env + vault | Production health reported `configured` |
| GA4 API secret + measurement IDs; Meta CAPI token/pixel | Coolify env + vault | Optional analytics |
| GitHub Actions deploy secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `COOLIFY_API_TOKEN` | GitHub repo secrets + vault | Tied to VPS IP; update after migration |
| Age private key (decrypts all backups) | **Two offline copies** — vault `<age-key>` + `<second location>` | Current working copy was `~/.config/cholokini/age.key`; verify copies match public recipient in `backup-prod.env` |
| Owner TOTP secret + recovery codes | Offline / vault | Needed if admin 2FA lost |
| Dashboard logins: ExonHost, Namecheap, Cloudflare, GitHub, Resend, Sentry, UptimeRobot, healthchecks.io | Vault `<accounts>` | 2FA on all; note renewal dates |

## 6. Open readiness items (owner-side)

- Copy the age private key to **two offline locations** and test restoring one.
- Confirm all production env vars and dashboard logins are saved in the vault.
- Create UptimeRobot monitors (prod + staging) and confirm alerts reach a phone;
  verify healthchecks.io backup alerts and Sentry alert routing.
- Add a disk >80% alert (manual check: `df -h /`).
- Schedule the monthly restore drill and record results in your ops notes.
- Keep an offline copy of this map + the backup/restore runbook.

## 7. Do not

- No `drizzle-kit push`, no manual edits/deletes of orders, `stock_ledger`,
  `audit_log`, `product_images`, or inventory rows outside the app/scripts.
- No deleting R2 buckets/objects, Docker volumes, or `/data/coolify`.
- No renaming the frozen identifiers mid-recovery.
- No exposing PostgreSQL 5432 or Coolify admin ports to the internet.
- No secrets in Git, docs, chat, screenshots, or shell history.
- No restore over a database until the target URL is verified twice.

## 8. Reference docs

- `docs/ops/backups.md` — backup setup, restore drill, failure modes
- `docs/ops/threecart-migration.md` — brand cutover, DNS, production launch record
- `docs/ops/owner-recovery.md` — Owner password/2FA break-glass
- `docs/ops/monitoring.md` — health checks, Sentry, alert runbook
- `docs/16-production-guide.md` — Coolify deploy, env, rollback
- `README.md` — legacy names and local commands
