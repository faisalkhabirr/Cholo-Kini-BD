# 10. Scalability, infrastructure, and reliability

## 1. Load estimates

| Stage | Visits/month | Orders/month | Peak concurrent | Peak orders |
|---|---:|---:|---:|---:|
| Launch | 5k–20k | 20–100 | ~50 | 5/min |
| Growth | 50k–150k | 1k–3k | ~500 | 30/min |
| High | 300k–1M | 8k–15k | ~5,000 | 100/min |
| Viral spike | 20k/hour | 100–300/hour | 2k–5k | 50/min |

Assumptions: 1–3% conversion, 5–10 page views/visitor, images from R2/CDN, HTML from Next.js origin. Bottlenecks: HTML CPU, DB connections/locks at checkout, email/image processing. Bandwidth is not the bottleneck because images are on R2.

## 2. Targets

| Metric | Target |
|---|---|
| LCP | ≤2.5s p75 mobile |
| CLS | ≤0.1 |
| INP | ≤200ms |
| TTFB | ≤800ms |
| API p95 | ≤500ms |
| Checkout p95 | ≤1.5s |
| Initial JS | ≤170KB gzip |
| Uptime | ≥99.5% |
| Oversells | 0 |
| RPO / RTO | 24h / 2h |

## 3. Caching

| Surface | Strategy |
|---|---|
| Home/category/PDP HTML | Next.js ISR 60s + tags; **not edge-cached by default** |
| Availability | `/availability` `no-store`, boolean only |
| Static JS/CSS/fonts | Cloudflare/browser, 1 year, content hash |
| Images | Cloudflare/browser, 1 year, immutable, new key per upload |
| Search | no cache or 30s |
| Admin/checkout/order | `no-store` |
| Geo data | 1 day |
| Sitemap | Per request (dynamic; cache at the edge if traffic justifies it) |
| Emergency viral lever | Cloudflare 30s anonymous HTML cache, then purge/revalidate |

Invalidation: `revalidateTag("catalog")` + `revalidateTag("product:{id}")` on every catalogue/inventory mutation. HTML not edge-cached avoids stale price/stock. If multi-node, use shared cache or short TTL; document in ADR.

## 4. Database performance

- Indexes: see `04-database.md`.
- `EXPLAIN (ANALYZE, BUFFERS)` for >50ms.
- Short transactions; no email/R2/Meta calls inside.
- `statement_timeout=10s`, `lock_timeout=3s` for checkout.
- Pool: `max=10` on 8GB VPS; Postgres `max_connections=100`; leave headroom.
- Batch order detail reads; avoid N+1.
- Catalogue page size ≤48; admin cursor pagination.
- `VACUUM ANALYZE` weekly; monitor bloat.
- `SKIP LOCKED` for jobs.
- Read replica only when reports affect checkout.

## 5. Jobs (pg-boss)

- Email outbox: immediate/1 min; retries 1m→5m→15m→1h→6h; max 6.
- Pending/Contacted expiry: every 5 min.
- Confirmed ship deadline T-12h/T-0: scheduled at confirmation.
- Reconciliation: nightly.
- Low-stock digest: daily.
- Backups: **systemd timer, not pg-boss** (must work if DB is down).
- Worker container separate; restart unless-stopped; memory limit.

## 6. Rate limits and backpressure

- Cloudflare coarse; app precise (see `05-api.md`).
- Checkout limits protect stock/DB; keep Turnstile on.
- If DB pool saturated: 503 + Retry-After; don’t hang.
- Email/R2 slowness never blocks checkout.
- In viral spike, load-shed non-critical endpoints (suggestions/reports) first.

## 7. Scaling phases

### Launch — ExonHost BDIX-VPS 4

- 8GB / 4CPU / 150GB / 3TB, Dhaka, ৳2,800/mo.
- Coolify, app + worker + Postgres 16 internal.
- Cloudflare, R2, Resend free, Sentry/UptimeRobot free.
- Nightly encrypted pg_dump to separate R2 bucket.
- One app node; SSE + LISTEN/NOTIFY.
- Expected: hundreds of cached req/s; checkout tens/s.

### Growth triggers

Any two: CPU >70% 10 min/day, RAM >80%, p95 TTFB >800ms, DB connections >80%, email >3k/mo, catalogue >1k SKUs.

- Upgrade 16GB VPS or move DB to managed Postgres.
- Resend Pro; Sentry Team if needed.
- Redis for shared cache/rate limits/queues; PgBouncer.
- Second app node + LB (SSE needs Redis pub/sub or dedicated service).
- Cloudflare 30s HTML cache/edge rules.
- Meilisearch optional.

### High traffic

