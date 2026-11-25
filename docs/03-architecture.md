# 03. Architecture and technology decisions

## 1. High-level architecture

```mermaid
flowchart TB
  subgraph Clients
    C["Customer mobile/desktop"]
    A["Staff admin"]
  end

  CF["Cloudflare<br/>DNS · CDN · WAF · Turnstile"]
  APP["Next.js 15 modular monolith<br/>RSC · /api/v1 · SSE"]
  PG[("PostgreSQL 16<br/>orders · inventory · sessions")]
  R2[("Cloudflare R2<br/>originals + AVIF/WebP")]
  CDN["Cloudflare image cache"]
  RESEND["Resend"]
  SENTRY["Sentry"]
  META["Meta Conversions API"]
  WORKER["Worker<br/>pg-boss jobs"]

  C --> CF
  A --> CF
  CF --> APP
  APP --> PG
  APP --> R2
  R2 --> CDN
  CDN --> C
  APP --> RESEND
  APP --> SENTRY
  APP --> META
  WORKER --> PG
  WORKER --> RESEND
  APP --> WORKER
```

**Deployment:** one ExonHost BDIX-VPS 4 in Dhaka (8 GB / 4 CPU / 150 GB), Ubuntu 24.04, Coolify (Docker), Caddy/Traefik, Next.js standalone, PostgreSQL 16 internal, worker container. Cloudflare in front. R2 for images/backups. Resend for email.

## 2. Components

| Component | Responsibility |
|---|---|
| Cloudflare | DNS, TLS, CDN, WAF, Turnstile, cache rules |
| Next.js app | Storefront SSR/RSC, admin UI, REST API, SSE, auth, checkout |
| PostgreSQL | Source of truth for catalogue, inventory, orders, staff, audit, settings |
| Worker | pg-boss jobs: email, expiry, reminders, reconciliation |
| R2 | Product originals + pre-generated AVIF/WebP variants |
| Resend | Transactional email + bounce webhooks |
| Sentry | Errors, traces, release health |
| UptimeRobot | External uptime/TLS checks |
| Meta CAPI | Server-side `Purchase` on Confirmed, hashed PII |
| GA4 | Traffic/funnel analytics |

## 3. Request flows

### 3.1 Product page

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer
  participant CF as Cloudflare
  participant N as Next.js
  participant DB as PostgreSQL
  participant R2 as R2/CDN

  C->>CF: GET /product/{slug}
  CF->>N: forward (HTML not edge-cached)
  N->>DB: product + variants + images
  DB-->>N: rows
  N-->>C: streamed RSC HTML + image URLs
  C->>R2: AVIF/WebP images (1-year cache)
  C->>N: GET /api/v1/products/{slug}/availability
  N->>DB: available > 0 per variant
  N-->>C: in_stock booleans only
```

- HTML is cached by Next.js at the origin with tags; not edge-cached by default.
- Availability is fresh (`no-store`) and never returns numbers.
- Images are immutable and cached for a year.

### 3.2 Checkout

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer
  participant N as Next.js
  participant DB as PostgreSQL
  participant Q as email_outbox

  C->>N: POST /api/v1/checkout/order<br/>Idempotency-Key + Turnstile
  N->>N: Zod, phone normalize, rate limit, Turnstile verify
  N->>DB: find order by idempotency_key
  alt existing
    DB-->>N: order
    N-->>C: 200 same order
  else new
    N->>DB: BEGIN
    N->>DB: conditional reserve per variant (ordered by id)
    alt insufficient
      N->>DB: ROLLBACK
      N-->>C: 409 RFC 7807 OUT_OF_STOCK
    else reserved
      N->>DB: order + items + order_events + stock_ledger
      N->>Q: confirmation email row
      N->>DB: COMMIT
      N-->>C: 201 order_number + access_key
    end
  end
```

