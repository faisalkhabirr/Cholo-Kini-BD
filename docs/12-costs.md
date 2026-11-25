# 12. Costs (USD and BDT)

**FX:** US$1 = **৳124.57** (19 Nov 2026). Budget at ৳125. Verify every price before purchase.

## 1. One-time costs

| Item | USD | BDT | Notes |
|---|---:|---:|---|
| `cholokinibd.shop` domain (1 year) | $12–24 | ৳1,500–3,000 | `.shop` first-year price varies; **check renewal** |
| `.com` defensive domain (optional) | $11 | ৳1,370 | If available; redirect to `.shop` |
| Logo/brand assets | $0–300 | ৳0–37,500 | DIY/Canva $0; freelancer optional |
| Product photography | $0–200 | ৳0–25,000 | Phone + lightbox enough at launch |
| Legal templates | $0–100 | ৳0–12,500 | Lawyer review recommended |
| SSL certificate | $0 | ৳0 | Let’s Encrypt/Cloudflare |
| SSLCommerz setup (Phase 2) | $205 | ৳25,500 | **Verified**, non-refundable; not launch |
| Initial Facebook ads | $0–50 | ৳0–6,250 | Marketing, not infra |
| **Launch total (DIY brand/photos/legal)** | **$12–24** | **৳1,500–3,000** | Domain only |
| **With optional brand/photos/legal** | **$12–655** | **৳1,500–81,750** | Most can wait |

## 2. Launch monthly (0–100 orders/month)

| Item | Spec | USD/month | BDT/month | Notes |
|---|---|---:|---:|---|
| ExonHost BDIX-VPS 4 | 8GB/4CPU/150GB/3TB, Dhaka | $22.48 | ৳2,800 | Monthly; no remote backup |
| Domain amortized | `.shop` ৳1,500–3,000/year | $1–2 | ৳125–250 | Budget ৳200 |
| Cloudflare | DNS/CDN/WAF/Turnstile | $0 | ৳0 | Free |
| R2 | Images <10GB | $0 | ৳0 | 10GB free; egress free |
| Resend | Email | $0 | ৳0 | 3k/month, 100/day |
| Zoho/Cloudflare email | Mailboxes | $0 | ৳0 | Free tier |
| Sentry | Errors | $0 | ৳0 | 5k errors/month |
| UptimeRobot | Uptime | $0 | ৳0 | Free |
| GitHub | Repo/CI | $0 | ৳0 | 2k Actions min |
| Buffer (R2 ops/FX) | — | $1 | ৳125 | Conservative |
| **Total** | | **≈$24–27** | **≈৳3,000–3,300** | |
| **With `.com` defensive** | | **≈$25–28** | **≈৳3,100–3,500** | Optional |

No managed database, no Redis, no paid monitoring at launch.

## 3. Growth monthly (100–500 orders/day)

| Item | Spec | USD/month | BDT/month | Trigger |
|---|---|---:|---:|---|
| VPS upgrade or second node | 16GB or 2×8GB + LB | $45–70 | ৳5,600–8,700 | CPU >70%/RAM >80% |
| Managed Postgres (optional) | PITR/replica | $15–40 | ৳1,900–5,000 | DB >10GB or RTO needs |
| R2 | ~50GB + ops | $2 | ৳250 | >10GB |
| Resend Pro | 50k | $20 | ৳2,500 | >3k/month |
| Sentry Team (optional) | 50k errors | $0–26 | ৳0–3,240 | Free tier exceeded |
| Redis (optional) | Self-host/Upstash | $0–10 | ৳0–1,250 | Multi-node/queues |
| SMS (optional) | ~1k SMS @ ৳1 | $8 | ৳1,000 | Phase 2 |
| Monitoring | Better Stack | $0–10 | ৳0–1,250 | — |
| Domain/buffer | — | $2–5 | ৳250–625 | — |
| **Total** | | **≈$65–95** | **≈৳8,100–11,800** | |

Budget variant without managed DB/Redis/SMS/Sentry: **$30–40/month**.

## 4. High traffic monthly (500–2,000+ orders/day)