- Managed Postgres with PITR/replica.
- 2–4 app nodes behind LB.
- Redis; BullMQ or pg-boss with more workers.
- Dedicated image worker/Cloudflare Images.
- Meilisearch/Typesense.
- On-call, status page, WAF tuning.

### Do not do early

Kubernetes, microservices, Kafka, multi-region, sharding, data warehouse, separate search cluster before 50k SKUs.

## 8. Viral Facebook spike playbook

1. Pre-warm home/top category/top PDP caches.
2. Verify R2/CDN hit rate, DB connections, Resend quota, alerts.
3. During: watch CPU/RAM/5xx/DB. If origin saturates, enable 30s anonymous HTML cache.
4. Keep checkout limits/Turnstile; queue emails; disable reports/image processing.
5. If malicious: Cloudflare “Under Attack”, block ASNs/IPs.
6. After: purge emergency cache, revalidate tags, reconcile, review pranks/duplicates.
7. Postmortem: peak RPS, p95, locks, errors, first bottleneck.

## 9. VPS setup (WP18)

1. Provision Ubuntu 24.04; 1 IPv4; KVM.
2. SSH key; non-root sudo user; disable password/root login; UFW 22/80/443.
3. 2–4GB swap; unattended upgrades; timezone Asia/Dhaka; NTP.
4. Install Coolify from official docs; 2FA; project.
5. PostgreSQL 16 internal-only; strong password; no public 5432; volume.
6. Env vars in Coolify; never git; `DATABASE_URL`, `APP_URL`, session secret, R2, Resend, Sentry, Meta.
7. Deploy staging first; health check; resource limits; restart policy.
8. Cloudflare DNS/SSL Full (strict); origin locked; cache rules.
9. Backups/monitoring before production.

## 10. Environments

| Env | Purpose | Data |
|---|---|---|
| Local | Dev, Docker Postgres | Seed/demo |
| Staging | UAT/preview, separate DB/containers, noindex, Cloudflare Access | Anonymized/seed |
| Production | Live | Real |

Never copy production PII to staging without anonymization. Separate R2 buckets, Resend keys, DB credentials.

## 11. CI/CD

PR: lint → typecheck → unit → integration (Postgres service) → build → Playwright (later) → audit.

Main:
1. Build Docker image (set `NEXT_OUTPUT=standalone`).
2. Push GHCR.
3. Deploy staging automatically.
4. Production manual on tag.
5. Backup DB.
6. Apply migrations as a separate one-shot service. CI/local use `drizzle-kit migrate`; the deploy image uses Drizzle's programmatic migrator against the same SQL journal.
7. Health/smoke.
8. Notify.

Rollback: previous image tag; DB forward-fix or restore. Keep last 5 images. No migrations on app startup.

## 12. Backups and disaster recovery

- Nightly `pg_dump -Fc` → age encryption → separate R2 bucket.
- 30 daily + 12 weekly; `restic`/`borg` for config if needed.
- Provider has **no remote backup**; this is mandatory.
- Restore drill: download, decrypt, restore scratch DB, assertions, measure RTO.
- RPO 24h/RTO 2h at launch; PITR later.
- Test restore monthly; before launch mandatory.
- Backup bucket separate credentials; read-only restore token offline.
- Full server rebuild: Ubuntu → Coolify → env → DB restore → image deploy.

## 13. Monitoring

| What | Tool | Alert |
|---|---|---|
| Uptime/TLS | UptimeRobot | 2 failed checks |
| Errors/perf | Sentry | New issue, error rate >1% |
| Health | `/api/health` | 2 failures |
| CPU/RAM/disk | Coolify/DO metrics | CPU >80% 10m, disk >80% |
| DB | pg_stat_activity/slow log | Connections >80%, query >1s |
| Backups | heartbeat file/R2 object | Missing >26h |
| Email | Resend webhooks/outbox | Bounce >5%, failed >10 |
| Orders | stuck-state query | Pending >4h, confirmed >24h no ready |
| Security | auth/403/429 | >20 failures/15m |

Admin “System” panel: backup status, outbox failures, inventory mismatches, last deploy.

## 14. Runbooks

Write before launch:

- deploy, rollback, restore DB, SSL/DNS, disk full, DB down, email down, viral spike, security incident, staff departure.
- Each with exact commands, expected output, escalation.
- Test rollback and restore; do not assume.

## 15. Logging

- Pino JSON to stdout; Docker rotation 10MB × 3.
- request id, route, status, latency, user id (not email/phone).
- Redact PII/secrets.
- Sentry with request id.
- Retain 30–90 days; no ELK at launch.

## 16. Production discipline

- No manual edits on the server.
- No `drizzle-kit push`.
- No production deploy without backup + smoke + rollback tag.
- No secrets in chat/git.
- No weakening tests/constraints to pass.
- Capacity changes only when a trigger is hit.