- Client sends only variant IDs/quantities.
- Server recomputes prices/delivery fee.
- Email is queued in the same transaction; worker sends asynchronously.

### 3.3 Admin confirmation

1. Moderator opens order (server-rendered, `no-store`).
2. `PATCH /api/v1/admin/orders/{id}/transition` with `to: confirmed`, `expectedStatus`.
3. Server checks permission + state machine + CAS.
4. Transaction: update status/version, `order_events`, `audit_log`, set `ship_by`, queue email.
5. No `on_hand` change; reservation stays locked.
6. SSE broadcasts the change.

### 3.4 SSE / LISTEN-NOTIFY

```mermaid
sequenceDiagram
  participant A as Admin browser
  participant N as Next.js
  participant DB as PostgreSQL

  A->>N: GET /api/v1/admin/events (SSE)
  N->>DB: LISTEN order_events_changed
  DB-->>N: NOTIFY payload
  N-->>A: event: order.updated / data
  Note over N,A: heartbeat every 25s; Last-Event-ID reconnect
```

- One dedicated LISTEN connection; do not use a transaction-pooled connection.
- SSE endpoint is `no-store` and bypasses Cloudflare cache.
- One app node at launch. Multiple nodes require Redis pub/sub or a dedicated SSE service (ADR later).

## 4. Monolith decision

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| Layered monolith | Simple deploy | Tangles over time | Not structured enough |
| **Modular monolith** | One deploy, ACID transactions, clear modules, AI-scopable | Requires import discipline | **Chosen** |
| Microservices | Independent scale/deploy | Distributed transactions, ops burden, cost | Rejected |
| Functions per domain | Autoscale | Cold starts, duplicated auth, harder local dev | Not as architecture |

Modules: `auth`, `catalog`, `inventory`, `orders`, `checkout`, `delivery`, `media`, `notifications`, `reports`, `settings`, `audit`.

Rules:
- Business logic only in `src/modules/<name>/service.ts`.
- Modules call other modules’ services, never their tables.
- Only `src/db/index.ts` creates the Drizzle/pg pool.
- Routes are thin: validate, authorize, call service, map HTTP.

**Extraction triggers:** email >10k/day, catalogue >50k SKUs, image CPU >30%, traffic beyond two app nodes, or a team that needs independent deploys. Not before.

## 5. ADRs (decisions in force)

| ADR | Decision | Why |
|---|---|---|
| ADR-0001 | Modular monolith | Transactional commerce + solo dev; one deploy |
| ADR-0002 | PostgreSQL over MongoDB | FKs, CHECKs, multi-row ACID, SQL reporting; inventory integrity |
| ADR-0003 | Drizzle + drizzle-kit, expand-only | SQL-first, typed, explicit migrations; no destructive push |
| ADR-0004 | PostgreSQL on the VPS | Co-located, cheap, 8 GB headroom; R2 backups; managed DB later if needed |
| ADR-0005 | SSE + LISTEN/NOTIFY | True push without WebSocket infrastructure; one node |
| ADR-0006 | sharp → AVIF/WebP → R2 | Zero egress, pre-generated variants, no runtime transformation bill |
| ADR-0007 | COD only at launch | Validate operations before gateway fees/KYC |
| ADR-0008 | Cache static/images only; bypass admin/api/checkout | Avoid stale prices/stock; HTML cached at Next.js origin |
| ADR-0009 | Confirmed reservation expires after 72h | Prevent indefinite stock lock; manager extension audited |
| ADR-0010 | No customer accounts | COD/phone culture; smaller security surface |
| ADR-0011 | 170 KB initial JS budget | Mobile-first BD networks; force discipline |

Every change to these requires a new ADR and explicit approval.

## 6. Tech stack