| Item | Spec | USD/month | BDT/month |
|---|---|---:|---:|
| App nodes | 2–4×8GB | $90–180 | ৳11,200–22,400 |
| Load balancer | Managed | $12–20 | ৳1,500–2,500 |
| Managed Postgres | 8–16GB, PITR/replica | $70–150 | ৳8,700–18,700 |
| Redis | Managed/self-host | $10–30 | ৳1,250–3,750 |
| R2 | 200GB + ops | $15–25 | ৳1,900–3,100 |
| Resend | 100k | $35–90 | ৳4,360–11,200 |
| Sentry | Team/Business | $26–80 | ৳3,240–10,000 |
| Monitoring/on-call | — | $10–30 | ৳1,250–3,750 |
| SMS/WhatsApp | ~5k | $40 | ৳5,000 |
| Search | Meilisearch | $0–30 | ৳0–3,750 |
| Domain/buffer | — | $5–20 | ৳625–2,500 |
| **Total** | | **≈$300–450** | **≈৳37,400–56,100** |

At 10,000 orders/month: ~$0.03–0.045/order (~৳4–6), excluding courier/gateway/product costs.

## 5. Free-tier limits

| Service | Free (verify) | Outgrow | Next |
|---|---|---|---|
| R2 | 10GB, 1M Class A, 10M Class B, egress free | >10GB | $0.015/GB |
| Resend | 3k/mo, 100/day | >100/day | Pro $20/50k |
| Cloudflare | Free plan | Advanced WAF | Paid |
| Sentry | 5k errors/mo | >5k | Team ~$26 |
| UptimeRobot | 50 monitors/5min | 1-min checks | Paid |
| Zoho Mail | 5 users/5GB | >5 users | ~$1/user |
| GitHub Actions | 2k min/mo | Heavy CI | Team $4/user |
| ExonHost VPS | 3TB bandwidth | >3TB | Upgrade/overage |
| Turnstile | Free | — | — |

## 6. Upgrade triggers

| Trigger | Action | Extra |
|---|---|---|
| CPU >70% sustained or RAM >80% | 16GB VPS / second node | +$20–40/mo |
| DB >10–20GB or RTO <24h | Managed Postgres/PITR | +$15–40/mo |
| Email >3k/mo | Resend Pro | +$20/mo |
| Images >10GB | R2 paid | ~$0.015/GB |
| p95 >800ms after indexes | PgBouncer/second node | +$0–20/mo |
| Multi-node SSE | Redis/pub-sub | +$10–20/mo |
| Real-time logs | Better Stack | +$10–30/mo |
| SMS demand | Aggregator | ~৳1/SMS |
| Online payments | SSLCommerz | ৳25,500 + 2.5% |
| Courier API | Provider | Per parcel |

## 7. Cost per order

| Stage | Orders/mo | Infra/mo | Cost/order | Revenue at ৳2,000 AOV | Infra % |
|---|---:|---:|---:|---:|---:|
| Launch | 50 | ৳3,150 | ৳63 | ৳100,000 | 3.2% |
| Growth | 1,500 | ৳9,500 | ৳6.3 | ৳3,000,000 | 0.32% |
| High | 10,000 | ৳46,900 | ৳4.7 | ৳20,000,000 | 0.23% |

Launch fixed cost is high per order; it falls quickly with volume. Do not over-optimize $5 at the cost of reliability.

## 8. Not included

- Products, customs, VAT, packaging.
- Courier delivery (৳80–150/parcel) and ~1% COD fee.
- Payment gateway 2.5% + ৳25,500.
- Ads, salaries, rent, legal/accounting.
- Returns/fraud/damaged stock.
- Payment gateway rolling reserve (verify).

## 9. Rules

1. Buy domain before staging; buy VPS before WP18, monthly.
2. No annual VPS prepay; non-refundable.
3. No cPanel, no managed Redis, no Meilisearch at launch.
4. Use free tiers until a trigger.
5. Verify current prices; ExonHost price/VAT/SLA in writing.
6. Build a unit-economics sheet with COGS, courier, COD, packaging, ads, margin. Infrastructure is small; those are large.
