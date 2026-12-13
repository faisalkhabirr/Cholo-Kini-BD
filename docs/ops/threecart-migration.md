# ThreeCart cutover runbook

Status: **completed 2026-12-13.** Staging runs at
`https://staging.threecartbd.shop`; production runs at `https://threecartbd.shop`
on its own database, with the old hosts 301ing to the new ones. The sections
below remain as the reproducible procedure and the rollback reference.

Keep this file updated as steps complete. Record real command output, not
intentions.

## 0. Completion record (2026-12-13)

| Check | Evidence |
|---|---|
| Production health | `{"status":"ok","db":"ok","sentry":"configured"}` on database `threecart` |
| Indexing | `robots.txt` allows `/` and lists only `threecartbd.shop`; meta robots indexable |
| Redirects | `cholokinibd.shop/shop?sort=newest` → 301 `threecartbd.shop/shop?sort=newest`; same for `www` and for the old staging host |
| Canonical host | `www.threecartbd.shop` → 301 apex, path and query preserved |
| TLS | Let's Encrypt on apex, `www`, `staging`, `cdn` |
| Brand | home HTML contains `ThreeCart`/`threecart` only; zero `cholokini` strings |
| Images | all 7 products have photos; variants 400/800/1600/2400 in AVIF+WebP served from `cdn.threecartbd.shop` |
| Email | Resend send accepted from `orders@threecartbd.shop`; worker has the key |
| Backup | production dump in `db/prod/`, restore drill passed with exact row counts |
| Client bundle | guard test `tests/unit/client-boundary.test.ts` prevents server env from reaching browsers |

## 1. Facts this runbook depends on

| Fact | Value |
|---|---|
| VPS | `144.79.218.147`, hostname `server1.cholokinibd.shop`, Coolify 4.7.10, Traefik 3.8 |
| Staging app | Coolify application `x9izk7gsjzfwthpvsohv971b`, project `cholokinibd` |
| Staging DB | Coolify PostgreSQL, container `qiqwu1chtuq5egxifzgqsd5f`, database `postgres` |
| Staging data at cutover | 8 products, 0 orders, 1 staff user |
| Old zone | `cholokinibd.shop` on Cloudflare (`leo` / `ines`.ns) |
| New zone | `threecartbd.shop`, registrar Namecheap, currently parked |
| Origin lockdown | `DOCKER-USER` allows only Cloudflare ranges on 80/443 |

## 2. DNS records to create in the new zone

Proxy everything. Staging and production share the VPS; Coolify routes by host.