| Layer | Choice | Alternative | Why |
|---|---|---|---|
| Language | TypeScript strict | JS | Money/stock safety |
| Framework | Next.js 15 App Router | Remix, Vite SPA | SEO, RSC, one codebase |
| UI | Tailwind v4 + custom components | MUI/Ant | Small, consistent, premium |
| DB | PostgreSQL 16 | MongoDB, MySQL | Relational integrity |
| ORM | Drizzle | Prisma, raw SQL | SQL-first, typed, migrations |
| Queue | pg-boss | BullMQ/Redis | No extra service at launch |
| Real-time | SSE + LISTEN/NOTIFY | WebSocket, polling | Meets requirement, less infra |
| Images | sharp + R2 + Cloudflare | Cloudinary | Cost/egress control |
| Auth | DB sessions, argon2id, TOTP | JWT, Auth.js | Revocable, staff-only |
| Email | Resend | SES, Brevo | DX + webhooks |
| Search | Postgres FTS + trigram | Meilisearch | Enough at this scale |
| Hosting | ExonHost BDIX-VPS 4 + Coolify | DO/Hetzner/Vercel | Local latency, cost, control |
| Payments | COD; SSLCommerz P2 | bKash direct | Local coverage; defer setup fee |
| Courier | CSV; adapter P2 | Pathao/Steadfast/RedX | Avoid onboarding block |
| Monitoring | Sentry + UptimeRobot | Better Stack | Free tiers |

## 7. PostgreSQL vs MongoDB

| Dimension | PostgreSQL | MongoDB |
|---|---|---|
| Order + stock transaction | Native multi-row ACID + CHECKs | Multi-doc transactions, easier to misuse |
| Oversell prevention | One conditional UPDATE + constraint | Hand-rolled cross-document consistency |
| Relations/reporting | Joins, FKs, window functions | `$lookup`, aggregation, no FKs |
| Schema integrity | Enforced | Optional/app-enforced |
| Search | Built-in FTS + trigram | Atlas Search (cost/vendor) |
| Hosting | Cheap/self-host | Atlas paid clusters |
| MERN familiarity | Learnable with Drizzle | Immediate |

**Decision: PostgreSQL.** The business risk is overselling and losing money, not document flexibility.

## 8. Why REST, not tRPC/GraphQL

- Storefront is mostly server-rendered reads; no client data layer needed.
- Write surface is small but security-critical; explicit route handlers make rate limits, idempotency, CSRF, and tests obvious.
- Courier/payment webhooks are HTTP.
- OpenAPI can be generated from Zod.
- tRPC couples the admin client to server; GraphQL adds resolver/N+1 complexity for one client.

## 9. Deployment topology

```mermaid
flowchart LR
  U["Users"] --> CF["Cloudflare"]
  CF --> CADDY["Caddy/Traefik"]
  subgraph VPS["ExonHost BDIX-VPS 4 · Dhaka"]
    CADDY --> APP["Next.js standalone"]
    APP --> PG[("PostgreSQL 16")]
    WORKER["Worker"] --> PG
    APP --> WORKER
  end
  APP --> R2[("R2 images")]
  APP --> RESEND["Resend"]
  WORKER --> RESEND
  PG --> BACKUP["Nightly encrypted pg_dump → R2"]
```

- Postgres is internal-only; port 5432 never public.
- Coolify deploys app + worker; staging and production are separate containers/DBs on the same VPS, resource-limited.
- Cloudflare Full (strict), origin locked to Cloudflare.
- Backups: systemd timer, separate R2 bucket, age encryption, restore drill.

## 10. Principles

1. Server owns truth; client sends IDs/quantities only.
2. Money is integer poisha; time is UTC, rendered Asia/Dhaka.
3. All writes go through `/api/v1`; no browser DB access.
4. Transactions for order + stock + ledger + outbox.
5. Idempotency for money/stock.
6. Outbox/pg-boss for external effects.
7. Cache by tag; invalidate on write.
8. Adapters for vendors.
9. Audit material actions.
10. Fail closed on auth/permission/secrets.
11. One module owns its tables.
12. No PII in URLs/logs.