| Type | Name | Content | Proxy | Purpose |
|---|---|---|---|---|
| A | `@` | `144.79.218.147` | Yes | production storefront |
| CNAME | `www` | `threecartbd.shop` | Yes | 301 to apex |
| CNAME | `staging` | `threecartbd.shop` | Yes | staging |
| CNAME | `cdn` | (R2 target from the bucket custom domain) | Yes | product images |
| MX | `@` | `eforward1…5.registrar-servers.com` | DNS only | email forwarding, or replace with Cloudflare Email Routing |
| TXT | `@` | `v=spf1 include:_spf.resend.com include:spf.efwd.registrar-servers.com ~all` | DNS only | one SPF only |
| TXT | `resend._domainkey` | (value from Resend) | DNS only | DKIM |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:dmarc@threecartbd.shop` | DNS only | DMARC |
| CAA | `@` | `0 issue "letsencrypt.org"` | DNS only | cert restriction |

Zone settings: SSL **Full (strict)**, Always Use HTTPS on, minimum TLS 1.2,
HSTS on once verified, WAF managed rules on. Copy the cache-bypass rules from
the old zone: `/admin*`, `/api/*`, `/checkout*`, `/cart*`, `/order*`,
`/track*`, `/search*`.

`cdn.` must exist **before the first production image upload**: the public base
URL is frozen into `product_images.base_url` at upload time.

### Certificate issuance

The origin firewall accepts only Cloudflare IPs, so issue certificates through
the proxy exactly as staging did: keep the record proxied and hit the host once
(`curl -sSI https://staging.threecartbd.shop`) so Traefik completes HTTP-01.
If issuance stalls, check `/data/coolify/proxy/acme.json` and the Traefik logs;
do not disable the proxy.

## 3. Staging cutover (one window, ~20 minutes)

Order matters. Never remove the old domain before the new one serves traffic.

1. Coolify → application → **Domains**: add `https://staging.threecartbd.shop`
   → service `web` → port `3000` → **Noindex**.
2. Environment: `APP_URL`, `NEXT_PUBLIC_APP_URL` =
   `https://staging.threecartbd.shop`; `TOTP_ISSUER=ThreeCart`;
   `SUPPORT_EMAIL=support@threecartbd.shop`.
3. **Redeploy** (required: `NEXT_PUBLIC_*` is compiled at build time).
4. Verify (below). Only then remove `staging.cholokinibd.shop` from Domains.
5. Add the Cloudflare 301 on the old zone:
   `staging.cholokinibd.shop/*` → `https://staging.threecartbd.shop/$1`
   (301, preserve path and query).
6. Merge the branch, which redeploys staging through CI and runs
   `scripts/verify-deployment.sh` against the new host.

Verification:

```bash
curl -sS https://staging.threecartbd.shop/api/health
BASE_URL=https://staging.threecartbd.shop EXPECT_NOINDEX=1 \
  bash scripts/verify-deployment.sh
curl -sSI https://staging.cholokinibd.shop/product/example?a=1   # 301 -> new host, same path
openssl s_client -connect staging.threecartbd.shop:443 \
  -servername staging.threecartbd.shop </dev/null 2>/dev/null | openssl x509 -noout -dates
```

Rollback: re-add `staging.cholokinibd.shop` in Domains, restore the two env
values, redeploy (or Coolify → Rollback to image `a259096c…`), disable the
redirect rule. About two minutes, no rebuild.

## 4. Production launch

1. Create role `threecart_app`, database `threecart`; grant `pg_read_all_data`
   to the existing `cholokini_backup` role (name frozen on purpose).
2. New Coolify application in the same project from `main`, compose file
   `docker-compose.coolify.yml`, connect to the predefined network.
3. Environment: new `AUTH_ENCRYPTION_KEY`, `SITE_NOINDEX=false` (or unset),
   new R2 bucket `threecart-images`, production Turnstile and Resend keys,
   `SENTRY_ENVIRONMENT=production`, domain `https://threecartbd.shop`.
4. Deploy; watch `migrate`, then `web` and `worker`.
5. Seed settings/geo/rates without `SEED_DEMO`, create the Owner, enable TOTP.
6. Rename the brand rows (both environments):

```sql
update settings set value = 'ThreeCart' where key = 'store.name';
update settings set value = 'ThreeCart' where key = 'email.from_name';
```

7. Verify from a phone on mobile data, then run a real COD order end to end.

## 5. Old-domain redirects

| Old host | New host | Type |
|---|---|---|
| `cholokinibd.shop/*` | `https://threecartbd.shop/$1` | 301 |
| `www.cholokinibd.shop/*` | `https://threecartbd.shop/$1` | 301 |
| `staging.cholokinibd.shop/*` | `https://staging.threecartbd.shop/$1` | 301 |

Cloudflare Redirect Rules at the edge; the origin never sees these hosts, so
no certificate is needed for them. Keep the zone and rules for at least 12
months, then decide.

Rollback: disable the rules. DNS records can stay; nothing else changes.

## 6. Verification checklist

- [ ] `/api/health` is `{"status":"ok","db":"ok"}` on both hosts
- [ ] `verify-deployment.sh` passes with the right `EXPECT_NOINDEX`
- [ ] `robots.txt` on production does **not** contain `Disallow: /`
- [ ] `sitemap.xml` lists only `threecartbd.shop` URLs
- [ ] served HTML contains no `cholokini` or `cholokinibd` string
- [ ] old hosts return 301 with path and query preserved
- [ ] TLS valid on apex, `www`, `staging`, `cdn`
- [ ] guest checkout succeeds with a real Turnstile token
- [ ] admin login + 2FA, order confirm → ready → shipped → delivered
- [ ] confirmation email received; Resend webhook returns 200
- [ ] product image served from `cdn.threecartbd.shop`
- [ ] PostgreSQL still unreachable from the internet

## 7. What is deliberately not renamed

`/etc/cholokini`, `/opt/cholokini`, `cholokini-backup.service` / `.timer`, the
`cholokini-backups` bucket, the `cholokini_backup` role, the
`cholokini-trigger-deploy` helper and `/var/log/cholokini-deploy.log` keep the
old name. They carry production data or the only backup path. Rename them in a
separate, rehearsed window after seven stable days, never as part of this
change. See `docs/ops/backups.md`.
